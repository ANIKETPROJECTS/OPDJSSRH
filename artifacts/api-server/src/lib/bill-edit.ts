import mongoose, { type ClientSession } from "mongoose";
import type { BillEditInput } from "@workspace/api-zod";
import { BillModel, ReturnModel } from "../modules/billing/models";
import { BatchModel, MedicineModel, StockMovementModel } from "../modules/pharmacy/models";
import { ClinicSettingsModel } from "../modules/settings/models";
import { clinicDate, serialize } from "./clinic-utils";

type DraftLine = BillEditInput["lines"][number];
type BillLineSnapshot = {
  type: "medicine" | "service";
  medicineId?: unknown;
  serviceId?: string;
  batchId?: unknown;
  name: string;
  quantity: number;
  unitPricePaise: number;
  discountPaise: number;
  gstPercent: number;
  gstPaise: number;
  totalPaise: number;
  priceIncludesGst?: boolean;
};

function editError(message: string, statusCode = 400): Error & { statusCode: number } {
  return Object.assign(new Error(message), { statusCode });
}

function invoiceStatus(totalPaise: number, paidPaise: number): "Paid" | "Partial" | "Due" {
  if (paidPaise >= totalPaise) return "Paid";
  return paidPaise > 0 ? "Partial" : "Due";
}

