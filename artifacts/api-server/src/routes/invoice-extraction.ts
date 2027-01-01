import { batchPricing } from "../lib/pack-units";
import { createHash, randomBytes } from "node:crypto";
import { Router, type IRouter, type RequestHandler } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { z } from "zod";
import {
  CreatePhoneInvoiceUploadSessionResponse,
  GetPhoneInvoiceUploadSessionParams,
  GetPhoneInvoiceUploadSessionResponse,
  UploadInvoiceFromPhoneHeader,
  UploadInvoiceFromPhoneResponse,
} from "@workspace/api-zod";
import { extractInvoice, invoiceDataSchema } from "../lib/invoice-extraction";
import {
  BatchModel,
  InvoiceExtractionModel,
  MedicineModel,
  PhoneInvoiceUploadSessionModel,
  PurchaseModel,
  StockMovementModel,
  SupplierModel,
} from "../modules/pharmacy/models";

const router: IRouter = Router();
const upload = multer({storage: multer.memoryStorage(), limits: {fileSize: 15 * 1024 * 1024, files: 1}});
const bad = (message: string, statusCode = 400) => Object.assign(new Error(message), {statusCode});
function extractionFailure(error: unknown): {message: string; statusCode: number; providerStatus?: number} {
  const detail = error && typeof error === "object" ? error as {statusCode?: number; providerStatus?: number} : {};
  if (detail.providerStatus === 401 || detail.providerStatus === 403) return {message:"Datalab denied access. Check the Datalab API key and account access.",statusCode:503,providerStatus:detail.providerStatus};
  if (detail.providerStatus === 429) return {message:"Datalab is temporarily rate limited or has reached its usage limit.",statusCode:503,providerStatus:429};
  if (detail.statusCode === 504) return {message:"Datalab took too long to process the invoice. Try again.",statusCode:504};
  if (detail.statusCode === 503 && !detail.providerStatus) return {message:"Datalab is not configured or is temporarily unavailable.",statusCode:503};
  return {message:"The invoice could not be read. Check the file and try again.",statusCode:422,providerStatus:detail.providerStatus};
}
const id = (value: string) => {
  if (!mongoose.isValidObjectId(value)) throw bad("Invalid invoice reference.");
  return new mongoose.Types.ObjectId(value);
};
const receiveInvoiceFile: RequestHandler = (req, res, next) => {
  upload.single("file")(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      next(bad(error.code === "LIMIT_FILE_SIZE" ? "Invoice files must be 15 MB or smaller." : "Invalid upload."));
      return;
    }
    next(error);
  });
};
function bucket() {
  const db = mongoose.connection.db;
  if (!db) throw new Error("Database unavailable");
  return new mongoose.mongo.GridFSBucket(db, {bucketName: "purchaseInvoices"});
}
function detect(buffer: Buffer): string | null {
  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))) return "image/png";
  return null;
}
async function readFile(fileId: mongoose.Types.ObjectId): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of bucket().openDownloadStream(fileId)) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}
async function analyse(doc: InstanceType<typeof InvoiceExtractionModel>) {
  const data = await extractInvoice(await readFile(doc.fileId), doc.mimeType);
  doc.data = data;
  await doc.save();
  return {id: String(doc._id), data};
}
async function saveInvoiceFile(file: Express.Multer.File) {
  const mimeType = detect(file.buffer);
  if (!mimeType) throw bad("Only valid PDF, JPG and PNG files are supported.");
  const stream = bucket().openUploadStream("purchase-invoice", {metadata: {mimeType}});
  await new Promise<void>((resolve, reject) => {
    stream.once("finish", () => resolve());
    stream.once("error", reject);
    stream.end(file.buffer);
  });
  return InvoiceExtractionModel.create({
    fileId: stream.id,
    mimeType,
    fileName: file.originalname.slice(0, 200),
  });
}

router.post("/pharmacy/invoice-extraction", receiveInvoiceFile, async (req, res) => {
  if (!req.file) throw bad("Select a PDF, JPG or PNG invoice.");
  const doc = await saveInvoiceFile(req.file);
  try {
    res.json(await analyse(doc));
  } catch (error) {
    const failure = extractionFailure(error);
    req.log.warn({errorName: error instanceof Error ? error.name : "UnknownError", providerStatus:failure.providerStatus}, "Invoice extraction failed");
    res.status(failure.statusCode).json({id: String(doc._id), error: failure.message});
  }
});

