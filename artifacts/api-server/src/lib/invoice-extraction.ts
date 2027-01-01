import { PDFDocument } from "pdf-lib";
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
  ocr_text: z.string().max(50000).optional(),
});
export type InvoiceData = z.infer<typeof invoiceDataSchema>;

const nullableStringField = (description: string) => ({type: ["string", "null"], description});
const nullableNumericField = (description: string) => ({type: ["number", "null"], description});
const extractionSchema = {
  type: "object",
  properties: {
    supplier_details: {
      type: "object",
      properties: {
        supplier_name: nullableStringField("Supplier or distributor's printed legal or trading name."),
        supplier_address: nullableStringField("Supplier address printed on the invoice."),
        gstin: nullableStringField("Supplier GSTIN, exactly as printed."),
        phone: nullableStringField("Supplier phone number."),
        email: nullableStringField("Supplier email address."),
        drug_license_number: nullableStringField("Supplier drug licence number."),
        fssai_license_number: nullableStringField("Supplier FSSAI licence number."),
      },
    },
    invoice_details: {
      type: "object",
      properties: {
        invoice_type: nullableStringField("Invoice or document type, only when explicitly printed."),
        invoice_number: nullableStringField("Supplier invoice or bill number, not a purchase order number."),
        invoice_date: nullableStringField("Invoice date in YYYY-MM-DD format."),
        due_date: nullableStringField("Payment due date in YYYY-MM-DD format, if printed."),
        sale_type: nullableStringField("Sale type, such as credit or cash, only when printed."),
        invoice_copy_type: nullableStringField("Copy type such as original or duplicate, if printed."),
      },
    },
    items: {
      type: "array",
      maxItems: 200,
      items: {
        type: "object",
        properties: {
          hsn_code: nullableStringField("HSN code for this medicine or product."),
          product_name: nullableStringField("Printed medicine or product name; do not invent a catalogue match."),
          quantity: nullableNumericField("Purchased quantity, excluding free quantity."),
          free_quantity: nullableNumericField("Free bonus quantity, separate from purchased quantity."),
          unit: nullableStringField("Printed unit of measure."),
          pack_size: nullableStringField("Pack size or units per pack, as printed."),
          batch_number: nullableStringField("Batch or lot number."),
          manufacturing_date: nullableStringField("Manufacturing date in YYYY-MM or YYYY-MM-DD format."),
          expiry_date: nullableStringField("Expiry date in YYYY-MM or YYYY-MM-DD format."),
          discount_percentage: nullableNumericField("Line-item discount percentage."),
          discount_amount: nullableNumericField("Line-item discount amount in invoice currency."),
          gst_percentage: nullableNumericField("Total GST percentage for this line."),
          cgst_percentage: nullableNumericField("CGST percentage for this line."),
          sgst_percentage: nullableNumericField("SGST percentage for this line."),
          igst_percentage: nullableNumericField("IGST percentage for this line."),
          mrp: nullableNumericField("Printed maximum retail price per pack or unit."),
          ptr: nullableNumericField("Printed price to retailer (PTR)."),
          pts: nullableNumericField("Printed price to stockist (PTS)."),
          rate: nullableNumericField("Purchase rate per billed unit, after excluding tax unless the invoice labels it otherwise."),
          amount: nullableNumericField("Printed extended line amount."),
        },
      },
    },
    tax_summary: {
      type: "object",
      properties: {
        taxable_value: nullableNumericField("Invoice taxable value before GST."),
        cgst_amount: nullableNumericField("Total CGST amount."),
        sgst_amount: nullableNumericField("Total SGST amount."),
        igst_amount: nullableNumericField("Total IGST amount."),
        total_gst: nullableNumericField("Total GST amount."),
        other_tax: nullableNumericField("Other non-GST tax or charge."),
        total_discount: nullableNumericField("Invoice-level total discount."),
        tax_slabs: {
          type: "array",
          maxItems: 30,
          items: {
            type: "object",
            properties: {
              gst_percentage: nullableNumericField("GST slab percentage."),
              taxable_value: nullableNumericField("Taxable value for this slab."),
              cgst_amount: nullableNumericField("CGST amount for this slab."),
              sgst_amount: nullableNumericField("SGST amount for this slab."),
              igst_amount: nullableNumericField("IGST amount for this slab."),
              total_tax: nullableNumericField("Total tax for this slab."),
            },
          },
        },
      },
    },
    invoice_totals: {
      type: "object",
      properties: {
        subtotal: nullableNumericField("Printed subtotal before final taxes and charges."),
        discount: nullableNumericField("Invoice-level discount amount."),
        taxable_amount: nullableNumericField("Total taxable amount."),
        total_gst: nullableNumericField("Total GST amount."),
        round_off: nullableNumericField("Printed rounding adjustment, including a negative adjustment."),
        grand_total: nullableNumericField("Final invoice amount due."),
        amount_in_words: nullableStringField("Printed total amount in words."),
      },
    },
  },
};