export async function editBillInSession(
  id: string,
  data: BillEditInput,
  editedBy: string,
  session: ClientSession,
) {
  if (!data.reason.trim()) throw editError("Enter an edit reason.");
  const bill = await BillModel.findById(id).session(session);
  if (!bill || ["Cancelled", "Returned", "Adjusted"].includes(bill.status)) {
    throw editError("This invoice cannot be edited.", 404);
  }
  if (await ReturnModel.exists({ type: "sale", referenceId: bill._id }).session(session)) {
    throw editError("This bill has a sales return. Record any further changes as another audited transaction.", 409);
  }
  if (bill.prescriptionPurchaseAdjustments.length > 0) {
    throw editError("This prescription medicine invoice has a purchase adjustment and cannot be edited.", 409);
  }

  const settings = await ClinicSettingsModel.findOne({ key: "primary" }).session(session).lean();
  if (!settings) throw new Error("Clinic settings are not available.");
  const services = settings.services as Array<{ id: string; name: string; feePaise: number; gstPercent?: number; category?: string; active?: boolean }>;
  const today = clinicDate();
  const oldLines: BillLineSnapshot[] = bill.lines.map((line: { toObject: () => BillLineSnapshot }) => line.toObject());
  const oldMedicineQuantityByBatch = new Map<string, number>();
  for (const line of oldLines) {
    if (line.type !== "medicine" || !line.batchId) continue;
    const batchId = String(line.batchId);
    oldMedicineQuantityByBatch.set(batchId, (oldMedicineQuantityByBatch.get(batchId) ?? 0) + line.quantity);
  }

  const newLines: Array<{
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
    priceIncludesGst?: boolean;
  }> = [];
  const categories = new Set<string>();

  for (const requested of data.lines) {
    if (!Number.isSafeInteger(requested.quantity) || requested.quantity < 1 || requested.quantity > 10000) {
      throw editError("Enter a whole quantity of at least one for each line.");
    }
    const unitPricePaise = requested.unitPricePaise;
    if (!Number.isSafeInteger(unitPricePaise) || (unitPricePaise ?? -1) < 0) {
      throw editError("Enter a valid unit price for each line.");
    }
    const lineDiscountPaise = requested.discountPaise ?? 0;
    if (!Number.isSafeInteger(lineDiscountPaise) || lineDiscountPaise < 0) {
      throw editError("Enter a valid line discount.");
    }

    if (requested.type === "medicine") {
      if (!requested.medicineId || !requested.batchId || !mongoose.isValidObjectId(requested.medicineId) || !mongoose.isValidObjectId(requested.batchId)) {
        throw editError("Choose a medicine and batch for each medicine line.");
      }
      const [medicine, batch] = await Promise.all([
        MedicineModel.findById(requested.medicineId).session(session),
        BatchModel.findById(requested.batchId).session(session),
      ]);
      if (!medicine || !batch || String(batch.medicineId) !== String(medicine._id)) {
        throw editError("The selected medicine batch is no longer available.", 409);
      }
      const wasAlreadyBilled = oldLines.some((line) =>
        line.type === "medicine" && String(line.medicineId) === String(medicine._id) && String(line.batchId) === String(batch._id),
      );
      if (!medicine.active && !wasAlreadyBilled) throw editError("Choose an active medicine.");
      const unitPrice = unitPricePaise ?? 0;
      if (unitPrice > batch.mrpPaise) throw editError(`The price for ${medicine.name} cannot exceed the selected batch MRP.`);
      const gross = unitPrice * requested.quantity;
      const discount = Math.min(gross, lineDiscountPaise);
      const afterDiscount = Math.max(0, gross - discount);
      const taxable = medicine.gstPercent > 0 ? Math.round(afterDiscount * 100 / (100 + medicine.gstPercent)) : afterDiscount;
      categories.add("medicine");
      newLines.push({
        type: "medicine",
        medicineId: medicine._id,
        batchId: batch._id,
        name: medicine.name,
        quantity: requested.quantity,
        unitPricePaise: unitPrice,
        discountPaise: discount,
        gstPercent: medicine.gstPercent,
        gstPaise: afterDiscount - taxable,
        totalPaise: afterDiscount,
        priceIncludesGst: true,
      });
      continue;
    }

    if (!requested.serviceId) throw editError("Choose a clinic service for each service line.");
    const service = services.find((entry) => entry.id === requested.serviceId);
    const isExistingService = oldLines.some((line) => line.type === "service" && line.serviceId === requested.serviceId);
    if (!service || (!service.active && !isExistingService)) {
      throw editError("Choose an active clinic service.");
    }
    const unitPrice = unitPricePaise ?? service.feePaise;
    const gross = unitPrice * requested.quantity;
    const discount = Math.min(gross, lineDiscountPaise);
    const serviceCategory = service.category === "consultation" ? "consultation" : "procedure";
    categories.add(serviceCategory);
    newLines.push({
      type: "service",
      serviceId: service.id,
      name: service.name,
      quantity: requested.quantity,
      unitPricePaise: unitPrice,
      discountPaise: discount,
      gstPercent: 0,
      gstPaise: 0,
      totalPaise: gross - discount,
    });
  }

  const originalCategory = bill.invoiceCategory === "other" ? "procedure" : bill.invoiceCategory;
  if (originalCategory !== "mixed" && (categories.size !== 1 || !categories.has(originalCategory))) {
    throw editError("Keep this invoice within its existing billing category.");
  }
  if (bill.pharmacyResale && newLines.some((line) => line.type !== "medicine")) {
    throw editError("A pharmacy resale bill can contain medicines only.");
  }

  const discountBasesPaise = newLines.map((line) =>
    Math.max(0, line.unitPricePaise * line.quantity - line.discountPaise),
  );
  const discountableTotalPaise = discountBasesPaise.reduce((sum, value) => sum + value, 0);
  const invoiceDiscountPaise = data.discountPaise ?? 0;
  if (!Number.isSafeInteger(invoiceDiscountPaise) || invoiceDiscountPaise > discountableTotalPaise) {
    throw editError("The invoice discount cannot exceed the bill subtotal.");
  }
  const allocations = discountBasesPaise.map((base) =>
    discountableTotalPaise > 0 ? Math.floor(invoiceDiscountPaise * base / discountableTotalPaise) : 0,
  );
  let discountLeft = invoiceDiscountPaise - allocations.reduce((sum, value) => sum + value, 0);
  for (let index = 0; index < allocations.length && discountLeft > 0; index += 1) {
    const room = discountBasesPaise[index] - allocations[index];
    const extra = Math.min(room, discountLeft);
    allocations[index] += extra;
    discountLeft -= extra;
  }
  let gstPaise = 0;
  const adjustedLines = newLines.map((line, index) => {
    const additionalDiscount = allocations[index] ?? 0;
    if (line.priceIncludesGst) {
      const totalAfterDiscount = Math.max(0, line.totalPaise - additionalDiscount);
      const taxablePaise = line.gstPercent > 0
        ? Math.round(totalAfterDiscount * 100 / (100 + line.gstPercent))
        : totalAfterDiscount;
      const lineGstPaise = totalAfterDiscount - taxablePaise;
      gstPaise += lineGstPaise;
      return { ...line, discountPaise: line.discountPaise + additionalDiscount, gstPaise: lineGstPaise, totalPaise: totalAfterDiscount };
    }
    const taxablePaise = Math.max(0, line.totalPaise - additionalDiscount);
    const lineGstPaise = Math.round(taxablePaise * line.gstPercent / 100);
    gstPaise += lineGstPaise;
    return {
      ...line,
      discountPaise: line.discountPaise + additionalDiscount,
      gstPaise: lineGstPaise,
      totalPaise: taxablePaise + lineGstPaise,
    };
  });
  const totalPaise = adjustedLines.reduce((sum, line) => sum + line.totalPaise, 0);
  if (totalPaise <= 0) throw editError("An invoice total must be greater than zero.");
  const paidPaise = data.payments.reduce((sum, payment) => sum + payment.amountPaise, 0);
  if (paidPaise > totalPaise) throw editError("Payments cannot exceed the edited bill total.");

  const newMedicineQuantityByBatch = new Map<string, number>();
  for (const line of adjustedLines) {
    if (line.type !== "medicine" || !line.batchId) continue;
    const batchId = String(line.batchId);
    newMedicineQuantityByBatch.set(batchId, (newMedicineQuantityByBatch.get(batchId) ?? 0) + line.quantity);
  }
  if (bill.medicinesProvided) {
    const batchIds = new Set([...oldMedicineQuantityByBatch.keys(), ...newMedicineQuantityByBatch.keys()]);
    if ([...batchIds].some((batchId) => (oldMedicineQuantityByBatch.get(batchId) ?? 0) !== (newMedicineQuantityByBatch.get(batchId) ?? 0))) {
      throw editError("This invoice's medicines were already provided. Medicine quantities and batches cannot be changed.", 409);
    }
  }

  const previousValues = {
    lines: oldLines,
    discountPaise: bill.discountPaise,
    gstPaise: bill.gstPaise,
    totalPaise: bill.totalPaise,
    payments: bill.payments.map((payment: { toObject: () => unknown }) => payment.toObject()),
    paidPaise: bill.paidPaise,
    duePaise: bill.duePaise,
    status: bill.status,
    stockDeducted: bill.stockDeducted,
  };
  bill.editHistory.push({
    reason: data.reason.trim(),
    editedAt: new Date(),
    editedBy,
    previousValues,
  });

  if (bill.stockDeducted !== false) {
    const batchIds = new Set([...oldMedicineQuantityByBatch.keys(), ...newMedicineQuantityByBatch.keys()]);
    for (const batchId of batchIds) {
      const quantityChange = (oldMedicineQuantityByBatch.get(batchId) ?? 0) - (newMedicineQuantityByBatch.get(batchId) ?? 0);
      if (quantityChange === 0) continue;
      const batch = await BatchModel.findById(batchId).session(session);
      if (!batch) throw editError("A billed medicine batch no longer exists. No changes were saved.", 409);
      if (quantityChange < 0) {
        const added = await BatchModel.findOneAndUpdate(
          { _id: batch._id, medicineId: batch.medicineId, quantity: { $gte: -quantityChange } },
          { $inc: { quantity: quantityChange } },
          { returnDocument: "after", session },
        );
        if (!added) throw editError("Stock changed while saving this bill. No changes were saved.", 409);
      } else {
        const removed = await BatchModel.findOneAndUpdate(
          { _id: batch._id, medicineId: batch.medicineId, expiry: { $gte: today }, quantity: { $gte: quantityChange } },
          { $inc: { quantity: -quantityChange } },
          { returnDocument: "after", session },
        );
        if (!removed) throw editError(`There is not enough current stock in batch ${batch.batchNo}. No changes were saved.`, 409);
      }
      await StockMovementModel.create([{
        medicineId: batch.medicineId,
        batchId: batch._id,
        type: "adjustment",
        quantityChange,
        referenceId: bill._id,
        reason: `Invoice edit ${bill.invoiceNo}: ${data.reason.trim()}`,
      }], { session });
    }
  }

  bill.set("lines", adjustedLines);
  bill.discountPaise = adjustedLines.reduce((sum, line) => sum + line.discountPaise, 0);
  bill.gstPaise = gstPaise;
  bill.totalPaise = totalPaise;
  bill.payments = data.payments;
  bill.paidPaise = paidPaise;
  bill.duePaise = Math.max(0, totalPaise - paidPaise);
  bill.status = invoiceStatus(totalPaise, paidPaise);
  if (bill.stockDeducted === false && bill.duePaise === 0) {
    for (const line of adjustedLines) {
      if (line.type !== "medicine" || !line.batchId || !line.medicineId) continue;
      const batch = await BatchModel.findOneAndUpdate(
        { _id: line.batchId, medicineId: line.medicineId, expiry: { $gte: today }, quantity: { $gte: line.quantity } },
        { $inc: { quantity: -line.quantity } },
        { returnDocument: "after", session },
      );
      if (!batch) throw editError(`Stock is no longer available for ${line.name}. No changes were saved.`, 409);
      await StockMovementModel.create([{
        medicineId: line.medicineId,
        batchId: line.batchId,
        type: "sale",
        quantityChange: -line.quantity,
        referenceId: bill._id,
        reason: `Invoice edit ${bill.invoiceNo}: payment completed.`,
      }], { session });
    }
    bill.stockDeducted = true;
  }
  await bill.save({ session });
  return serialize(bill.toObject());
}
