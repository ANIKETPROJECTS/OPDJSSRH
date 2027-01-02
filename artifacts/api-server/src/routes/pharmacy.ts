import mongoose, { type ClientSession } from "mongoose";
import { purchaseReturnCredit } from "../lib/purchase-return-credit";
import { Router, type IRouter, type Response } from "express";
import {
  BatchModel,
  InvoiceExtractionModel,
  MedicineModel,
  PurchaseModel,
  StockMovementModel,
  SupplierModel,
} from "../modules/pharmacy/models";
import { BillModel, ReturnModel } from "../modules/billing/models";
import { PatientModel, PrescriptionModel } from "../modules/clinical/models";
import { ClinicSettingsModel } from "../modules/settings/models";
import {
  billInput,
  csvImportInput,
  medicineInput,
  paymentInput,
  purchaseInput,
  reasonInput,
  returnInput,
  stockAdjustmentInput,
  supplierInput,
} from "../lib/clinical-validation";
import { AdjustPrescriptionMedicinePurchasesBody, CreatePrescriptionInvoicesBody, EditBillBody, EditBillParams, ListBillsQueryParams, RecordPrescriptionPaymentsBody, UpdateBillMedicineProvidedBody } from "@workspace/api-zod";
import { requireAdmin } from "../lib/auth";
import {
  calculateTaxable,
  clinicDate,
  financialYear,
  nextSequence,
  serialize,
} from "../lib/clinic-utils";
import { createBillInSession, type InvoiceCategory } from "../lib/bill-creation";
import { editBillInSession } from "../lib/bill-edit";
import { splitUnpaidBillInSession } from "../lib/split-bill";

import { batchPricing } from "../lib/pack-units";

const router: IRouter = Router();

function invalid(res: Response, message: string): void {
  res.status(400).json({ error: message });
}

function validId(id: string): boolean {
  return mongoose.isValidObjectId(id);
}

async function receiptBatchDetails<T extends { lines?: Array<{ batchId?: unknown }>; prescriptionId?: unknown; appointmentId?: unknown }>(bills: T[]) {
  const ids = [...new Set(bills.flatMap((bill) => (bill.lines ?? []).map((line) => String(line.batchId ?? "")).filter(validId)))];
  const prescriptionIds = [...new Set(bills.map((bill) => String(bill.prescriptionId ?? "")).filter(validId))];
  const [batches, prescriptions] = await Promise.all([
    ids.length ? BatchModel.find({ _id: { $in: ids } }).select("batchNo expiry").lean() : [],
    prescriptionIds.length ? PrescriptionModel.find({ _id: { $in: prescriptionIds } }).select("_id appointmentId").lean() : [],
  ]);
  const byId = new Map(batches.map((batch) => [String(batch._id), { batchNo: batch.batchNo, expiry: batch.expiry }]));
  const appointmentByPrescription = new Map(prescriptions.map((prescription) => [String(prescription._id), prescription.appointmentId ? String(prescription.appointmentId) : ""]));
  return bills.map((bill) => ({
    ...bill,
    visitAppointmentId: String(bill.appointmentId ?? "") || appointmentByPrescription.get(String(bill.prescriptionId ?? "")) || null,
    lines: (bill.lines ?? []).map((line) => ({ ...line, batchDetails: byId.get(String(line.batchId ?? "")) ?? null })),
  }));
}

async function transaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    if (result === undefined) throw new Error("Transaction did not return a result.");
    return result;
  } finally {
    await session.endSession();
  }
}

async function finalizeMedicineStock(bill: any, session: ClientSession): Promise<void> {
  if (bill.stockDeducted !== false) return;
  for (const line of bill.lines) {
    if (line.type !== "medicine") continue;
    const batch = await BatchModel.findOneAndUpdate(
      { _id: line.batchId, medicineId: line.medicineId, expiry: { $gte: clinicDate() }, quantity: { $gte: line.quantity } },
      { $inc: { quantity: -line.quantity } },
      { returnDocument: "after", session },
    );
    if (!batch) throw Object.assign(new Error(`Stock is no longer available for ${line.name}. No payment was recorded.`), { statusCode: 409 });
    await StockMovementModel.create([{
      medicineId: line.medicineId, batchId: line.batchId, type: "sale",
      quantityChange: -line.quantity, referenceId: bill._id,
    }], { session });
  }
  bill.stockDeducted = true;
}

async function nextMedicineBatchCode(
  medicineId: mongoose.Types.ObjectId,
  medicineName: string,
  session: ClientSession,
  sequenceByMedicine: Map<string, number>,
): Promise<string> {
  const medicineKey = String(medicineId);
  const words = medicineName.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  const prefix = words.map((word) => word.slice(0, 2)).filter(Boolean).join("-") || "MD";
  let sequence = sequenceByMedicine.get(medicineKey);
  if (sequence === undefined) {
    const batchCodes = await BatchModel.find({
      medicineId,
      batchNo: new RegExp(`^${prefix}-\\d+$`),
    }).select("batchNo").session(session).lean();
    sequence = batchCodes.reduce((highest, batch) => {
      const suffix = Number(batch.batchNo.slice(prefix.length + 1));
      return Number.isSafeInteger(suffix) ? Math.max(highest, suffix) : highest;
    }, 0);
    const legacyPrefix = medicineName.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "MED";
    const legacyCodes = await BatchModel.countDocuments({
      medicineId,
      batchNo: new RegExp(`^${legacyPrefix}-[A-F0-9]{24}$`, "i"),
    }).session(session);
    sequence = Math.max(sequence ?? 0, legacyCodes);
  }
  const nextSequence = (sequence ?? 0) + 1;
  sequenceByMedicine.set(medicineKey, nextSequence);
  return `${prefix}-${String(nextSequence).padStart(2, "0")}`;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') {
      cell += '"';
      i += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell.trim());
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted value.");
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function paymentTotal(payments: Array<{ amountPaise: number }>): number {
  return payments.reduce((sum, payment) => sum + payment.amountPaise, 0);
}

function balanceStatus(totalPaise: number, paidPaise: number): "Paid" | "Partial" | "Due" {
  if (paidPaise >= totalPaise) return "Paid";
  return paidPaise > 0 ? "Partial" : "Due";
}

function purchaseBalanceStatus(totalPaise: number, paidPaise: number): "Paid" | "Partial" | "Unpaid" {
  if (paidPaise >= totalPaise) return "Paid";
  return paidPaise > 0 ? "Partial" : "Unpaid";
}

router.get("/medicines", async (req, res): Promise<void> => {
  const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const includeInactive = req.query.includeInactive === "true";
  const filter: Record<string, unknown> = includeInactive ? {} : { active: true };
  if (query) {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { name: new RegExp(escaped, "i") },
      { genericName: new RegExp(escaped, "i") },
      { manufacturer: new RegExp(escaped, "i") },
    ];
  }
  const medicines = await MedicineModel.find(filter).sort({ name: 1 }).limit(5000).lean();
  const today = clinicDate();
  const stock = await BatchModel.aggregate([
    { $match: { expiry: { $gte: today } } },
    { $group: { _id: "$medicineId", quantity: { $sum: "$quantity" } } },
  ]);
  const stockByMedicine = new Map(stock.map((entry) => [String(entry._id), entry.quantity]));
  const items = medicines.map((medicine) => ({
    ...medicine,
    stockQuantity: stockByMedicine.get(String(medicine._id)) ?? 0,
  }));
  res.json({ items: serialize(items), total: items.length });
});

router.post("/medicines", async (req, res): Promise<void> => {
  const parsed = medicineInput.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, parsed.error.issues[0]?.message ?? "Review the medicine details.");
    return;
  }
  const medicine = await MedicineModel.create(parsed.data);
  res.status(201).json(serialize(medicine.toObject()));
});

router.put("/medicines/:id", async (req, res): Promise<void> => {
  const parsed = medicineInput.safeParse(req.body);
  if (!validId(req.params.id) || !parsed.success) {
    invalid(res, parsed.success ? "Medicine not found." : parsed.error.issues[0]?.message ?? "Review the medicine details.");
    return;
  }
  const medicine = await MedicineModel.findByIdAndUpdate(
    req.params.id,
    { $set: parsed.data },
    { returnDocument: "after", runValidators: true },
  ).lean();
  if (!medicine) {
    res.status(404).json({ error: "Medicine not found." });
    return;
  }
  res.json(serialize(medicine));
});