type JsonObject = Record<string, unknown>;
type ProviderFailure = Error & {statusCode?: number; providerStatus?: number};
const providerError = (message: string, statusCode = 503, providerStatus?: number): ProviderFailure =>
  Object.assign(new Error(message), {statusCode, providerStatus});

async function readProviderJson(url: string | URL, init: RequestInit, timeoutMs: number): Promise<JsonObject> {
  let response: Response;
  try {
    response = await fetch(url, {...init, signal: AbortSignal.timeout(timeoutMs)});
  } catch {
    throw providerError("Datalab could not be reached or timed out.");
  }
  if (!response.ok) throw providerError("Datalab could not process the supplier invoice.", 503, response.status);
  try {
    const data: unknown = await response.json();
    if (data && typeof data === "object" && !Array.isArray(data)) return data as JsonObject;
  } catch {
    // Report a bounded provider failure without logging or returning the provider response.
  }
  throw providerError("Datalab returned an invalid response.");
}

function trustedPollUrl(value: unknown): URL {
  if (typeof value !== "string") throw providerError("Datalab did not return a processing URL.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw providerError("Datalab returned an invalid processing URL.");
  }
  if (!["https://www.datalab.to", "https://datalab.to"].includes(url.origin) || !url.pathname.startsWith("/api/v1/extract/")) {
    throw providerError("Datalab returned an unexpected processing URL.");
  }
  return url;
}

async function waitForExtraction(submission: JsonObject, key: string): Promise<JsonObject> {
  if (submission.status === "complete") return submission;
  const checkUrl = trustedPollUrl(submission.request_check_url);
  const deadline = Date.now() + 5 * 60 * 1000;
  while (Date.now() < deadline) {
    const pollUrl = new URL(checkUrl);
    pollUrl.searchParams.set("wait", "8");
    const result = await readProviderJson(pollUrl, {headers: {"X-API-Key": key}}, 20_000);
    if (result.success === false || result.status === "failed") {
      throw providerError("Datalab could not extract the supplier invoice.", 422);
    }
    if (result.status === "complete") {
      if (typeof result.result_url !== "string") return result;
      let resultUrl: URL;
      try {
        resultUrl = new URL(result.result_url);
      } catch {
        throw providerError("Datalab returned an invalid result URL.");
      }
      if (resultUrl.protocol !== "https:") throw providerError("Datalab returned an insecure result URL.");
      const downloaded = await readProviderJson(resultUrl, {}, 60_000);
      return {...downloaded, ...result};
    }
    if (result.status !== "processing") throw providerError("Datalab returned an unknown processing status.");
  }
  throw providerError("Datalab took too long to process the invoice.", 504);
}

function nullableObject(source: unknown, keys: string[], numericKeys: string[] = []): JsonObject {
  const values = source && typeof source === "object" && !Array.isArray(source) ? source as JsonObject : {};
  return Object.fromEntries(keys.map((key) => {
    const value = values[key];
    if (numericKeys.includes(key)) {
      const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value.replace(/,/g, "")) : NaN;
      return [key, Number.isFinite(parsed) ? parsed : null];
    }
    return [key, typeof value === "string" && value.trim() ? value.trim() : null];
  }));
}

