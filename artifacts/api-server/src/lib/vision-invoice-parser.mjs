// OCR is not a language model. Only copy fields that are explicitly labelled
// or occur under a recognized table heading; leave everything else for review.
const itemDefaults = {hsn_code:null,product_name:null,quantity:null,free_quantity:null,unit:null,pack_size:null,batch_number:null,manufacturing_date:null,expiry_date:null,discount_percentage:null,discount_amount:null,gst_percentage:null,cgst_percentage:null,sgst_percentage:null,igst_percentage:null,mrp:null,ptr:null,pts:null,rate:null,amount:null};
const number = (s) => {
  const clean = s.trim().replace(/,/g, "");
  return /^\d+(?:\.\d{1,2})?$/.test(clean) ? Number(clean) : null;
};
const date = (s) => {
  const match = s.match(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/);
  if (!match) return null;
  const [, d, m, y] = match;
  const year = Number(y.length === 2 ? `20${y}` : y), month = Number(m), day = Number(d);
  const value = new Date(Date.UTC(year, month - 1, day));
  return value.getUTCFullYear() === year && value.getUTCMonth() === month - 1 && value.getUTCDate() === day
    ? `${year}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}` : null;
};
const expiry = (s) => {
  const full = date(s);
  if (full) return full;
  const m = s.match(/\b(0?[1-9]|1[0-2])[\/.-](\d{2}|\d{4})\b/);
  return m ? `${m[2].length === 2 ? `20${m[2]}` : m[2]}-${m[1].padStart(2,"0")}` : null;
};

function pageLines(page) {
  const words = [];
  for (const block of page.blocks ?? []) for (const paragraph of block.paragraphs ?? []) for (const word of paragraph.words ?? []) {
    const vertices = word.boundingBox?.vertices ?? [];
    if (!vertices.length) continue;
    const xs = vertices.map(v => v.x ?? 0), ys = vertices.map(v => v.y ?? 0);
    const value = (word.symbols ?? []).map(s => s.text ?? "").join("");
    if (value) words.push({value, x:(Math.min(...xs)+Math.max(...xs))/2, y:(Math.min(...ys)+Math.max(...ys))/2});
  }
  const lines = [];
  const tolerance = Math.max(3, (page.height ?? 1000) * 0.009);
  words.sort((a,b) => a.y-b.y);
  for (const word of words) {
    const line = lines.findLast?.(l => Math.abs(l.y-word.y) <= tolerance) ?? [...lines].reverse().find(l => Math.abs(l.y-word.y) <= tolerance);
    if (line) { line.words.push(word); line.y = (line.y*(line.words.length-1)+word.y)/line.words.length; }
    else lines.push({y:word.y,words:[word]});
  }
  for (const line of lines) line.words.sort((a,b)=>a.x-b.x);
  return lines;
}

