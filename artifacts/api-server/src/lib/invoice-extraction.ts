import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { parseVisionInvoice } from "./vision-invoice-parser.mjs";

const nullableText = z.string().max(2000).nullable();
const nullableNumber = z.number().finite().nullable();
export const invoiceItemSchema = z.object({
  hsn_code: z.preprocess((value) => typeof value === "number" && Number.isSafeInteger(value) ? String(value) : value, nullableText), product_name: nullableText, quantity: nullableNumber,
  free_quantity: nullableNumber, unit: nullableText, pack_size: nullableText,
  batch_number: nullableText, manufacturing_date: nullableText, expiry_date: nullableText,
  discount_percentage: nullableNumber, discount_amount: nullableNumber,
  gst_percentage: nullableNumber, cgst_percentage: nullableNumber,
  sgst_percentage: nullableNumber, igst_percentage: nullableNumber,
  mrp: nullableNumber, ptr: nullableNumber, pts: nullableNumber, rate: nullableNumber,
  amount: nullableNumber,
});
export const invoiceDataSchema = z.object({
  supplier_details: z.object({
    supplier_name: nullableText, supplier_address: nullableText, gstin: nullableText,
    phone: nullableText, email: nullableText, drug_license_number: nullableText,
    fssai_license_number: nullableText,
  }),
  invoice_details: z.object({
    invoice_type: nullableText, invoice_number: nullableText, invoice_date: nullableText,
    due_date: nullableText, sale_type: nullableText, invoice_copy_type: nullableText,
  }),
  items: z.array(invoiceItemSchema).max(200),
  tax_summary: z.object({
    taxable_value: nullableNumber, cgst_amount: nullableNumber, sgst_amount: nullableNumber,
    igst_amount: nullableNumber, total_gst: nullableNumber, other_tax: nullableNumber,
    total_discount: nullableNumber,
    tax_slabs: z.array(z.object({
      gst_percentage: nullableNumber, taxable_value: nullableNumber, cgst_amount: nullableNumber,
      sgst_amount: nullableNumber, igst_amount: nullableNumber, total_tax: nullableNumber,
    })).max(30),
  }),
  invoice_totals: z.object({
    subtotal: nullableNumber, discount: nullableNumber, taxable_amount: nullableNumber,
    total_gst: nullableNumber, round_off: nullableNumber, grand_total: nullableNumber,
    amount_in_words: nullableText,
  }),
  ocr_text: z.string().max(50000).optional(),
});
export type InvoiceData = z.infer<typeof invoiceDataSchema>;

export async function extractInvoice(buffer: Buffer, mimeType: string): Promise<InvoiceData> {
  const key = process.env.GOOGLE_CLOUD_VISION_API_KEY;
  if (!key) throw Object.assign(new Error("Google Cloud Vision is not configured."), {statusCode: 503});
  const annotations: Array<{text?: string; pages?: unknown[]}> = [];
  const processFile = async (content: string, pdf: boolean) => {
    const body = pdf
      ? {requests:[{inputConfig:{content,mimeType:"application/pdf"},features:[{type:"DOCUMENT_TEXT_DETECTION"}]}]}
      : {requests:[{image:{content},features:[{type:"DOCUMENT_TEXT_DETECTION"}]}]};
    const response = await fetch(`https://vision.googleapis.com/v1/${pdf ? "files" : "images"}:annotate`, {
      method:"POST", headers:{"Content-Type":"application/json","X-Goog-Api-Key":key},
      body:JSON.stringify(body), signal:AbortSignal.timeout(120000),
    });
    if (!response.ok) throw Object.assign(new Error("Google Vision could not process the invoice."), {statusCode:503, providerStatus:response.status});
    const result = await response.json() as {responses?: Array<{error?: unknown;fullTextAnnotation?: {text?: string;pages?: unknown[]};responses?: Array<{error?: unknown;fullTextAnnotation?: {text?: string;pages?: unknown[]}}>}>};
    for (const entry of result.responses ?? []) {
      if (entry.error) throw Object.assign(new Error("Google Vision rejected the invoice."), {statusCode:422});
      for (const page of entry.responses ?? [entry]) {
        if (page.error) throw Object.assign(new Error("Google Vision could not read an invoice page."), {statusCode:422});
        if (page.fullTextAnnotation) annotations.push(page.fullTextAnnotation);
      }
    }
  };
  if (mimeType === "application/pdf") {
    const pdf = await PDFDocument.load(buffer);
    if (pdf.getPageCount() > 30) throw Object.assign(new Error("Invoices may contain at most 30 pages."), {statusCode:400});
    for (let start=0; start<pdf.getPageCount(); start+=5) {
      const part=await PDFDocument.create();
      const pages=await part.copyPages(pdf, Array.from({length:Math.min(5,pdf.getPageCount()-start)},(_,i)=>start+i));
      pages.forEach(page=>part.addPage(page));
      await processFile(Buffer.from(await part.save()).toString("base64"),true);
    }
  } else await processFile(buffer.toString("base64"),false);
  if (!annotations.some(a=>a.text?.trim())) throw Object.assign(new Error("No text was found in the invoice."), {statusCode:422});
  const parsed = invoiceDataSchema.safeParse(parseVisionInvoice(annotations));
  if (!parsed.success) throw Object.assign(new Error("The extracted invoice was incomplete or invalid. Please retry."), {statusCode: 422, fieldPath: parsed.error.issues[0]?.path.join(".")});
  return parsed.data;
}