export const phoneInvoiceUploadSessionRouter: IRouter = Router();

phoneInvoiceUploadSessionRouter.post("/pharmacy/invoice-phone-sessions", async (req, res): Promise<void> => {
  if (!req.admin) throw bad("Sign in to create an invoice upload link.", 401);
  const uploadToken = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  const session = await PhoneInvoiceUploadSessionModel.create({
    tokenHash: createHash("sha256").update(uploadToken).digest("hex"),
    ownerId: id(req.admin.id),
    ownerRole: req.admin.role,
    expiresAt,
  });
  res.status(201).json(CreatePhoneInvoiceUploadSessionResponse.parse({
    id: String(session._id),
    uploadToken,
    expiresAt: expiresAt.toISOString(),
  }));
});

phoneInvoiceUploadSessionRouter.get("/pharmacy/invoice-phone-sessions/:id", async (req, res): Promise<void> => {
  const params = GetPhoneInvoiceUploadSessionParams.safeParse(req.params);
  if (!params.success || !req.admin) throw bad("Invoice upload session not found.", 404);
  const session = await PhoneInvoiceUploadSessionModel.findOne({
    _id: id(params.data.id),
    ownerId: id(req.admin.id),
    ownerRole: req.admin.role,
  });
  if (!session) throw bad("Invoice upload session not found or has expired.", 404);

  let status = session.status;
  let data: Record<string, unknown> | null = null;
  let error = session.error;
  if (status === "waiting" && session.expiresAt.getTime() <= Date.now()) status = "expired";
  if (status === "ready" && session.extractionId) {
    const extraction = await InvoiceExtractionModel.findById(session.extractionId).lean();
    if (extraction && extraction.data && typeof extraction.data === "object") {
      data = extraction.data as Record<string, unknown>;
    } else {
      status = "failed";
      error = "The uploaded invoice could not be loaded. Create a new phone link and try again.";
    }
  }
  res.json(GetPhoneInvoiceUploadSessionResponse.parse({
    status,
    expiresAt: session.expiresAt.toISOString(),
    extractionId: session.extractionId ? String(session.extractionId) : null,
    data,
    error,
  }));
});

export const phoneInvoiceUploadPublicRouter: IRouter = Router();

phoneInvoiceUploadPublicRouter.post("/pharmacy/invoice-phone-upload", receiveInvoiceFile, async (req, res): Promise<void> => {
  if (!req.file) throw bad("Choose a JPG or PNG invoice photo.");
  const mimeType = detect(req.file.buffer);
  if (mimeType !== "image/jpeg" && mimeType !== "image/png") {
    throw bad("Phone uploads support JPG and PNG invoice photos.");
  }
  const header = UploadInvoiceFromPhoneHeader.safeParse({
    "X-Phone-Upload-Token": req.get("X-Phone-Upload-Token") ?? "",
  });
  if (!header.success || !/^[a-f0-9]{64}$/.test(header.data["X-Phone-Upload-Token"])) {
    throw bad("This phone upload link is invalid.", 401);
  }
  const now = new Date();
  const tokenHash = createHash("sha256").update(header.data["X-Phone-Upload-Token"]).digest("hex");
  const session = await PhoneInvoiceUploadSessionModel.findOneAndUpdate(
    {tokenHash, status: "waiting", expiresAt: {$gt: now}},
    {
      $set: {
        status: "processing",
        expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
      },
    },
    {returnDocument: "after"},
  );
  if (!session) throw bad("This phone upload link has expired or was already used. Ask staff to create a new link.", 410);

  try {
    const extraction = await saveInvoiceFile(req.file);
    try {
      await analyse(extraction);
      session.status = "ready";
      session.extractionId = extraction._id;
      session.error = null;
      await session.save();
      res.json(UploadInvoiceFromPhoneResponse.parse({received: true}));
    } catch (error) {
      const failure = extractionFailure(error);
      req.log.warn({errorName: error instanceof Error ? error.name : "UnknownError", providerStatus:failure.providerStatus}, "Phone invoice extraction failed");
      session.status = "failed";
      session.extractionId = extraction._id;
      session.error = failure.message;
      await session.save();
      res.status(failure.statusCode).json({error: session.error});
    }
  } catch (error) {
    req.log.warn({errorName: error instanceof Error ? error.name : "UnknownError"}, "Phone invoice upload failed");
    session.status = "failed";
    session.error = "The photo could not be saved. Ask staff to create a new upload link.";
    await session.save();
    res.status(500).json({error: session.error});
  }
});