router.post("/medicines/import", async (req, res): Promise<void> => {
  const parsed = csvImportInput.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, "Upload a valid CSV file.");
    return;
  }
  let rows: string[][];
  try {
    rows = parseCsv(parsed.data.csv);
  } catch (error) {
    invalid(res, error instanceof Error ? error.message : "CSV could not be read.");
    return;
  }
  const headers = rows.shift()?.map((value) => value.toLowerCase().replace(/[\s_-]+/g, "")) ?? [];
  const required = ["name", "category", "unit", "packsize"];
  if (required.some((field) => !headers.includes(field))) {
    invalid(res, "CSV needs columns: name, category, unit, pack size.");
    return;
  }
  const imported: unknown[] = [];
  const errors: Array<{ row: number; message: string }> = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index] ?? [];
    const value = (header: string) => row[headers.indexOf(header)] ?? "";
    const record = {
      name: value("name"),
      genericName: value("genericname"),
      manufacturer: value("manufacturer") || value("brand"),
      category: value("category").toLowerCase(),
      unit: value("unit"),
      packSize: Number(value("packsize")),
      hsn: value("hsn"),
      gstPercent: value("gstpercent") ? Number(value("gstpercent")) : 0,
      schedule: value("schedule") || "none",
      rack: value("rack"),
      reorderLevel: value("reorderlevel") ? Number(value("reorderlevel")) : 0,
    };
    const medicine = medicineInput.safeParse(record);
    if (!medicine.success) {
      errors.push({ row: index + 2, message: medicine.error.issues[0]?.message ?? "Invalid medicine row." });
      continue;
    }
    try {
      const existing = await MedicineModel.findOne({ name: medicine.data.name });
      if (existing) {
        Object.assign(existing, medicine.data);
        imported.push(await existing.save());
      } else {
        imported.push(await MedicineModel.create(medicine.data));
      }
    } catch {
      errors.push({ row: index + 2, message: "This medicine row could not be saved." });
    }
  }
  res.json({ imported: imported.length, errors });
});

router.get("/suppliers", async (_req, res): Promise<void> => {
  const [suppliers, purchases, purchaseReturns] = await Promise.all([
    SupplierModel.find().sort({ name: 1 }).lean(),
    PurchaseModel.find().select("supplierId totalPaise payments").lean(),
    ReturnModel.find({ type: "purchase" }).select("referenceId amountPaise").lean(),
  ]);
  const returnedByPurchase = new Map<string, number>();
  for (const entry of purchaseReturns) {
    const key = String(entry.referenceId);
    returnedByPurchase.set(key, (returnedByPurchase.get(key) ?? 0) + entry.amountPaise);
  }
  const dueBySupplier = new Map<string, number>();
  for (const purchase of purchases) {
    const paid = paymentTotal(purchase.payments);
    const key = String(purchase.supplierId);
    const returned = returnedByPurchase.get(String(purchase._id)) ?? 0;
    dueBySupplier.set(key, (dueBySupplier.get(key) ?? 0) + Math.max(0, purchase.totalPaise - paid - returned));
  }
  const items = suppliers.map((supplier) => ({
    ...supplier,
    outstandingPaise: dueBySupplier.get(String(supplier._id)) ?? 0,
  }));
  res.json({ items: serialize(items), total: items.length });
});

router.post("/suppliers", async (req, res): Promise<void> => {
  const parsed = supplierInput.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, parsed.error.issues[0]?.message ?? "Review the supplier details.");
    return;
  }
  const supplier = await SupplierModel.create(parsed.data);
  res.status(201).json(serialize(supplier.toObject()));
});

router.put("/suppliers/:id", async (req, res): Promise<void> => {
  const parsed = supplierInput.safeParse(req.body);
  if (!validId(req.params.id) || !parsed.success) {
    invalid(res, parsed.success ? "Supplier not found." : parsed.error.issues[0]?.message ?? "Review the supplier details.");
    return;
  }
  const supplier = await SupplierModel.findByIdAndUpdate(
    req.params.id,
    { $set: parsed.data },
    { returnDocument: "after", runValidators: true },
  ).lean();
  if (!supplier) {
    res.status(404).json({ error: "Supplier not found." });
    return;
  }
  res.json(serialize(supplier));
});

router.get("/purchases", async (_req, res): Promise<void> => {
  const [purchases, returns] = await Promise.all([PurchaseModel.find()
    .populate("supplierId", "name contactPerson phone contactPersons phoneNumbers gstin email address")
    .sort({ date: -1, createdAt: -1 })
    .limit(500)
    .lean(), ReturnModel.find({ type: "purchase" }).select("referenceId amountPaise").lean()]);
  const returned = new Map<string, number>();
  for (const entry of returns) returned.set(String(entry.referenceId), (returned.get(String(entry.referenceId)) ?? 0) + entry.amountPaise);
  const items = purchases.map((purchase) => {
    const returnedPaise = returned.get(String(purchase._id)) ?? 0;
    const netTotal = Math.max(0, purchase.totalPaise - returnedPaise);
    const paid = paymentTotal(purchase.payments);
    return { ...purchase, returnedPaise, duePaise: Math.max(0, netTotal - paid), creditPaise: Math.max(0, paid - netTotal), status: purchaseBalanceStatus(netTotal, paid) };
  });
  res.json({ items: serialize(items), total: items.length });
});