function normalizeDatalabInvoice(data: JsonObject, markdown: unknown): unknown {
  const supplierFields = ["supplier_name", "supplier_address", "gstin", "phone", "email", "drug_license_number", "fssai_license_number"];
  const invoiceFields = ["invoice_type", "invoice_number", "invoice_date", "due_date", "sale_type", "invoice_copy_type"];
  const itemFields = ["hsn_code", "product_name", "quantity", "free_quantity", "unit", "pack_size", "batch_number", "manufacturing_date", "expiry_date", "discount_percentage", "discount_amount", "gst_percentage", "cgst_percentage", "sgst_percentage", "igst_percentage", "mrp", "ptr", "pts", "rate", "amount"];
  const itemNumbers = itemFields.filter((field) => !["hsn_code", "product_name", "unit", "pack_size", "batch_number", "manufacturing_date", "expiry_date"].includes(field));
  const taxFields = ["taxable_value", "cgst_amount", "sgst_amount", "igst_amount", "total_gst", "other_tax", "total_discount"];
  const totalFields = ["subtotal", "discount", "taxable_amount", "total_gst", "round_off", "grand_total"];
  const slabFields = ["gst_percentage", "taxable_value", "cgst_amount", "sgst_amount", "igst_amount", "total_tax"];
  const slabNumbers = slabFields;
  const value = (input: unknown) => input && typeof input === "object" && !Array.isArray(input) ? input as JsonObject : {};
  const rawItems = Array.isArray(data.items) ? data.items : [];
  const rawTax = value(data.tax_summary);
  const rawTotals = value(data.invoice_totals);
  const rawSupplier = value(data.supplier_details);
  const rawInvoice = value(data.invoice_details);
  const rawSlabs = Array.isArray(rawTax.tax_slabs) ? rawTax.tax_slabs : [];
  return {
    supplier_details: nullableObject(rawSupplier, supplierFields),
    invoice_details: nullableObject(rawInvoice, invoiceFields),
    items: rawItems.slice(0, 200).map((item) => nullableObject(item, itemFields, itemNumbers)),
    tax_summary: {
      ...nullableObject(rawTax, taxFields, taxFields),
      tax_slabs: rawSlabs.slice(0, 30).map((slab) => nullableObject(slab, slabFields, slabNumbers)),
    },
    invoice_totals: {
      ...nullableObject(rawTotals, totalFields, totalFields),
      amount_in_words: typeof rawTotals.amount_in_words === "string" && rawTotals.amount_in_words.trim() ? rawTotals.amount_in_words.trim() : null,
    },
    ocr_text: typeof markdown === "string" ? markdown.slice(0, 50_000) : "",
  };
}

export async function extractInvoice(buffer: Buffer, mimeType: string): Promise<InvoiceData> {
  const key = process.env.DATALAB_API;
  if (!key?.trim()) throw providerError("Datalab is not configured.");
  if (mimeType !== "application/pdf" && mimeType !== "image/jpeg" && mimeType !== "image/png") {
    throw providerError("Only PDF, JPG and PNG invoices are supported.", 400);
  }
  if (mimeType === "application/pdf") {
    const pdf = await PDFDocument.load(buffer);
    if (pdf.getPageCount() > 30) throw Object.assign(new Error("Invoices may contain at most 30 pages."), {statusCode:400});
  }
  const form = new FormData();
  const bytes = new Uint8Array(buffer);
  const extension = mimeType === "application/pdf" ? "pdf" : mimeType === "image/jpeg" ? "jpg" : "png";
  form.append("file", new Blob([bytes], {type: mimeType}), `supplier-invoice.${extension}`);
  form.set("page_schema", JSON.stringify(extractionSchema));
  form.set("extraction_mode", "fast");
  form.set("output_format", "markdown");
  const submission = await readProviderJson("https://www.datalab.to/api/v1/extract", {
    method: "POST",
    headers: {"X-API-Key": key},
    body: form,
  }, 60_000);
  if (submission.success === false) throw providerError("Datalab could not accept the supplier invoice.", 422);
  const result = await waitForExtraction(submission, key);
  let extracted: unknown = result.extraction_schema_json;
  if (typeof extracted === "string") {
    try {
      extracted = JSON.parse(extracted);
    } catch {
      throw providerError("Datalab returned invalid extracted invoice data.", 422);
    }
  }
  if (!extracted || typeof extracted !== "object" || Array.isArray(extracted)) {
    throw providerError("Datalab did not return extracted invoice fields.", 422);
  }
  const parsed = invoiceDataSchema.safeParse(normalizeDatalabInvoice(extracted as JsonObject, result.markdown));
  if (!parsed.success) throw Object.assign(new Error("The extracted invoice was incomplete or invalid. Please retry."), {statusCode: 422, fieldPath: parsed.error.issues[0]?.path.join(".")});
  return parsed.data;
}