router.post("/pharmacy/invoice-extraction/:id/retry", async (req, res) => {
  const doc = await InvoiceExtractionModel.findById(id(req.params.id));
  if (!doc) throw bad("Invoice not found.", 404);
  if (doc.purchaseId) throw bad("This invoice has already been saved.", 409);
  res.json(await analyse(doc));
});

router.get("/pharmacy/invoice-extraction/:id/file", async (req, res) => {
  const doc = await InvoiceExtractionModel.findById(id(req.params.id)).lean();
  if (!doc) throw bad("Invoice not found.", 404);
  res.setHeader("Content-Type", doc.mimeType);
  res.setHeader("Content-Disposition", "inline");
  res.setHeader("X-Content-Type-Options", "nosniff");
  bucket().openDownloadStream(doc.fileId).on("error", () => {
    if (!res.headersSent) res.status(404).end();
    else res.destroy();
  }).pipe(res);
});

const commitSchema = z.object({
  data: invoiceDataSchema,
  supplierId: z.string().nullable(),
  medicineIds: z.array(z.string().nullable()).max(200),
});
const amount = (value: number | null, field: string) => {
  if (value === null || !Number.isFinite(value) || value < 0 || value > 100000000) throw bad(`Enter a valid ${field}.`);
  return Math.round(value * 100);
};
const required = (value: string | null, field: string) => {
  if (!value?.trim()) throw bad(`Enter ${field} before saving.`);
  return value.trim();
};
function invoiceDate(value: string | null, field: string): string {
  const date = required(value, field);
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) throw bad(`Enter ${field} as a valid YYYY-MM-DD date.`);
  return date;
}
function expiryDate(value: string | null): string {
  const date = required(value, "a batch expiry date");
  if (/^\d{4}-\d{2}$/.test(date)) {
    const [year, month] = date.split("-").map(Number);
    if (!month || month > 12) throw bad("Enter a valid batch expiry.");
    return new Date(Date.UTC(year!, month, 0)).toISOString().slice(0, 10);
  }
  return invoiceDate(date, "a batch expiry date");
}