function tableItems(pages) {
  const items = [];
  const aliases = {hsn:"hsn_code",qty:"quantity",quantity:"quantity",fre:"free_quantity",free:"free_quantity",pack:"pack_size",product:"product_name",description:"product_name",batch:"batch_number",exp:"expiry_date",expiry:"expiry_date",dis:"discount_percentage",sgst:"sgst_percentage",cgst:"cgst_percentage",mrp:"mrp",ptr:"ptr",pts:"pts",rate:"rate",amount:"amount"};
  for (const page of pages) {
    const lines = pageLines(page);
    const header = lines.findIndex(line => {
      const text = line.words.map(w=>w.value.toLowerCase().replace(/[^a-z]/g,""));
      return text.includes("hsn") && (text.includes("qty") || text.includes("quantity")) && text.includes("batch") && (text.includes("rate") || text.includes("amount"));
    });
    if (header < 0) continue;
    const columns = [];
    for (const word of lines[header].words) {
      const name = aliases[word.value.toLowerCase().replace(/[^a-z]/g,"")];
      if (name && !columns.some(c=>c.name===name)) columns.push({name,x:word.x});
    }
    if (!columns.some(c=>c.name==="product_name")) continue;
    columns.sort((a,b)=>a.x-b.x);
    for (const line of lines.slice(header+1)) {
      const joined=line.words.map(w=>w.value).join(" ");
      if (/\b(?:subtotal|grand total|taxable|terms|bank details)\b/i.test(joined)) break;
      const cells = Object.fromEntries(columns.map(c=>[c.name,[]]));
      for (const word of line.words) {
        let index=0;
        while (index<columns.length-1 && word.x > (columns[index].x+columns[index+1].x)/2) index++;
        cells[columns[index].name].push(word.value);
      }
      const cell = key => (cells[key]??[]).join(" ").trim();
      const hsn=cell("hsn_code").replace(/\s/g,""), name=cell("product_name"), qty=number(cell("quantity"));
      if (!/^\d{4,8}$/.test(hsn) || !name || qty === null || qty <= 0) continue;
      const item={...itemDefaults,hsn_code:hsn,product_name:name,quantity:qty};
      for (const k of ["free_quantity","discount_percentage","sgst_percentage","cgst_percentage","mrp","ptr","pts","rate","amount"]) item[k]=number(cell(k));
      item.pack_size=cell("pack_size") || null;
      item.batch_number=cell("batch_number") || null;
      item.expiry_date=expiry(cell("expiry_date"));
      items.push(item);
    }
  }
  return items;
}

export function parseVisionInvoice(annotations) {
  const text = annotations.map(a=>a.text ?? "").join("\n").slice(0,50000);
  const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const value = pattern => { const line=lines.find(s=>pattern.test(s)); return line?.match(pattern)?.[1]?.trim() || null; };
  const amount = pattern => { const s=value(pattern); return s ? number(s) : null; };
  const supplier = lines.find(s=>/\b(?:distributors?|pharma(?:ceuticals)?|medical agencies|medicals)\b/i.test(s) && s.length<100) ?? null;
  const gstin=value(/\bGSTIN\s*[:#-]?\s*([0-9A-Z]{15})\b/i);
  const invoiceNo=value(/\b(?:invoice|bill)\s*(?:no\.?|number|#)\s*[:#-]?\s*([A-Z0-9][A-Z0-9/-]*)/i);
  const dateLine=lines.find(s=>!/\bdue\s*date\b/i.test(s) && /\b(?:invoice\s*)?date\s*[:#-]?\s*\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}/i.test(s));
  const invoiceDate=dateLine?.match(/\b(?:invoice\s*)?date\s*[:#-]?\s*(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/i)?.[1] ?? null;
  const dueDate=value(/\bdue\s*date\s*[:#-]?\s*(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/i);
  const pages=annotations.flatMap(a=>a.pages??[]);
  return {
    supplier_details:{supplier_name:supplier,supplier_address:null,gstin,phone:null,email:null,drug_license_number:null,fssai_license_number:null},
    invoice_details:{invoice_type:null,invoice_number:invoiceNo,invoice_date:invoiceDate?date(invoiceDate):null,due_date:dueDate?date(dueDate):null,sale_type:null,invoice_copy_type:null},
    items:tableItems(pages),
    tax_summary:{taxable_value:null,cgst_amount:amount(/\bCGST\s*(?:PAYABLE|AMOUNT)\s*[:₹]?\s*([\d,.]+)/i),sgst_amount:amount(/\bSGST\s*(?:PAYABLE|AMOUNT)\s*[:₹]?\s*([\d,.]+)/i),igst_amount:null,total_gst:null,other_tax:null,total_discount:null,tax_slabs:[]},
    invoice_totals:{subtotal:amount(/\bSUB\s*TOTAL\s*[:₹]?\s*([\d,.]+)/i),discount:null,taxable_amount:null,total_gst:null,round_off:amount(/\bROUND\s*OFF\s*[:₹]?\s*([\d,.]+)/i),grand_total:amount(/\bGRAND\s*TOTAL\s*[:₹]?\s*([\d,.]+)/i),amount_in_words:null},
    ocr_text:text,
  };
}