router.post("/purchases", async (req, res): Promise<void> => {
  const parsed = purchaseInput.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, parsed.error.issues[0]?.message ?? "Review the purchase details.");
    return;
  }
  const result = await transaction(async (session) => {
    const exact = (value: string) => new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
    const extraction = parsed.data.invoiceExtractionId ? await InvoiceExtractionModel.findById(parsed.data.invoiceExtractionId).session(session) : null;
    if (parsed.data.invoiceExtractionId && !extraction) throw Object.assign(new Error("Uploaded invoice not found."), {statusCode: 404});
    if (extraction?.purchaseId) throw Object.assign(new Error("This invoice has already been saved."), {statusCode: 409});
    let supplier = parsed.data.supplierId ? await SupplierModel.findById(parsed.data.supplierId).session(session) : null;
    if (!supplier && !parsed.data.supplierId && parsed.data.newSupplier) {
      const input = parsed.data.newSupplier;
      const gstMatches = input.gstin ? await SupplierModel.find({gstin: exact(input.gstin)}).session(session) : [];
      const matches = gstMatches.length ? gstMatches : await SupplierModel.find({name: exact(input.name)}).session(session);
      if (!gstMatches.length && input.gstin && matches.some((match) => match.gstin && match.gstin.toUpperCase() !== input.gstin.toUpperCase())) throw Object.assign(new Error("The supplier name matches, but the GSTIN differs. Select the correct supplier."), {statusCode: 409});
      if (matches.length > 1) throw Object.assign(new Error("Multiple suppliers match this invoice. Select the correct supplier."), {statusCode: 409});
      supplier = matches[0] ?? (await SupplierModel.create([input], {session}))[0]!;
    }
    if (!supplier) throw Object.assign(new Error("Choose a valid supplier."), { statusCode: 400 });
    const duplicate = await PurchaseModel.findOne({ supplierId: supplier._id, invoiceNo: parsed.data.invoiceNo }).session(session);
    if (duplicate) throw Object.assign(new Error("This supplier invoice is already recorded."), { statusCode: 409 });
    const lines: Array<{
      medicineId: mongoose.Types.ObjectId;
      medicineName: string;
      category: string;
      batchNo: string;
      expiry: string;
      quantity: number;
      freeQuantity: number;
      hsn: string;
      packSize: string;
      unitsPerPack: number;
      purchaseRatePaise: number;
      mrpPaise: number;
      ptrPaise: number | null;
      ptsPaise: number | null;
      sellingPricePaise: number;
      discountPaise: number;
      discountPercent: number;
      gstPercent: number;
      cgstPercent: number;
      sgstPercent: number;
      igstPercent: number;
      cgstPaise: number;
      sgstPaise: number;
      igstPaise: number;
      totalPaise: number;
    }> = [];
    const batchSequenceByMedicine = new Map<string, number>();
    let subtotalPaise = 0;
    let lineDiscountPaise = 0;
    for (const item of parsed.data.items) {
      let medicine = item.medicineId ? await MedicineModel.findById(item.medicineId).session(session) : null;
      if (!medicine && !item.medicineId && item.medicineName) {
        const matches = await MedicineModel.find({name: exact(item.medicineName)}).session(session);
        if (matches.length > 1) throw Object.assign(new Error(`Multiple medicines match ${item.medicineName}. Select the correct medicine.`), {statusCode: 409});
        medicine = matches[0] ?? null;
        if (!medicine) {
          if (!item.category) throw Object.assign(new Error(`Choose a category for ${item.medicineName}.`), {statusCode: 400});
          [medicine] = await MedicineModel.create([{name:item.medicineName, category:item.category, unit:"unit", packSize:item.unitsPerPack, hsn:item.hsn}], {session});
        }
      }
      if (!medicine || !medicine.active) throw Object.assign(new Error("Choose an active medicine for every purchase line."), { statusCode: 400 });
      const batchNo = item.batchNo || await nextMedicineBatchCode(medicine._id, medicine.name, session, batchSequenceByMedicine);
      if (item.category && medicine.category !== item.category) medicine.category = item.category;
      if (item.hsn) medicine.hsn = item.hsn;
      if (item.category || item.hsn) await medicine.save({ session });
      const gross = item.purchaseRatePaise * item.quantity;
      const requestedDiscount = item.discountPaise > 0 ? item.discountPaise : Math.round(gross * item.discountPercent / 100);
      const appliedDiscount = Math.min(gross, requestedDiscount);
      const splitRate = item.cgstPercent + item.sgstPercent + item.igstPercent;
      const cgstPercent = splitRate === 0 ? (item.gstPercent ?? 0) / 2 : item.cgstPercent;
      const sgstPercent = splitRate === 0 ? (item.gstPercent ?? 0) / 2 : item.sgstPercent;
      const igstPercent = splitRate === 0 ? 0 : item.igstPercent;
      subtotalPaise += gross;
      lineDiscountPaise += appliedDiscount;
      lines.push({
        ...item,
        batchNo,
        medicineId: medicine._id,
        medicineName: medicine.name,
        category: item.category ?? medicine.category,
        hsn: item.hsn || medicine.hsn,
        packSize: item.packSize,
        discountPaise: appliedDiscount,
        discountPercent: item.discountPercent,
        cgstPercent,
        sgstPercent,
        igstPercent,
        gstPercent: cgstPercent + sgstPercent + igstPercent,
        ptrPaise: item.ptrPaise,
        ptsPaise: item.ptsPaise,
        cgstPaise: item.cgstPaise ?? -1,
        sgstPaise: item.sgstPaise ?? -1,
        igstPaise: 0,
        totalPaise: 0,
      });
    }
    const billDiscountPaise = Math.min(parsed.data.discountPaise, Math.max(0, subtotalPaise - lineDiscountPaise));
    const lineBases = lines.map((line) => line.purchaseRatePaise * line.quantity - line.discountPaise);
    const baseTotalPaise = lineBases.reduce((sum, amount) => sum + amount, 0);
    const allocations = lineBases.map((base) => baseTotalPaise > 0 ? Math.floor(billDiscountPaise * base / baseTotalPaise) : 0);
    let discountLeft = billDiscountPaise - allocations.reduce((sum, amount) => sum + amount, 0);
    for (let index = 0; index < allocations.length && discountLeft > 0; index += 1) {
      const room = (lineBases[index] ?? 0) - (allocations[index] ?? 0);
      const extra = Math.min(room, discountLeft);
      allocations[index] = (allocations[index] ?? 0) + extra;
      discountLeft -= extra;
    }
    let gstPaise = 0;
    const adjustedLines = lines.map((line, index) => {
      const taxablePaise = Math.max(0, (lineBases[index] ?? 0) - (allocations[index] ?? 0));
      const cgstPaise = line.cgstPaise >= 0 ? line.cgstPaise : Math.round(taxablePaise * line.cgstPercent / 100);
      const sgstPaise = line.sgstPaise >= 0 ? line.sgstPaise : Math.round(taxablePaise * line.sgstPercent / 100);
      const igstPaise = Math.round(taxablePaise * line.igstPercent / 100);
      const lineGst = cgstPaise + sgstPaise + igstPaise;
      gstPaise += lineGst;
      return {
        ...line,
        discountPaise: line.discountPaise + (allocations[index] ?? 0),
        cgstPaise,
        sgstPaise,
        igstPaise,
        totalPaise: taxablePaise + lineGst,
      };
    });
    const lineTotalPaise = adjustedLines.reduce((sum, line) => sum + line.totalPaise, 0);
    const totalPaise = lineTotalPaise + parsed.data.otherTaxPaise + parsed.data.roundOffPaise;
    if (totalPaise < 0) throw Object.assign(new Error("Other tax and round-off cannot reduce the purchase below zero."), { statusCode: 400 });
    const paid = paymentTotal(parsed.data.payments);
    if (paid > totalPaise) throw Object.assign(new Error("Payments cannot exceed the purchase total."), { statusCode: 400 });
    const purchase = await PurchaseModel.create(
      [{
        supplierId: supplier._id,
        invoiceNo: parsed.data.invoiceNo,
        grnNo: parsed.data.grnNo,
        date: parsed.data.date,
        dueDate: parsed.data.dueDate,
         items: adjustedLines,
        subtotalPaise,
         discountPaise: lineDiscountPaise + billDiscountPaise,
        gstPaise,
        otherTaxPaise: parsed.data.otherTaxPaise,
        roundOffPaise: parsed.data.roundOffPaise,
        totalPaise,
        payments: parsed.data.payments,
        status: purchaseBalanceStatus(totalPaise, paid),
        invoiceExtractionId: extraction?._id ?? null,
      }],
      { session },
    );
    if (extraction) {
      extraction.purchaseId = purchase[0]._id;
      await extraction.save({session});
    }
    for (const item of adjustedLines) {
      let batch = await BatchModel.findOne({
        medicineId: item.medicineId,
        batchNo: item.batchNo,
      }).session(session);
      if (batch && batch.expiry !== item.expiry) {
        throw Object.assign(new Error("A batch number already exists with a different expiry date."), { statusCode: 409 });
      }
      const units = (item.quantity + item.freeQuantity) * item.unitsPerPack;
      const stockDetails = {
        ...batchPricing(item, item.unitsPerPack),
        supplierId: supplier._id,
        grnNo: parsed.data.grnNo,
        supplierInvoiceNo: parsed.data.invoiceNo,
        receivedDate: parsed.data.date,
      };
      if (batch) {
        batch.quantity += units;
        batch.set(stockDetails);
        batch.ptrPaise = item.ptrPaise;
        batch.ptsPaise = item.ptsPaise;
        await batch.save({ session });
      } else {
        [batch] = await BatchModel.create(
          [{
            medicineId: item.medicineId,
            batchNo: item.batchNo,
            expiry: item.expiry,
            quantity: units,
            ...stockDetails,
            ptrPaise: item.ptrPaise,
            ptsPaise: item.ptsPaise,
          }],
          { session },
        );
      }
      await StockMovementModel.create(
        [{
          medicineId: item.medicineId,
          batchId: batch._id,
          type: "purchase",
          quantityChange: units,
          referenceId: purchase[0]._id,
        }],
        { session },
      );
    }
    return serialize(purchase[0].toObject());
  });
  res.status(201).json(result);
});

router.post("/purchases/:id/payments", async (req, res): Promise<void> => {
  const parsed = paymentInput.safeParse(req.body);
  if (!validId(req.params.id) || !parsed.success) {
    invalid(res, parsed.success ? "Purchase not found." : parsed.error.issues[0]?.message ?? "Enter a valid payment.");
    return;
  }
  const result = await transaction(async (session) => {
    const purchase = await PurchaseModel.findById(req.params.id).session(session);
    if (!purchase) throw Object.assign(new Error("Purchase not found."), { statusCode: 404 });
    const returns = await ReturnModel.find({ type: "purchase", referenceId: purchase._id }).session(session);
    const returned = returns.reduce((sum, entry) => sum + entry.amountPaise, 0);
    const netTotal = Math.max(0, purchase.totalPaise - returned);
    const newPaid = paymentTotal(purchase.payments) + paymentTotal(parsed.data.payments);
    if (newPaid > netTotal) throw Object.assign(new Error("Payment exceeds the outstanding balance after returns."), { statusCode: 400 });
    purchase.payments.push(...parsed.data.payments);
    purchase.status = purchaseBalanceStatus(netTotal, newPaid);
    await purchase.save({ session });
    return serialize(purchase.toObject());
  });
  res.json(result);
});