router.post("/pharmacy/invoice-extraction/:id/commit", async (req, res) => {
  const body = commitSchema.safeParse(req.body);
  if (!body.success) throw bad("Review the invoice fields and enter valid numbers.");
  const {data, supplierId, medicineIds} = body.data;
  if (!data.items.length || medicineIds.length !== data.items.length) throw bad("Match every invoice item to a medicine or select create new.");
  const invoiceNo = required(data.invoice_details.invoice_number, "the invoice number");
  const date = invoiceDate(data.invoice_details.invoice_date, "the invoice date");
  const dueDate = data.invoice_details.due_date === null ? null : invoiceDate(data.invoice_details.due_date, "the due date");
  const supplierName = required(data.supplier_details.supplier_name, "the supplier name");
  const session = await mongoose.startSession();
  try {
    let result: unknown;
    await session.withTransaction(async () => {
      const doc = await InvoiceExtractionModel.findById(id(req.params.id)).session(session);
      if (!doc) throw bad("Invoice not found.", 404);
      if (doc.purchaseId) throw bad("This invoice has already been saved.", 409);
      let supplier = supplierId ? await SupplierModel.findById(id(supplierId)).session(session) : null;
      if (supplierId && !supplier) throw bad("The selected supplier no longer exists.");
      if (!supplier) {
        const existing = await SupplierModel.findOne({name: {$regex: `^${supplierName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i"}}).session(session);
        if (existing) throw bad("A supplier with this name already exists. Select it instead.", 409);
        [supplier] = await SupplierModel.create([{
          name: supplierName, address: data.supplier_details.supplier_address ?? "",
          phone: data.supplier_details.phone ?? "", phoneNumbers: data.supplier_details.phone ? [data.supplier_details.phone] : [], gstin: data.supplier_details.gstin ?? "",
          email: data.supplier_details.email ?? "", drugLicence: data.supplier_details.drug_license_number ?? "",
          fssaiLicence: data.supplier_details.fssai_license_number ?? "",
        }], {session});
      }
      const duplicate = await PurchaseModel.findOne({supplierId: supplier!._id, invoiceNo}).session(session);
      if (duplicate) throw bad("This supplier invoice is already recorded.", 409);
      let subtotalPaise = 0, discountPaise = 0, gstPaise = 0;
      const lines = [];
      for (let i = 0; i < data.items.length; i++) {
        const item = data.items[i]!;
        const name = required(item.product_name, `product name on line ${i + 1}`);
        let medicine = medicineIds[i] ? await MedicineModel.findById(id(medicineIds[i]!)).session(session) : null;
        if (medicineIds[i] && (!medicine || !medicine.active)) throw bad(`Choose an active medicine for ${name}.`);
        if (!medicine) {
          const existing = await MedicineModel.findOne({name: {$regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options:"i"}}).session(session);
          if (existing) throw bad(`A medicine named ${name} already exists. Select it instead.`, 409);
          [medicine] = await MedicineModel.create([{
            name, category:"other", unit:item.unit?.trim() || "unit", packSize:1,
            hsn:item.hsn_code ?? "", gstPercent:item.gst_percentage ?? 0,
          }], {session});
        }
        const quantity = item.quantity, freeQuantity = item.free_quantity ?? 0;
        if (!Number.isSafeInteger(quantity) || quantity! < 1 || !Number.isSafeInteger(freeQuantity) || freeQuantity < 0) throw bad(`Enter whole paid and free quantities for ${name}.`);
        const rate = amount(item.rate, `rate for ${name}`), mrp = amount(item.mrp, `MRP for ${name}`);
        if (item.discount_percentage !== null && (item.discount_percentage < 0 || item.discount_percentage > 100)) throw bad(`Enter a valid discount percentage for ${name}.`);
        const discount = item.discount_amount == null ? (item.discount_percentage == null ? 0 : Math.round(rate * quantity! * item.discount_percentage / 100)) : amount(item.discount_amount, `discount for ${name}`);
        const cgstPercent = item.cgst_percentage ?? 0;
        const sgstPercent = item.sgst_percentage ?? 0;
        const igstPercent = item.igst_percentage ?? 0;
        const gst = item.gst_percentage ?? (cgstPercent + sgstPercent + igstPercent);
        if (gst === null || gst < 0 || gst > 100 || cgstPercent + sgstPercent + igstPercent > 100) throw bad(`Enter the GST percentage for ${name}.`);
        const gross = rate * quantity!;
        if (discount > gross) throw bad(`Discount exceeds the item amount for ${name}.`);
        const taxable = gross - discount;
        const actualCgst = cgstPercent || (igstPercent || sgstPercent ? 0 : gst / 2);
        const actualSgst = sgstPercent || (igstPercent || cgstPercent ? 0 : gst / 2);
        const actualIgst = igstPercent || (cgstPercent || sgstPercent ? 0 : 0);
        const cgstPaise = Math.round(taxable * actualCgst / 100);
        const sgstPaise = Math.round(taxable * actualSgst / 100);
        const igstPaise = Math.round(taxable * actualIgst / 100);
        const tax = cgstPaise + sgstPaise + igstPaise;
        subtotalPaise += gross; discountPaise += discount; gstPaise += tax;
        lines.push({
          medicineId: medicine!._id, medicineName: medicine!.name, batchNo: required(item.batch_number, `batch number for ${name}`),
          expiry: expiryDate(item.expiry_date), quantity, freeQuantity, purchaseRatePaise:rate,
          category: medicine!.category, hsn:item.hsn_code ?? medicine!.hsn, packSize:item.pack_size ?? "",
          unitsPerPack: medicine!.packSize || 1,
          mrpPaise:mrp, ptrPaise:item.ptr === null ? null : amount(item.ptr, `PTR for ${name}`),
          ptsPaise:item.pts === null ? null : amount(item.pts, `PTS for ${name}`),
          sellingPricePaise:item.ptr === null ? mrp : amount(item.ptr, `PTR for ${name}`),
          discountPaise:discount, discountPercent:item.discount_percentage ?? 0, gstPercent:gst,
          cgstPercent:actualCgst, sgstPercent:actualSgst, igstPercent:actualIgst,
          cgstPaise, sgstPaise, igstPaise,
          totalPaise:taxable + tax,
        });
      }
      const printedDiscount = data.invoice_totals.discount ?? data.tax_summary.total_discount;
      if (printedDiscount !== null) {
        const desired = amount(printedDiscount, "total discount");
        if (desired < discountPaise - 1 || desired > subtotalPaise) throw bad("The total discount does not match the item discounts. Review the invoice.");
        let remaining = Math.max(0, desired - discountPaise);
        const bases = lines.map(line => line.purchaseRatePaise * line.quantity! - line.discountPaise);
        const baseTotal = bases.reduce((sum, value) => sum + value, 0);
        const allocations = bases.map(base => baseTotal ? Math.floor(remaining * base / baseTotal) : 0);
        remaining -= allocations.reduce((sum, value) => sum + value, 0);
        for (let i = 0; i < lines.length && remaining > 0; i++) {
          const extra = Math.min(remaining, bases[i]! - allocations[i]!);
          allocations[i]! += extra;
          remaining -= extra;
        }
        gstPaise = 0;
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i]!;
          line.discountPaise += allocations[i]!;
          const taxable = line.purchaseRatePaise * line.quantity! - line.discountPaise;
          line.cgstPaise = Math.round(taxable * line.cgstPercent / 100);
          line.sgstPaise = Math.round(taxable * line.sgstPercent / 100);
          line.igstPaise = Math.round(taxable * line.igstPercent / 100);
          const tax = line.cgstPaise + line.sgstPaise + line.igstPaise;
          line.totalPaise = taxable + tax;
          gstPaise += tax;
        }
        discountPaise = lines.reduce((sum, line) => sum + line.discountPaise, 0);
      }
      const otherTaxPaise = data.tax_summary.other_tax === null ? 0 : amount(data.tax_summary.other_tax, "other tax");
      let roundOffPaise = data.invoice_totals.round_off === null ? 0 : Math.round(data.invoice_totals.round_off * 100);
      if (!Number.isSafeInteger(roundOffPaise) || Math.abs(roundOffPaise) > 100_000_000) throw bad("Enter a valid invoice round-off.");
      let totalPaise = subtotalPaise - discountPaise + gstPaise + otherTaxPaise + roundOffPaise;
      if (data.invoice_totals.grand_total !== null) {
        const printed = amount(data.invoice_totals.grand_total, "grand total");
        const difference = printed - totalPaise;
        if (Math.abs(difference) > 100) throw bad("The invoice total differs from the calculated item totals. Review rates, quantities, discounts and GST.");
        roundOffPaise += difference;
        totalPaise = printed;
      }
      if (totalPaise < 0) throw bad("The round-off cannot reduce the invoice total below zero.");
      const [purchase] = await PurchaseModel.create([{
        supplierId:supplier!._id, invoiceNo, date, dueDate, items:lines, subtotalPaise, discountPaise,
        gstPaise, otherTaxPaise, roundOffPaise, totalPaise, payments:[], status:totalPaise === 0 ? "Paid" : "Unpaid",
        invoiceExtractionId:doc._id, invoiceData:data,
      }], {session});
      for (const line of lines) {
        let batch = await BatchModel.findOne({medicineId:line.medicineId, batchNo:line.batchNo}).session(session);
        if (batch && batch.expiry !== line.expiry) throw bad(`Batch ${line.batchNo} already has a different expiry.`, 409);
        const units = (line.quantity! + line.freeQuantity) * line.unitsPerPack;
        const stockDetails = {...batchPricing(line, line.unitsPerPack), supplierId:supplier!._id, supplierInvoiceNo:invoiceNo, receivedDate:date};
        if (batch) {
          batch.quantity += units;
          batch.set(stockDetails);
          batch.ptrPaise = line.ptrPaise; batch.ptsPaise = line.ptsPaise;
          await batch.save({session});
        } else {
          [batch] = await BatchModel.create([{medicineId:line.medicineId, batchNo:line.batchNo, expiry:line.expiry, quantity:units, ...stockDetails, ptrPaise:line.ptrPaise, ptsPaise:line.ptsPaise}], {session});
        }
        await StockMovementModel.create([{medicineId:line.medicineId, batchId:batch!._id, type:"purchase", quantityChange:units, referenceId:purchase!._id}], {session});
      }
      doc.purchaseId = purchase!._id;
      doc.data = data;
      await doc.save({session});
      result = {id:String(purchase!._id)};
    });
    res.status(201).json(result);
  } finally { await session.endSession(); }
});

export default router;
