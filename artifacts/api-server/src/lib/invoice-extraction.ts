import OpenAI from "openai";
import { z } from "zod";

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
});
export type InvoiceData = z.infer<typeof invoiceDataSchema>;

const template = {
  supplier_details: {supplier_name:null,supplier_address:null,gstin:null,phone:null,email:null,drug_license_number:null,fssai_license_number:null},
  invoice_details: {invoice_type:null,invoice_number:null,invoice_date:null,due_date:null,sale_type:null,invoice_copy_type:null},
  items: [{hsn_code:null,product_name:null,quantity:null,free_quantity:null,unit:null,pack_size:null,batch_number:null,manufacturing_date:null,expiry_date:null,discount_percentage:null,discount_amount:null,gst_percentage:null,cgst_percentage:null,sgst_percentage:null,igst_percentage:null,mrp:null,ptr:null,pts:null,rate:null,amount:null}],
  tax_summary: {taxable_value:null,cgst_amount:null,sgst_amount:null,igst_amount:null,total_gst:null,other_tax:null,total_discount:null,tax_slabs:[{gst_percentage:null,taxable_value:null,cgst_amount:null,sgst_amount:null,igst_amount:null,total_tax:null}]},
  invoice_totals: {subtotal:null,discount:null,taxable_amount:null,total_gst:null,round_off:null,grand_total:null,amount_in_words:null},
};

export async function extractInvoice(buffer: Buffer, mimeType: string): Promise<InvoiceData> {
  if (!process.env.OPENAI_API_KEY) throw Object.assign(new Error("OpenAI is not configured."), {statusCode: 503});
  const openai = new OpenAI({apiKey: process.env.OPENAI_API_KEY, timeout: 120000, maxRetries: 1});
  const fileData = `data:${mimeType};base64,${buffer.toString("base64")}`;
  const content: OpenAI.Responses.ResponseInputContent[] = [{
    type: "input_text",
    text: `Extract this Indian pharmaceutical GST invoice. Return only JSON with exactly this shape: ${JSON.stringify(template)}. Include every line item and each printed tax slab. Each item and slab must have all keys shown. Never infer or invent missing or unreadable values: use null. Quantities, percentages and monetary amounts must be JSON numbers, not formatted strings. HSN codes, batch numbers, dates, phone numbers and all identifiers must be JSON strings, preserving leading zeros. Use YYYY-MM-DD for complete dates; for expiry printed MM/YY use YYYY-MM and never assume a day. Keep paid and free quantity separate, and distinguish MRP, PTR, PTS and rate. Include all pages. If no items or slabs are present return empty arrays.`,
  }, mimeType === "application/pdf"
    ? {type: "input_file", filename: "invoice.pdf", file_data: fileData}
    : {type: "input_image", image_url: fileData, detail: "high"}];
  const response = await openai.responses.create({
    model: "gpt-5.4",
    input: [{role: "user", content}],
    text: {format: {type: "json_object"}},
    max_output_tokens: 8192,
  });
  let raw: unknown;
  try { raw = JSON.parse(response.output_text); } catch {
    throw Object.assign(new Error("The invoice could not be read. Try a clearer file."), {statusCode: 422});
  }
  const parsed = invoiceDataSchema.safeParse(raw);
  if (!parsed.success) throw Object.assign(new Error("The extracted invoice was incomplete or invalid. Please retry."), {statusCode: 422, fieldPath: parsed.error.issues[0]?.path.join(".")});
  return parsed.data;
}