router.post("/purchases/:id/return", async (req, res): Promise<void> => {
  const parsed = returnInput.safeParse(req.body);
  if (!validId(req.params.id) || !parsed.success) {
    invalid(res, parsed.success ? "Purchase not found." : parsed.error.issues[0]?.message ?? "Enter a valid return.");
    return;
  }
  const result = await transaction(async (session) => {
    const purchase = await PurchaseModel.findById(req.params.id).session(session);
    if (!purchase) throw Object.assign(new Error("Purchase not found."), { statusCode: 404 });
    const priorReturns = await ReturnModel.find({ type: "purchase", referenceId: purchase._id }).session(session);
    const alreadyReturned = new Map<string, number>();
    const creditedByBatch = new Map<string, number>();
    for (const entry of priorReturns) {
      for (const item of entry.items) {
        const id = String(item.batchId);
        alreadyReturned.set(id, (alreadyReturned.get(id) ?? 0) + item.quantity);
        creditedByBatch.set(id, (creditedByBatch.get(id) ?? 0) + item.amountPaise);
      }
    }
    let amountPaise = 0;
    const returnedItems: Array<{ batchId: mongoose.Types.ObjectId; quantity: number; amountPaise: number }> = [];
    for (const item of parsed.data.items) {
      const batch = await BatchModel.findById(item.batchId).session(session);
      if (!batch) throw Object.assign(new Error("A returned batch was not found."), { statusCode: 404 });
      const lines = (purchase.items as Array<{ medicineId: unknown; batchNo: string; quantity: number; freeQuantity: number; unitsPerPack?: number; totalPaise: number }>).filter(
        (entry) => String(entry.medicineId) === String(batch.medicineId) && entry.batchNo === batch.batchNo,
      );
      const batchKey = String(batch._id);
      const previously = alreadyReturned.get(batchKey) ?? 0;
      const purchasedQuantity = lines.reduce((sum, line) => sum + (line.quantity + line.freeQuantity) * (line.unitsPerPack || 1), 0);
      const lineTotal = lines.reduce((sum, line) => sum + line.totalPaise, 0);
      const allowed = purchasedQuantity - previously;
      if (item.quantity > allowed || batch.quantity < item.quantity) {
        throw Object.assign(new Error("Return quantity exceeds the remaining purchased stock."), { statusCode: 409 });
      }
      const priorCredit = creditedByBatch.get(batchKey) ?? 0;
      const amount = purchaseReturnCredit(lineTotal, purchasedQuantity, previously, priorCredit, item.quantity);
      alreadyReturned.set(batchKey, previously + item.quantity);
      creditedByBatch.set(batchKey, priorCredit + amount);
      amountPaise += amount;
      returnedItems.push({ batchId: batch._id, quantity: item.quantity, amountPaise: amount });
      batch.quantity -= item.quantity;
      await batch.save({ session });
      await StockMovementModel.create(
        [{
          medicineId: batch.medicineId,
          batchId: batch._id,
          type: "purchase_return",
          quantityChange: -item.quantity,
          referenceId: purchase._id,
          reason: parsed.data.reason,
        }],
        { session },
      );
    }
    const [record] = await ReturnModel.create(
      [{
        type: "purchase",
        referenceId: purchase._id,
        items: returnedItems,
        amountPaise,
        reason: parsed.data.reason,
      }],
      { session },
    );
    const totalReturned = priorReturns.reduce((sum, entry) => sum + entry.amountPaise, 0) + amountPaise;
    purchase.status = purchaseBalanceStatus(Math.max(0, purchase.totalPaise - totalReturned), paymentTotal(purchase.payments));
    await purchase.save({ session });
    return serialize(record.toObject());
  });
  res.status(201).json(result);
});

router.get("/stock", async (_req, res): Promise<void> => {
  const medicines = await MedicineModel.find().sort({ name: 1 }).lean();
  const batches = await BatchModel.find().sort({ expiry: 1 }).lean();
  const grouped = new Map<string, typeof batches>();
  for (const batch of batches) {
    const key = String(batch.medicineId);
    grouped.set(key, [...(grouped.get(key) ?? []), batch]);
  }
  const items = medicines.map((medicine) => {
    const medicineBatches = grouped.get(String(medicine._id)) ?? [];
    return {
      medicine: serialize(medicine),
      quantity: medicineBatches.filter((batch) => batch.expiry >= clinicDate()).reduce((sum, batch) => sum + batch.quantity, 0),
      physicalQuantity: medicineBatches.reduce((sum, batch) => sum + batch.quantity, 0),
      batches: serialize(medicineBatches),
    };
  });
  res.json({ items, total: items.length });
});

