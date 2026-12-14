import mongoose, { type ClientSession } from "mongoose";
import { purchaseReturnCredit } from "../lib/purchase-return-credit";
import { Router, type IRouter, type Response } from "express";
import {
  BatchModel,
  BillModel,
  ClinicSettingsModel,
  InvoiceExtractionModel,
  MedicineModel,
  PatientModel,
  PrescriptionModel,
  PurchaseModel,
  ReturnModel,
  StockMovementModel,
  SupplierModel,
} from "../lib/models";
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
import { UpdateBillMedicineProvidedBody } from "@workspace/api-zod";
import {
  calculateTaxable,
  clinicDate,
  financialYear,
  nextSequence,
  serialize,
} from "../lib/clinic-utils";

const router: IRouter = Router();

function invalid(res: Response, message: string): void {
  res.status(400).json({ error: message });
}

function validId(id: string): boolean {
  return mongoose.isValidObjectId(id);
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
  const medicines = await MedicineModel.find(filter).sort({ name: 1 }).limit(500).lean();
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
          [medicine] = await MedicineModel.create([{name:item.medicineName, category:item.category, unit:"unit", packSize:1, hsn:item.hsn}], {session});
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
      if (batch) {
        batch.quantity += item.quantity + item.freeQuantity;
        batch.purchaseRatePaise = item.purchaseRatePaise;
        batch.mrpPaise = item.mrpPaise;
        batch.sellingPricePaise = item.sellingPricePaise;
        batch.ptrPaise = item.ptrPaise;
        batch.ptsPaise = item.ptsPaise;
        await batch.save({ session });
      } else {
        [batch] = await BatchModel.create(
          [{
            medicineId: item.medicineId,
            batchNo: item.batchNo,
            expiry: item.expiry,
            quantity: item.quantity + item.freeQuantity,
            purchaseRatePaise: item.purchaseRatePaise,
            mrpPaise: item.mrpPaise,
            sellingPricePaise: item.sellingPricePaise,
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
          quantityChange: item.quantity + item.freeQuantity,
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
      const lines = (purchase.items as Array<{ medicineId: unknown; batchNo: string; quantity: number; freeQuantity: number; totalPaise: number }>).filter(
        (entry) => String(entry.medicineId) === String(batch.medicineId) && entry.batchNo === batch.batchNo,
      );
      const batchKey = String(batch._id);
      const previously = alreadyReturned.get(batchKey) ?? 0;
      const purchasedQuantity = lines.reduce((sum, line) => sum + line.quantity + line.freeQuantity, 0);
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
    .filter((movement) => ["sale", "sale_return"].includes(movement.type) && movement.referenceId)
    .map((movement) => movement.referenceId);
  const [purchases, bills, expiredBatches] = await Promise.all([
    PurchaseModel.find({ _id: { $in: purchaseIds } })
      .populate("supplierId", "name")
      .select("invoiceNo date supplierId")
      .lean(),
    BillModel.find({ _id: { $in: billIds } })
      .populate("patientId", "name patientId")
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
  if (typeof req.query.from === "string" && typeof req.query.to === "string") {
    filter.date = { $gte: req.query.from, $lte: req.query.to };
  }
  if (typeof req.query.patientId === "string" && validId(req.query.patientId)) filter.patientId = req.query.patientId;
  const bills = await BillModel.find(filter)
    .populate("patientId", "patientId name phone")
    .sort({ date: -1, createdAt: -1 })
    .limit(1000)
    .lean();
  const returns = await ReturnModel.find({ type: "sale", referenceId: { $in: bills.map((bill) => bill._id) } }).select("referenceId amountPaise").lean();
  const returned = new Map<string, number>();
  for (const entry of returns) returned.set(String(entry.referenceId), (returned.get(String(entry.referenceId)) ?? 0) + entry.amountPaise);
  const items = bills.map((bill) => {
    const returnedPaise = returned.get(String(bill._id)) ?? 0;
    return { ...bill, returnedPaise, refundDuePaise: bill.status === "Cancelled" ? bill.paidPaise : Math.max(0, bill.paidPaise - Math.max(0, bill.totalPaise - returnedPaise)) };
  });
  res.json({ items: serialize(items), total: items.length });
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
  const result = await transaction(async (session) => {
    if (parsed.data.patientId) {
      const patient = await PatientModel.findById(parsed.data.patientId).session(session);
      if (!patient || patient.archived) throw Object.assign(new Error("Choose an active patient."), { statusCode: 404 });
    }
    if (parsed.data.prescriptionId) {
      if (!validId(parsed.data.prescriptionId)) throw Object.assign(new Error("Choose a valid prescription."), { statusCode: 400 });
      const prescription = await PrescriptionModel.findByIdAndUpdate(parsed.data.prescriptionId, { $inc: { billingRevision: 1 } }, { returnDocument: "after", session });
      if (!prescription || String(prescription.patientId) !== String(parsed.data.patientId)) {
        throw Object.assign(new Error("The selected prescription does not belong to this patient."), { statusCode: 400 });
      }
      const existingBill = await BillModel.exists({ prescriptionId: prescription._id, status: { $nin: ["Cancelled", "Returned"] } }).session(session);
      if (existingBill) throw Object.assign(new Error("An active invoice already exists for this prescription."), { statusCode: 409 });
    }
    const settings = await ClinicSettingsModel.findOne({ key: "primary" }).session(session).lean();
    if (!settings) throw new Error("Clinic settings are not available.");
    const today = clinicDate();
    const lines: Array<{
      type: "medicine" | "service";
      medicineId?: mongoose.Types.ObjectId;
      serviceId?: string;
      batchId?: mongoose.Types.ObjectId;
      name: string;
      quantity: number;
      unitPricePaise: number;
      discountPaise: number;
      gstPercent: number;
      gstPaise: number;
      totalPaise: number;
    }> = [];
    let subtotalPaise = 0;
    let lineDiscountPaise = 0;
    let gstPaise = 0;
    for (const requested of parsed.data.lines) {
      if (requested.type === "medicine") {
        if (!requested.medicineId || !validId(requested.medicineId)) {
          throw Object.assign(new Error("Choose a valid medicine."), { statusCode: 400 });
        }
        const medicine = await MedicineModel.findById(requested.medicineId).session(session);
        if (!medicine || !medicine.active) throw Object.assign(new Error("This medicine is not active."), { statusCode: 404 });
        const batches = await BatchModel.find({
          medicineId: medicine._id,
          expiry: { $gte: today },
          quantity: { $gte: requested.quantity },
          ...(requested.batchId && validId(requested.batchId) ? { _id: requested.batchId } : {}),
        }).sort({ expiry: 1, createdAt: 1 }).session(session);
        let selected = batches[0];
        if (!selected) {
          const anyAvailable = await BatchModel.findOne({
            medicineId: medicine._id,
            expiry: { $gte: today },
            quantity: { $gt: 0 },
            ...(requested.batchId && validId(requested.batchId) ? { _id: requested.batchId } : {}),
          }).session(session);
          if (anyAvailable) throw Object.assign(new Error("The selected batch does not have enough stock."), { statusCode: 409 });
          throw Object.assign(new Error("No unexpired batch has enough stock for this medicine."), { statusCode: 409 });
        }
        const decremented = await BatchModel.findOneAndUpdate(
          { _id: selected._id, expiry: { $gte: today }, quantity: { $gte: requested.quantity } },
          { $inc: { quantity: -requested.quantity } },
          { returnDocument: "after", session },
        );
        if (!decremented) throw Object.assign(new Error("Stock changed while the bill was being saved. Retry the bill."), { statusCode: 409 });
        const gross = selected.sellingPricePaise * requested.quantity;
        const lineDiscount = Math.min(gross, requested.discountPaise);
        const tax = calculateTaxable(gross, lineDiscount, medicine.gstPercent);
        subtotalPaise += gross;
        lineDiscountPaise += lineDiscount;
        gstPaise += tax.gstPaise;
        lines.push({
          type: "medicine",
          medicineId: medicine._id,
          batchId: selected._id,
          name: medicine.name,
          quantity: requested.quantity,
          unitPricePaise: selected.sellingPricePaise,
          discountPaise: lineDiscount,
          gstPercent: medicine.gstPercent,
          gstPaise: tax.gstPaise,
          totalPaise: tax.totalPaise,
        });
      } else {
        const service = (settings.services as Array<{ id: string; name: string; feePaise: number; gstPercent: number; active: boolean }>).find(
          (entry) => entry.id === requested.serviceId && entry.active,
        );
        if (!service) throw Object.assign(new Error("Choose an active clinic service."), { statusCode: 400 });
        const gross = service.feePaise * requested.quantity;
        const lineDiscount = Math.min(gross, requested.discountPaise);
        const tax = calculateTaxable(gross, lineDiscount, service.gstPercent);
        subtotalPaise += gross;
        lineDiscountPaise += lineDiscount;
        gstPaise += tax.gstPaise;
        lines.push({
          type: "service",
          serviceId: service.id,
          name: service.name,
          quantity: requested.quantity,
          unitPricePaise: service.feePaise,
          discountPaise: lineDiscount,
          gstPercent: service.gstPercent,
          gstPaise: tax.gstPaise,
          totalPaise: tax.totalPaise,
        });
      }
    }
    const remainingDiscount = Math.min(
      parsed.data.discountPaise,
      Math.max(0, subtotalPaise - lineDiscountPaise),
    );
    const taxableBasePaise = lines.map((line) =>
      Math.max(0, Number(line.unitPricePaise) * Number(line.quantity) - Number(line.discountPaise)),
    );
    const taxableTotalPaise = taxableBasePaise.reduce((sum, value) => sum + value, 0);
    const allocations = taxableBasePaise.map((base) =>
      taxableTotalPaise > 0 ? Math.floor((remainingDiscount * base) / taxableTotalPaise) : 0,
    );
    let discountLeft = remainingDiscount - allocations.reduce((sum, value) => sum + value, 0);
    for (let index = 0; index < allocations.length && discountLeft > 0; index += 1) {
      const room = taxableBasePaise[index] - allocations[index];
      const extra = Math.min(room, discountLeft);
      allocations[index] += extra;
      discountLeft -= extra;
    }
    let adjustedGstPaise = 0;
    const adjustedLines = lines.map((line, index) => {
      const additionalDiscount = allocations[index] ?? 0;
      const taxablePaise = Math.max(0, (taxableBasePaise[index] ?? 0) - additionalDiscount);
      const lineGstPaise = Math.round(taxablePaise * Number(line.gstPercent) / 100);
      adjustedGstPaise += lineGstPaise;
      return {
        ...line,
        discountPaise: Number(line.discountPaise) + additionalDiscount,
        gstPaise: lineGstPaise,
        totalPaise: taxablePaise + lineGstPaise,
      };
    });
    const totalPaise = adjustedLines.reduce((sum, line) => sum + Number(line.totalPaise), 0);
    const paidPaise = paymentTotal(parsed.data.payments);
    if (paidPaise > totalPaise) throw Object.assign(new Error("Payments cannot exceed the bill total."), { statusCode: 400 });
    const year = financialYear(today);
    const invoiceSequence = await nextSequence(`invoice:${year}`, session);
    const invoiceNo = `SV/${year}/${String(invoiceSequence).padStart(4, "0")}`;
    const [bill] = await BillModel.create(
      [{
        invoiceNo,
        financialYear: year,
        patientId: parsed.data.patientId ?? null,
        walkInName: parsed.data.patientId ? "" : parsed.data.walkInName,
        prescriptionId: parsed.data.prescriptionId ?? null,
        date: today,
        lines: adjustedLines,
        discountPaise: lineDiscountPaise + remainingDiscount,
        gstPaise: adjustedGstPaise,
        totalPaise,
        payments: parsed.data.payments,
        paidPaise,
        duePaise: totalPaise - paidPaise,
        status: balanceStatus(totalPaise, paidPaise),
      }],
      { session },
    );
    for (const line of adjustedLines) {
      if (line.type !== "medicine" || !line.medicineId || !line.batchId) continue;
      await StockMovementModel.create(
        [{
          medicineId: line.medicineId,
          batchId: line.batchId,
          type: "sale",
          quantityChange: -Number(line.quantity),
          referenceId: bill._id,
        }],
        { session },
      );
    }
    return serialize(bill.toObject());
  });
  res.status(201).json(result);
});

router.get("/bills/:id", async (req, res): Promise<void> => {
  if (!validId(req.params.id)) {
    res.status(404).json({ error: "Bill not found." });
    return;
  }
  const bill = await BillModel.findById(req.params.id)
    .populate("patientId", "patientId name phone")
    .lean();
  if (!bill) {
    res.status(404).json({ error: "Bill not found." });
    return;
  }
  res.json(serialize(bill));
});

router.post("/bills/:id/payments", async (req, res): Promise<void> => {
  const parsed = paymentInput.safeParse(req.body);
  if (!validId(req.params.id) || !parsed.success) {
    invalid(res, parsed.success ? "Bill not found." : parsed.error.issues[0]?.message ?? "Enter a valid payment.");
    return;
  }
  const result = await transaction(async (session) => {
    const bill = await BillModel.findById(req.params.id).session(session);
    if (!bill || bill.status === "Cancelled") throw Object.assign(new Error("Bill not found or cancelled."), { statusCode: 404 });
    const additional = paymentTotal(parsed.data.payments);
    if (additional > bill.duePaise) throw Object.assign(new Error("Payment exceeds the outstanding balance."), { statusCode: 400 });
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

router.post("/bills/:id/return", async (req, res): Promise<void> => {
  const parsed = returnInput.safeParse(req.body);
  if (!validId(req.params.id) || !parsed.success) {
    invalid(res, parsed.success ? "Bill not found." : parsed.error.issues[0]?.message ?? "Enter a valid return.");
    return;
  }
  const result = await transaction(async (session) => {
    const bill = await BillModel.findById(req.params.id).session(session);
    if (!bill || bill.status === "Cancelled") throw Object.assign(new Error("Bill not found or cancelled."), { statusCode: 404 });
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

router.post("/bills/:id/cancel", async (req, res): Promise<void> => {
  const parsed = reasonInput.safeParse(req.body);
  if (!validId(req.params.id) || !parsed.success) {
    invalid(res, parsed.success ? "Bill not found." : parsed.error.issues[0]?.message ?? "Enter a cancellation reason.");
    return;
  }
  const result = await transaction(async (session) => {
    const bill = await BillModel.findById(req.params.id).session(session);
    if (!bill) throw Object.assign(new Error("Bill not found."), { statusCode: 404 });
    if (bill.status === "Cancelled") throw Object.assign(new Error("This bill is already cancelled."), { statusCode: 409 });
    const priorReturns = await ReturnModel.find({ type: "sale", referenceId: bill._id }).session(session);
    const returnedByBatch = new Map<string, number>();
    for (const record of priorReturns) {
      for (const item of record.items) {
        const key = String(item.batchId);
        returnedByBatch.set(key, (returnedByBatch.get(key) ?? 0) + item.quantity);
      }
    }
    for (const line of bill.lines) {
      if (line.type !== "medicine" || !line.batchId || !line.medicineId) continue;
      const key = String(line.batchId);
      const returnedQuantity = Math.min(line.quantity, returnedByBatch.get(key) ?? 0);
      const remainingQuantity = line.quantity - returnedQuantity;
      returnedByBatch.set(key, (returnedByBatch.get(key) ?? 0) - returnedQuantity);
      if (remainingQuantity <= 0) continue;
      const batch = await BatchModel.findByIdAndUpdate(
        line.batchId,
        { $inc: { quantity: remainingQuantity } },
        { returnDocument: "after", session },
      );
      if (!batch) throw Object.assign(new Error("A billed stock batch could not be restored."), { statusCode: 409 });
      await StockMovementModel.create(
        [{
          medicineId: line.medicineId,
          batchId: line.batchId,
          type: "sale_return",
          quantityChange: remainingQuantity,
          referenceId: bill._id,
          reason: `Bill cancelled: ${parsed.data.reason}`,
        }],
        { session },
      );
    }
    bill.status = "Cancelled";
    bill.cancelledAt = new Date();
    bill.cancelReason = parsed.data.reason;
    await bill.save({ session });
    return serialize(bill.toObject());
  });
  res.json(result);
});

export default router;