router.get("/stock/alerts", async (_req, res): Promise<void> => {
  const today = clinicDate();
  const in90Days = new Date(`${today}T12:00:00Z`);
  in90Days.setUTCDate(in90Days.getUTCDate() + 90);
  const expiryLimit = in90Days.toISOString().slice(0, 10);
  const [medicines, batches] = await Promise.all([
    MedicineModel.find({ active: true }).lean(),
    BatchModel.find().populate("medicineId", "name reorderLevel").sort({ expiry: 1 }).lean(),
  ]);
  const stockByMedicine = new Map<string, number>();
  for (const batch of batches) {
    const id = String((batch.medicineId as unknown as { _id: mongoose.Types.ObjectId })._id ?? batch.medicineId);
    if (batch.expiry >= today) stockByMedicine.set(id, (stockByMedicine.get(id) ?? 0) + batch.quantity);
  }
  const alerts: Array<Record<string, unknown>> = [];
  for (const medicine of medicines) {
    const quantity = stockByMedicine.get(String(medicine._id)) ?? 0;
    if (quantity <= 0) alerts.push({ type: "out_of_stock", medicine, quantity });
    else if (quantity <= medicine.reorderLevel) alerts.push({ type: "low_stock", medicine, quantity });
  }
  for (const batch of batches) {
    const medicine = batch.medicineId as unknown as { _id: mongoose.Types.ObjectId; name: string };
    if (batch.quantity > 0 && batch.expiry < today) alerts.push({ type: "expired", batch, medicineName: medicine.name });
    else if (batch.quantity > 0 && batch.expiry <= expiryLimit) {
      const days = Math.ceil((new Date(`${batch.expiry}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86400000);
      const window = days <= 30 ? 30 : days <= 60 ? 60 : 90;
      alerts.push({ type: `expiring_${window}`, days, batch, medicineName: medicine.name });
    }
  }
  res.json({ items: serialize(alerts), total: alerts.length });
});

router.post("/stock/adjust", async (req, res): Promise<void> => {
  const parsed = stockAdjustmentInput.safeParse(req.body);
  if (!parsed.success || !validId(parsed.data?.batchId ?? "")) {
    invalid(res, parsed.success ? "Choose a valid stock batch." : parsed.error.issues[0]?.message ?? "Enter a stock adjustment reason.");
    return;
  }
  const result = await transaction(async (session) => {
    const batch = await BatchModel.findById(parsed.data.batchId).session(session);
    if (!batch) throw Object.assign(new Error("Stock batch not found."), { statusCode: 404 });
    if (batch.quantity + parsed.data.quantityChange < 0) {
      throw Object.assign(new Error("Stock cannot be adjusted below zero."), { statusCode: 409 });
    }
    batch.quantity += parsed.data.quantityChange;
    await batch.save({ session });
    const [movement] = await StockMovementModel.create(
      [{
        medicineId: batch.medicineId,
        batchId: batch._id,
        type: "adjustment",
        quantityChange: parsed.data.quantityChange,
        reason: parsed.data.reason,
      }],
      { session },
    );
    return serialize(movement.toObject());
  });
  res.status(201).json(result);
});

router.get("/stock/:medicineId/ledger", async (req, res): Promise<void> => {
  if (!validId(req.params.medicineId)) {
    invalid(res, "Choose a valid medicine.");
    return;
  }
  const today = clinicDate();
  const movements = await StockMovementModel.find({ medicineId: req.params.medicineId })
    .populate("batchId", "batchNo expiry")
    .sort({ createdAt: -1 })
    .lean();
  const purchaseIds = movements
    .filter((movement) => ["purchase", "purchase_return"].includes(movement.type) && movement.referenceId)
    .map((movement) => movement.referenceId);
  const billIds = movements
    .filter((movement) => ["sale", "sale_return", "adjustment"].includes(movement.type) && movement.referenceId)
    .map((movement) => movement.referenceId);
  const [purchases, bills, expiredBatches] = await Promise.all([
    PurchaseModel.find({ _id: { $in: purchaseIds } })
      .populate("supplierId", "name")
      .select("invoiceNo date supplierId")
      .lean(),
    BillModel.find({ _id: { $in: billIds } })
      .populate("patientId", "name title patientId")
      .select("invoiceNo date patientId walkInName")
      .lean(),
    BatchModel.find({ medicineId: req.params.medicineId, expiry: { $lt: today } })
      .select("batchNo expiry quantity createdAt")
      .lean(),
  ]);
  const purchaseById = new Map(purchases.map((purchase) => [String(purchase._id), purchase]));
  const billById = new Map(bills.map((bill) => [String(bill._id), bill]));
  const movementRows = movements.map((movement) => {
    const referenceId = movement.referenceId ? String(movement.referenceId) : "";
    const purchase = purchaseById.get(referenceId);
    const bill = billById.get(referenceId);
    const supplier = purchase?.supplierId as unknown as { name?: string } | null | undefined;
    const patient = bill?.patientId as unknown as { name?: string; patientId?: string } | null | undefined;
    const reference = purchase
      ? {
          type: "purchase",
          invoiceNo: purchase.invoiceNo,
          date: purchase.date,
          partyName: supplier?.name ?? "",
        }
      : bill
        ? {
            type: "bill",
            invoiceNo: bill.invoiceNo,
            date: bill.date,
            partyName: patient?.name ?? bill.walkInName ?? "",
            patientId: patient?.patientId ?? "",
          }
        : null;
    return { ...movement, reference };
  });
  const expiryRows = expiredBatches.map((batch) => {
    const batchMovements = movements.filter((movement) => {
      const movementBatch = movement.batchId as unknown as { _id?: unknown } | null;
      return String(movementBatch?._id ?? movement.batchId) === String(batch._id);
    });
    const quantityChangedAfterExpiry = batchMovements
      .filter((movement) => clinicDate(movement.createdAt) > batch.expiry)
      .reduce((sum, movement) => sum + movement.quantityChange, 0);
    return {
      _id: `expiry-${String(batch._id)}`,
      medicineId: req.params.medicineId,
      batchId: batch,
      type: "expiry",
      quantityChange: 0,
      expiredQuantityAtExpiry: Math.max(0, batch.quantity - quantityChangedAfterExpiry),
      referenceId: null,
      reference: null,
      reason: "Expiry status only; physical stock is not removed automatically.",
      createdAt: batch.expiry,
    };
  });
  const items = [...movementRows, ...expiryRows].sort(
    (a, b) => new Date(String(b.createdAt)).getTime() - new Date(String(a.createdAt)).getTime(),
  );
  res.json({ items: serialize(items), total: items.length });
});

router.get("/bills", async (req, res): Promise<void> => {
  const filter: Record<string, unknown> = {};
  const paymentDate = typeof req.query.paymentDate === "string" ? req.query.paymentDate : "";
  if (paymentDate) {
    const parsedDate = new Date(`${paymentDate}T00:00:00.000Z`);
    const validatedDate = ListBillsQueryParams.shape.paymentDate.safeParse(parsedDate);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== paymentDate || !validatedDate.success) {
      invalid(res, "Choose a valid payment date.");
      return;
    }
    filter.status = { $ne: "Cancelled" };
    filter["payments.paidAt"] = {
      $gte: new Date(`${paymentDate}T00:00:00+05:30`),
      $lte: new Date(`${paymentDate}T23:59:59.999+05:30`),
    };
  } else if (typeof req.query.from === "string" && typeof req.query.to === "string") {
    filter.date = { $gte: req.query.from, $lte: req.query.to };
  }
  if (typeof req.query.patientId === "string" && validId(req.query.patientId)) filter.patientId = req.query.patientId;
  const bills = await BillModel.find(filter)
    .populate("patientId", "patientId title name phone age gender address")
    .sort({ date: -1, createdAt: -1 })
    .limit(1000)
    .lean();
  const returns = await ReturnModel.find({ type: "sale", referenceId: { $in: bills.map((bill) => bill._id) } }).select("referenceId amountPaise items").lean();
  const returned = new Map<string, number>();
  const returnCounts = new Map<string, number>();
  const returnedItemsByBill = new Map<string, Map<string, { batchId: string; quantity: number; amountPaise: number }>>();
  for (const entry of returns) {
    const referenceId = String(entry.referenceId);
    returned.set(referenceId, (returned.get(referenceId) ?? 0) + entry.amountPaise);
    returnCounts.set(referenceId, (returnCounts.get(referenceId) ?? 0) + 1);
    const itemsByBatch = returnedItemsByBill.get(referenceId) ?? new Map<string, { batchId: string; quantity: number; amountPaise: number }>();
    for (const item of entry.items ?? []) {
      const batchId = String(item.batchId);
      const previous = itemsByBatch.get(batchId);
      itemsByBatch.set(batchId, {
        batchId,
        quantity: (previous?.quantity ?? 0) + item.quantity,
        amountPaise: (previous?.amountPaise ?? 0) + item.amountPaise,
      });
    }
    returnedItemsByBill.set(referenceId, itemsByBatch);
  }
  const items = bills.map((bill) => {
    const returnedPaise = returned.get(String(bill._id)) ?? 0;
    return {
      ...bill,
      returnedPaise,
      returnCount: returnCounts.get(String(bill._id)) ?? 0,
      returnedItemsByBatch: [...(returnedItemsByBill.get(String(bill._id))?.values() ?? [])],
      refundDuePaise: bill.status === "Cancelled" ? bill.paidPaise : Math.max(0, bill.paidPaise - Math.max(0, bill.totalPaise - returnedPaise)),
    };
  });
  res.json({ items: serialize(await receiptBatchDetails(items)), total: items.length });
});

router.get("/pharmacy/resale-patients", async (_req, res): Promise<void> => {
  const patients = await PatientModel.find({ archived: { $ne: true } })
    .select("_id patientId title name phone age gender address")
    .sort({ name: 1 })
    .limit(5000)
    .lean();
  res.json({ items: serialize(patients), total: patients.length });
});

router.get("/pharmacy/resale-stock", async (_req, res): Promise<void> => {
  const today = clinicDate();
  const [medicines, batches] = await Promise.all([
    MedicineModel.find({ active: true })
      .select("_id name genericName category unit packSize gstPercent active")
      .sort({ name: 1 })
      .lean(),
    BatchModel.find({ expiry: { $gte: today }, quantity: { $gt: 0 } })
      .select("_id medicineId batchNo expiry quantity mrpPaise packSize packMrpPaise createdAt")
      .sort({ expiry: 1, createdAt: 1 })
      .lean(),
  ]);
  const batchesByMedicine = new Map<string, typeof batches>();
  for (const batch of batches) {
    const medicineId = String(batch.medicineId);
    batchesByMedicine.set(medicineId, [...(batchesByMedicine.get(medicineId) ?? []), batch]);
  }
  const items = medicines.map((medicine) => {
    const medicineBatches = batchesByMedicine.get(String(medicine._id)) ?? [];
    return {
      medicine: serialize(medicine),
      quantity: medicineBatches.reduce((sum, batch) => sum + batch.quantity, 0),
      batches: serialize(medicineBatches),
    };
  });
  res.json({ items, total: items.length });
});

router.get("/pharmacy/resale-bills", async (_req, res): Promise<void> => {
  const bills = await BillModel.find({ pharmacyResale: true })
    .populate("patientId", "patientId title name phone age gender address")
    .sort({ date: -1, createdAt: -1 })
    .limit(1000)
    .lean();
  const returns = await ReturnModel.find({ type: "sale", referenceId: { $in: bills.map((bill) => bill._id) } })
    .select("referenceId amountPaise items")
    .lean();
  const returned = new Map<string, number>();
  const returnCounts = new Map<string, number>();
  const returnedItemsByBill = new Map<string, Map<string, { batchId: string; quantity: number; amountPaise: number }>>();
  for (const entry of returns) {
    const referenceId = String(entry.referenceId);
    returned.set(referenceId, (returned.get(referenceId) ?? 0) + entry.amountPaise);
    returnCounts.set(referenceId, (returnCounts.get(referenceId) ?? 0) + 1);
    const itemsByBatch = returnedItemsByBill.get(referenceId) ?? new Map<string, { batchId: string; quantity: number; amountPaise: number }>();
    for (const item of entry.items ?? []) {
      const batchId = String(item.batchId);
      const previous = itemsByBatch.get(batchId);
      itemsByBatch.set(batchId, {
        batchId,
        quantity: (previous?.quantity ?? 0) + item.quantity,
        amountPaise: (previous?.amountPaise ?? 0) + item.amountPaise,
      });
    }
    returnedItemsByBill.set(referenceId, itemsByBatch);
  }
  const items = bills.map((bill) => {
    const returnedPaise = returned.get(String(bill._id)) ?? 0;
    return {
      ...bill,
      returnedPaise,
      returnCount: returnCounts.get(String(bill._id)) ?? 0,
      returnedItemsByBatch: [...(returnedItemsByBill.get(String(bill._id))?.values() ?? [])],
      refundDuePaise: bill.status === "Cancelled"
        ? bill.paidPaise
        : Math.max(0, bill.paidPaise - Math.max(0, bill.totalPaise - returnedPaise)),
    };
  });
  res.json({ items: serialize(await receiptBatchDetails(items)), total: items.length });
});

router.post("/pharmacy/resale-bills", async (req, res): Promise<void> => {
  const parsed = billInput.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, parsed.error.issues[0]?.message ?? "Review the resale bill details.");
    return;
  }
  if (
    !parsed.data.patientId
    || !validId(parsed.data.patientId)
    || parsed.data.walkInName.trim()
    || parsed.data.prescriptionId
    || parsed.data.lines.some((line) => line.type !== "medicine")
    || parsed.data.lines.some((line) => !line.batchId)
    || parsed.data.lines.some((line) => line.unitPricePaise === undefined)
  ) {
    invalid(res, "Choose a patient, a batch and unit price for every medicine item. Pharmacy resale bills cannot use a prescription or walk-in customer.");
    return;
  }
  const unitPriceOverrides = new Map<(typeof parsed.data.lines)[number], number>();
  for (const line of parsed.data.lines) {
    if (line.unitPricePaise !== undefined) unitPriceOverrides.set(line, line.unitPricePaise);
  }
  const result = await transaction(async (session) => {
    const patient = await PatientModel.findById(parsed.data.patientId).session(session);
    if (!patient || patient.archived) throw Object.assign(new Error("Choose an active patient."), { statusCode: 404 });
    return createBillInSession(parsed.data, session, undefined, "mrpInclusive", false, unitPriceOverrides, true);
  });
  res.status(201).json(result);
});

router.post("/bills/:id/split", requireAdmin, async (req, res): Promise<void> => {
  const billId = Array.isArray(req.params.id) ? req.params.id[0] ?? "" : req.params.id;
  if (!validId(billId)) {
    invalid(res, "Choose a valid invoice.");
    return;
  }
  const result = await transaction((session) => splitUnpaidBillInSession(billId, session));
  res.status(result.alreadySplit ? 200 : 201).json({ items: result.items, total: result.total });
});

router.post("/prescriptions/:id/invoices", async (req, res): Promise<void> => {
  if (req.method === "POST") {
    res.status(409).json({
      error: "Prescription invoicing is disabled. Clinic service payments are collected at appointment booking; medicine sales are created in Pharmacy > Resale Bills.",
    });
    return;
  }
  const prescriptionId = Array.isArray(req.params.id) ? req.params.id[0] ?? "" : req.params.id;
  const parsed = CreatePrescriptionInvoicesBody.safeParse(req.body);
  if (!validId(prescriptionId) || !parsed.success) {
    invalid(res, parsed.success ? "Choose a valid prescription." : parsed.error.issues[0]?.message ?? "Review invoice options.");
    return;
  }
  const invoices = await transaction(async (session) => {
    const prescription = await PrescriptionModel.findById(prescriptionId).session(session);
    if (!prescription) throw Object.assign(new Error("Prescription not found."), { statusCode: 404 });
    const patient = await PatientModel.findById(prescription.patientId).session(session);
    if (!patient || patient.archived) throw Object.assign(new Error("Choose an active patient."), { statusCode: 404 });
    const existingBill = await BillModel.exists({ prescriptionId: prescription._id, status: { $nin: ["Cancelled", "Returned"] } }).session(session);
    if (existingBill) throw Object.assign(new Error("Active invoices already exist for this prescription."), { statusCode: 409 });
    const settings = await ClinicSettingsModel.findOne({ key: "primary" }).session(session).lean();
    if (!settings) throw new Error("Clinic settings are not available.");

    const services = settings.services as Array<{ id: string; category?: string; active: boolean }>;
    const paidAppointmentBills = prescription.appointmentId
      ? await BillModel.find({ appointmentId: prescription.appointmentId, status: "Paid" }).select("lines").session(session).lean()
      : [];
    const paidServiceIds = new Set(paidAppointmentBills.flatMap((bill) => bill.lines.map((line: { serviceId?: string }) => String(line.serviceId ?? ""))).filter(Boolean));
    const serviceIds = Array.isArray(prescription.serviceIds)
      ? [...new Set(prescription.serviceIds.map(String))].filter((id) => !paidServiceIds.has(id))
      : [];
    const selectedServices = serviceIds.map((id) => services.find((service) => service.id === id));
    if (selectedServices.some((service) => !service || !service.active)) {
      throw Object.assign(new Error("A selected clinic service is no longer active. Update the prescription before invoicing."), { statusCode: 400 });
    }
    const requestedServicePriceOverrides = parsed.data.servicePriceOverrides ?? [];
    const servicePriceOverrides = new Map(requestedServicePriceOverrides.map((entry) => [entry.serviceId, entry.unitPricePaise]));
    if (servicePriceOverrides.size !== requestedServicePriceOverrides.length || requestedServicePriceOverrides.some((entry) => !serviceIds.includes(entry.serviceId))) {
      throw Object.assign(new Error("Choose a selected clinic service for each price override."), { statusCode: 400 });
    }

    type BillLine = ReturnType<typeof billInput.parse>["lines"][number];
    const groups = new Map<InvoiceCategory, BillLine[]>();
    const unitPriceOverrides = new Map<BillLine, number>();
    const addLine = (category: InvoiceCategory, line: BillLine, unitPriceOverride?: number) => {
      const categoryLines = groups.get(category) ?? [];
      categoryLines.push(line);
      groups.set(category, categoryLines);
      if (unitPriceOverride !== undefined) unitPriceOverrides.set(line, unitPriceOverride);
    };
    for (const service of selectedServices) {
      if (!service) continue;
      const category: InvoiceCategory = service.category === "consultation" ? "consultation" : "procedure";
      addLine(
        category,
        { type: "service", serviceId: service.id, quantity: 1, discountPaise: 0 },
        servicePriceOverrides.get(service.id),
      );
    }
    const items = Array.isArray(prescription.items)
      ? prescription.items as unknown as Array<{ medicineId?: unknown; medicineName?: unknown; quantity?: unknown; purchaseSource?: string }>
      : [];
    const requestedClinicIndexes = parsed.data.clinicMedicineItemIndexes;
    let clinicIndexSet: Set<number> | undefined;
    if (requestedClinicIndexes !== undefined) {
      clinicIndexSet = new Set(requestedClinicIndexes);
      if (clinicIndexSet.size !== requestedClinicIndexes.length || requestedClinicIndexes.some((index) => index >= items.length || !String(items[index]?.medicineName ?? "").trim())) {
        throw Object.assign(new Error("Choose valid prescribed medicines for clinic billing."), { statusCode: 400 });
      }
      if (parsed.data.includeMedicines !== (requestedClinicIndexes.length > 0)) {
        throw Object.assign(new Error("Clinic medicine selections do not match the invoice options."), { statusCode: 400 });
      }
      items.forEach((item, index) => {
        item.purchaseSource = clinicIndexSet?.has(index) ? "clinic" : "outside";
      });
    }

    const medicineIndexesToInvoice = requestedClinicIndexes ?? (parsed.data.includeMedicines ? items.map((_, index) => index) : []);
    const requestedMedicinePriceOverrides = parsed.data.medicinePriceOverrides ?? [];
    const medicinePriceOverrides = new Map(requestedMedicinePriceOverrides.map((entry) => [entry.itemIndex, entry.unitPricePaise]));
    if (
      medicinePriceOverrides.size !== requestedMedicinePriceOverrides.length ||
      requestedMedicinePriceOverrides.some((entry) => !medicineIndexesToInvoice.includes(entry.itemIndex))
    ) {
      throw Object.assign(new Error("Choose a clinic-billed prescription medicine for each price override."), { statusCode: 400 });
    }
    for (const index of medicineIndexesToInvoice) {
      const item = items[index];
      if (!item || !String(item.medicineName ?? "").trim()) continue;
      const medicineId = String(item.medicineId ?? "");
      if (!validId(medicineId)) {
        throw Object.assign(new Error(`Select a pharmacy catalog item for ${String(item.medicineName)} before billing it through the clinic.`), { statusCode: 400 });
      }
      const quantity = Math.max(1, Math.ceil(Number(item.quantity) || 1));
      addLine(
        "medicine",
        { type: "medicine", medicineId, quantity, discountPaise: 0 },
        medicinePriceOverrides.get(index),
      );
    }
    if (groups.size === 0 && requestedClinicIndexes === undefined) {
      throw Object.assign(new Error("This prescription has no unpaid services or medicines to invoice."), { statusCode: 400 });
    }
    if (groups.size > 0) prescription.billingRevision = Math.max(0, Number(prescription.billingRevision) || 0) + 1;
    if (groups.size > 0 || requestedClinicIndexes !== undefined) await prescription.save({ session });

    const invoices = [];
    const patientId = String(prescription.patientId);
    const categoryOrder: InvoiceCategory[] = ["consultation", "procedure", "medicine"];
    for (const category of categoryOrder) {
      const lines = groups.get(category);
      if (!lines?.length) continue;
      invoices.push(await createBillInSession({
        patientId,
        walkInName: "",
        prescriptionId,
        discountPaise: 0,
        lines,
        payments: [],
      }, session, category, category === "medicine" ? "mrpInclusive" : "selling", category === "medicine", unitPriceOverrides));
    }
    return invoices;
  });
  res.status(201).json({ items: invoices, total: invoices.length });
});

router.post("/prescriptions/:id/medicine-purchase-adjustments", async (req, res): Promise<void> => {
  if (req.method === "POST") {
    res.status(409).json({
      error: "Prescription medicine adjustments are disabled. Create any optional medicine sale in Pharmacy > Resale Bills.",
    });
    return;
  }
  const prescriptionId = Array.isArray(req.params.id) ? req.params.id[0] ?? "" : req.params.id;
  const parsed = AdjustPrescriptionMedicinePurchasesBody.safeParse(req.body);
  if (!validId(prescriptionId) || !parsed.success) {
    invalid(res, parsed.success ? "Choose a valid prescription." : parsed.error.issues[0]?.message ?? "Review medicine purchase choices.");
    return;
  }
  const result = await transaction(async (session) => {
    const prescription = await PrescriptionModel.findById(prescriptionId).session(session);
    if (!prescription) throw Object.assign(new Error("Prescription not found."), { statusCode: 404 });
    const medicineBills = await BillModel.find({
      prescriptionId: prescription._id,
      invoiceCategory: "medicine",
      status: { $ne: "Cancelled" },
    }).sort({ createdAt: -1 }).session(session);
    if (medicineBills.length === 0) throw Object.assign(new Error("The prescription has no medicine invoice to adjust."), { statusCode: 404 });
    if (medicineBills.length !== 1) {
      throw Object.assign(new Error("Multiple medicine invoices exist for this prescription. Ask an administrator to review them before changing purchase choices."), { statusCode: 409 });
    }
    const bill = medicineBills[0];
    if (
      !["Due", "Adjusted"].includes(bill.status) ||
      bill.paidPaise !== 0 ||
      bill.duePaise !== bill.totalPaise ||
      bill.payments.length > 0 ||
      bill.medicinesProvided
    ) {
      throw Object.assign(new Error("Only an unpaid medicine invoice with no recorded handoff can be changed."), { statusCode: 409 });
    }
    const priorReturns = await ReturnModel.exists({ type: "sale", referenceId: bill._id }).session(session);
    if (priorReturns) {
      throw Object.assign(new Error("This invoice has a return history and cannot be changed through purchase choices."), { statusCode: 409 });
    }

    type PrescriptionMedicine = { medicineId?: unknown; medicineName?: unknown; quantity?: unknown; purchaseSource?: string };
    const items = Array.isArray(prescription.items)
      ? prescription.items as unknown as PrescriptionMedicine[]
      : [];
    const requestedClinicIndexes = parsed.data.clinicMedicineItemIndexes;
    const clinicIndexes = new Set(requestedClinicIndexes);
    if (
      clinicIndexes.size !== requestedClinicIndexes.length ||
      requestedClinicIndexes.some((index) => index >= items.length || !String(items[index]?.medicineName ?? "").trim())
    ) {
      throw Object.assign(new Error("Choose valid prescribed medicines."), { statusCode: 400 });
    }

    const changedItemIndexes = new Set<number>();
    items.forEach((item, index) => {
      if ((item.purchaseSource !== "outside") !== clinicIndexes.has(index)) changedItemIndexes.add(index);
    });
    if (changedItemIndexes.size === 0) {
      throw Object.assign(new Error("No new medicine purchase changes were selected."), { statusCode: 400 });
    }

    const medicineIdCounts = new Map<string, number>();
    for (const item of items) {
      const medicineId = String(item.medicineId ?? "");
      if (medicineId) medicineIdCounts.set(medicineId, (medicineIdCounts.get(medicineId) ?? 0) + 1);
    }
    if (!bill.originalIssuedLines.length && bill.originalIssuedTotalPaise == null) {
      bill.originalIssuedLines = bill.lines.map((line: any) => line.toObject());
      bill.originalIssuedTotalPaise = bill.totalPaise;
    }
    const medicineLines = bill.originalIssuedLines as unknown as Array<{ type: string; medicineId?: unknown; batchId?: unknown; quantity: number; totalPaise: number }>;
    const adjustments: Array<{ medicineId: mongoose.Types.ObjectId; medicineName: string; batchId: mongoose.Types.ObjectId; quantity: number; amountPaise: number; choice: "outside" | "clinic"; reason: string }> = [];
    let adjustedPaise = 0;
    for (const index of changedItemIndexes) {
      const item = items[index];
      const medicineId = String(item.medicineId ?? "");
      const medicineName = String(item.medicineName ?? "medicine");
      if (!validId(medicineId) || medicineIdCounts.get(medicineId) !== 1) {
        throw Object.assign(new Error(`Cannot safely match ${medicineName} to one invoice line. No changes were made.`), { statusCode: 409 });
      }
      const prescribedQuantity = Math.max(1, Math.ceil(Number(item.quantity) || 1));
      const matchingLines = medicineLines.filter((line) => line.type === "medicine" && String(line.medicineId ?? "") === medicineId);
      const billedQuantity = matchingLines.reduce((sum, line) => sum + Math.max(0, Number(line.quantity) || 0), 0);
      if (billedQuantity !== prescribedQuantity || matchingLines.some((line) => !validId(String(line.batchId ?? "")))) {
        throw Object.assign(new Error(`Invoice quantity for ${medicineName} does not match the prescription. No changes were made.`), { statusCode: 409 });
      }
      for (const line of matchingLines) {
        const batchId = String(line.batchId);
        adjustedPaise += Number(line.totalPaise);
        adjustments.push({
          medicineId: new mongoose.Types.ObjectId(medicineId),
          medicineName,
          batchId: new mongoose.Types.ObjectId(batchId),
          quantity: Number(line.quantity),
          amountPaise: Number(line.totalPaise),
          choice: clinicIndexes.has(index) ? "clinic" : "outside",
          reason: "Patient changed medicine purchase choice before handoff.",
        });
      }
    }

    if (bill.stockDeducted !== false) {
      for (const line of bill.lines) {
        if (line.type !== "medicine") continue;
        const batch = await BatchModel.findById(line.batchId).session(session);
        if (!batch || String(batch.medicineId) !== String(line.medicineId)) {
          throw Object.assign(new Error("The billed medicine stock batch could not be verified. No changes were made."), { statusCode: 409 });
        }
        batch.quantity += line.quantity;
        await batch.save({ session });
        await StockMovementModel.create([{
          medicineId: batch.medicineId,
          batchId: batch._id,
          type: "adjustment",
          quantityChange: line.quantity,
          referenceId: bill._id,
          reason: "Unpaid invoice moved to stock deduction at final payment.",
        }], { session });
      }
      bill.stockDeducted = false;
    }

    bill.prescriptionPurchaseAdjustments.push(...adjustments);
    const selectedIds = new Set(requestedClinicIndexes.map((index) => String(items[index].medicineId ?? "")));
    const remainingLines = bill.originalIssuedLines.filter((line: any) => line.type !== "medicine" || selectedIds.has(String(line.medicineId ?? "")));
    bill.set("lines", remainingLines.map((line: any) => line.toObject()));
    bill.discountPaise = remainingLines.reduce((sum: number, line: any) => sum + Number(line.discountPaise), 0);
    bill.gstPaise = remainingLines.reduce((sum: number, line: any) => sum + Number(line.gstPaise), 0);
    bill.totalPaise = remainingLines.reduce((sum: number, line: any) => sum + Number(line.totalPaise), 0);
    bill.duePaise = Math.max(0, bill.totalPaise - bill.paidPaise);
    bill.status = remainingLines.length === 0 || bill.totalPaise === 0 ? "Adjusted" : "Due";
    await bill.save({ session });

    items.forEach((item, index) => {
      item.purchaseSource = clinicIndexes.has(index) ? "clinic" : "outside";
    });
    await prescription.save({ session });
    return {
      bill: serialize(bill.toObject()),
      adjustedPaise,
      prescription: serialize(prescription.toObject()),
    };
  });
  res.json(result);
});

router.post("/prescriptions/:id/payments", async (req, res): Promise<void> => {
  const prescriptionId = Array.isArray(req.params.id) ? req.params.id[0] ?? "" : req.params.id;
  const parsed = RecordPrescriptionPaymentsBody.safeParse(req.body);
  if (!validId(prescriptionId) || !parsed.success) {
    invalid(res, parsed.success ? "Choose a valid prescription." : parsed.error.issues[0]?.message ?? "Review payment details.");
    return;
  }

  const result = await transaction(async (session) => {
    const prescription = await PrescriptionModel.findById(prescriptionId).select("_id").session(session);
    if (!prescription) throw Object.assign(new Error("Prescription not found."), { statusCode: 404 });

    const invoices = await BillModel.find({
      prescriptionId: prescription._id,
      status: { $nin: ["Cancelled", "Returned"] },
      duePaise: { $gt: 0 },
    }).sort({ invoiceCategory: 1, invoiceNo: 1 }).session(session);
    if (!invoices.length) {
      throw Object.assign(new Error("No outstanding invoices remain for this prescription."), { statusCode: 409 });
    }

    for (const invoice of invoices) {
      await finalizeMedicineStock(invoice, session);
      const amountPaise = invoice.duePaise;
      invoice.payments.push({ mode: parsed.data.mode, amountPaise, paidAt: parsed.data.paidAt });
      invoice.paidPaise += amountPaise;
      invoice.duePaise = 0;
      invoice.status = "Paid";
      await invoice.save({ session });
    }

    const updatedInvoices = invoices.map((invoice) => invoice.toObject());
    return { items: updatedInvoices, total: updatedInvoices.length };
  });

  res.json({ items: serialize(result.items), total: result.total });
});

router.post("/bills", async (req, res): Promise<void> => {
  const parsed = billInput.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, parsed.error.issues[0]?.message ?? "Review the bill details.");
    return;
  }
  if (!parsed.data.patientId && !parsed.data.walkInName.trim()) {
    invalid(res, "Choose a patient or enter a walk-in customer name.");
    return;
  }
  if (parsed.data.prescriptionId) {
    invalid(res, "Prescription billing is disabled. Clinic service payments are collected at appointment booking; medicine sales are created in Pharmacy > Resale Bills.");
    return;
  }
  if (parsed.data.lines.some((line) => line.type === "medicine")) {
    invalid(res, "Medicine sales must be created in Pharmacy > Resale Bills.");
    return;
  }
  if (parsed.data.lines.some((line) => line.unitPricePaise !== undefined)) {
    invalid(res, "Unit price overrides are only supported for pharmacy resale bills.");
    return;
  }
  const result = await transaction(async (session) => {
    if (parsed.data.patientId) {
      const patient = await PatientModel.findById(parsed.data.patientId).session(session);
      if (!patient || patient.archived) throw Object.assign(new Error("Choose an active patient."), { statusCode: 404 });
    }
    return createBillInSession(parsed.data, session, undefined, "mrpInclusive");
  });
  res.status(201).json(result);
});

router.get(["/bills/:id", "/pharmacy/resale-bills/:id"], async (req, res): Promise<void> => {
  const billId = Array.isArray(req.params.id) ? req.params.id[0] ?? "" : req.params.id;
  if (!validId(billId)) {
    res.status(404).json({ error: "Bill not found." });
    return;
  }
  const bill = await BillModel.findById(billId)
    .populate("patientId", "patientId title name phone age gender address")
    .lean();
  if (!bill || (req.path.startsWith("/pharmacy/resale-bills/") && !bill.pharmacyResale)) {
    res.status(404).json({ error: "Bill not found." });
    return;
  }
  res.json(serialize((await receiptBatchDetails([bill]))[0]));
});

router.put("/bills/:id", async (req, res): Promise<void> => {
  const params = EditBillParams.safeParse(req.params);
  const parsed = EditBillBody.safeParse(req.body);
  if (!params.success || !parsed.success || !validId(params.success ? params.data.id : "")) {
    invalid(res, parsed.success ? "Choose a valid invoice." : parsed.error.issues[0]?.message ?? "Review the bill changes.");
    return;
  }
  const result = await transaction((session) =>
    editBillInSession(params.data.id, parsed.data, req.admin?.id ?? "", session),
  );
  res.json(result);
});

router.post(["/bills/:id/payments", "/pharmacy/resale-bills/:id/payments"], async (req, res): Promise<void> => {
  const parsed = paymentInput.safeParse(req.body);
  const billId = Array.isArray(req.params.id) ? req.params.id[0] ?? "" : req.params.id;
  if (!validId(billId) || !parsed.success) {
    invalid(res, parsed.success ? "Bill not found." : parsed.error.issues[0]?.message ?? "Enter a valid payment.");
    return;
  }
  const result = await transaction(async (session) => {
    const bill = await BillModel.findById(billId).session(session);
    if (!bill || bill.status === "Cancelled" || (req.path.startsWith("/pharmacy/resale-bills/") && !bill.pharmacyResale)) {
      throw Object.assign(new Error("Bill not found or cancelled."), { statusCode: 404 });
    }
    const additional = paymentTotal(parsed.data.payments);
    if (additional > bill.duePaise) throw Object.assign(new Error("Payment exceeds the outstanding balance."), { statusCode: 400 });
    if (additional === bill.duePaise) await finalizeMedicineStock(bill, session);
    bill.payments.push(...parsed.data.payments);
    bill.paidPaise += additional;
    bill.duePaise -= additional;
    bill.status = bill.duePaise === 0 ? "Paid" : bill.paidPaise > 0 ? "Partial" : "Due";
    await bill.save({ session });
    return serialize(bill.toObject());
  });
  res.json(result);
});

router.patch("/bills/:id/medicine-provided", async (req, res): Promise<void> => {
  const billId = Array.isArray(req.params.id) ? req.params.id[0] ?? "" : req.params.id;
  const parsed = UpdateBillMedicineProvidedBody.safeParse(req.body);
  if (!validId(billId) || !parsed.success) {
    invalid(res, parsed.success ? "Bill not found." : parsed.error.issues[0]?.message ?? "Review medicine-provided status.");
    return;
  }
  const bill = await BillModel.findById(billId);
  if (!bill || bill.status === "Cancelled" || bill.status === "Returned") {
    res.status(404).json({ error: "Active bill not found." });
    return;
  }
  const hasMedicines = bill.lines.some((line: { type: string }) => line.type === "medicine");
  if (parsed.data.provided && bill.stockDeducted === false) {
    invalid(res, "Complete the medicine payment before recording handoff.");
    return;
  }
  if (parsed.data.provided && !hasMedicines) {
    invalid(res, "This bill has no medicine items to mark as provided.");
    return;
  }
  bill.medicinesProvided = parsed.data.provided;
  bill.medicinesProvidedAt = parsed.data.provided ? new Date() : null;
  bill.medicinesProvidedBy = parsed.data.provided ? (req.admin?.id ?? "") : "";
  await bill.save();
  res.json(serialize(bill.toObject()));
});

router.post(["/bills/:id/return", "/pharmacy/resale-bills/:id/return"], async (req, res): Promise<void> => {
  const parsed = returnInput.safeParse(req.body);
  const billId = Array.isArray(req.params.id) ? req.params.id[0] ?? "" : req.params.id;
  if (!validId(billId) || !parsed.success) {
    invalid(res, parsed.success ? "Bill not found." : parsed.error.issues[0]?.message ?? "Enter a valid return.");
    return;
  }
  const result = await transaction(async (session) => {
    const bill = await BillModel.findById(billId).session(session);
    if (!bill || bill.status === "Cancelled" || (req.path.startsWith("/pharmacy/resale-bills/") && !bill.pharmacyResale)) {
      throw Object.assign(new Error("Bill not found or cancelled."), { statusCode: 404 });
    }
    if (bill.stockDeducted === false) throw Object.assign(new Error("Medicines have not been purchased yet."), { statusCode: 409 });
    const prior = await ReturnModel.find({ type: "sale", referenceId: bill._id }).session(session);
    const previouslyReturned = new Map<string, number>();
    const previousCredits = new Map<string, number>();
    for (const record of prior) {
      for (const item of record.items) {
        const key = String(item.batchId);
        previouslyReturned.set(key, (previouslyReturned.get(key) ?? 0) + item.quantity);
        previousCredits.set(key, (previousCredits.get(key) ?? 0) + item.amountPaise);
      }
    }
    const items: Array<{ batchId: mongoose.Types.ObjectId; quantity: number; amountPaise: number }> = [];
    let amountPaise = 0;
    for (const requested of parsed.data.items) {
      const batch = await BatchModel.findById(requested.batchId).session(session);
      if (!batch) throw Object.assign(new Error("Returned batch not found."), { statusCode: 404 });
      const lines = (bill.lines as Array<{ type: string; batchId?: unknown; quantity: number; totalPaise: number }>).filter(
        (entry) => entry.type === "medicine" && String(entry.batchId) === String(batch._id),
      );
      const key = String(batch._id);
      const priorQuantity = previouslyReturned.get(key) ?? 0;
      const sold = lines.reduce((sum, line) => sum + line.quantity, 0);
      const lineTotal = lines.reduce((sum, line) => sum + line.totalPaise, 0);
      if (!sold || requested.quantity > sold - priorQuantity) {
        throw Object.assign(new Error("Return quantity exceeds the billed quantity for this batch."), { statusCode: 409 });
      }
      const priorCredit = previousCredits.get(key) ?? 0;
      const amount = purchaseReturnCredit(lineTotal, sold, priorQuantity, priorCredit, requested.quantity);
      previouslyReturned.set(key, priorQuantity + requested.quantity);
      previousCredits.set(key, priorCredit + amount);
      amountPaise += amount;
      items.push({ batchId: batch._id, quantity: requested.quantity, amountPaise: amount });
      batch.quantity += requested.quantity;
      await batch.save({ session });
      await StockMovementModel.create(
        [{
          medicineId: batch.medicineId,
          batchId: batch._id,
          type: "sale_return",
          quantityChange: requested.quantity,
          referenceId: bill._id,
          reason: parsed.data.reason,
        }],
        { session },
      );
    }
    const [record] = await ReturnModel.create(
      [{ type: "sale", referenceId: bill._id, items, amountPaise, reason: parsed.data.reason }],
      { session },
    );
    const returned = prior.reduce((sum, entry) => sum + entry.amountPaise, 0) + amountPaise;
    bill.duePaise = Math.max(0, bill.totalPaise - bill.paidPaise - returned);
    if (returned >= bill.totalPaise) bill.status = "Returned";
    else if (bill.duePaise === 0) bill.status = "Paid";
    else bill.status = bill.paidPaise > 0 ? "Partial" : "Due";
    await bill.save({ session });
    return serialize(record.toObject());
  });
  res.status(201).json(result);
});

router.post("/bills/:id/cancel", (_req, res): void => {
  res.status(403).json({ error: "Issued invoices cannot be cancelled." });
});

export default router;
