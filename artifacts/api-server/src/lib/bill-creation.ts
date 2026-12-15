import mongoose, { type ClientSession } from "mongoose";
import { BillModel } from "../modules/billing/models";
import { BatchModel, MedicineModel, StockMovementModel } from "../modules/pharmacy/models";
import { ClinicSettingsModel } from "../modules/settings/models";
import { calculateTaxable, clinicDate, financialYear, nextSequence, serialize } from "./clinic-utils";
import { billInput } from "./clinical-validation";

export type InvoiceCategory = "consultation" | "procedure" | "medicine" | "mixed";

type BillDraft = ReturnType<typeof billInput.parse>;

function categoryForDraft(draft: BillDraft, services: Array<{ id: string; category?: string }>): InvoiceCategory {
  const categories = new Set<InvoiceCategory>();
  for (const line of draft.lines) {
    if (line.type === "medicine") {
      categories.add("medicine");
      continue;
    }
    const service = services.find((entry) => entry.id === line.serviceId);
    categories.add(service?.category === "consultation" ? "consultation" : "procedure");
  }
  return categories.size === 1 ? [...categories][0] ?? "mixed" : "mixed";
}

export async function createBillInSession(
  draft: BillDraft,
  session: ClientSession,
  invoiceCategory?: InvoiceCategory,
  medicinePriceMode: "selling" | "mrpInclusive" = "selling",
) {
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
    priceIncludesGst?: boolean;
  }> = [];
  let lineDiscountPaise = 0;
  let gstPaise = 0;
  for (const requested of draft.lines) {
    if (requested.type === "medicine") {
      if (!requested.medicineId || !mongoose.isValidObjectId(requested.medicineId)) {
        throw Object.assign(new Error("Choose a valid medicine."), { statusCode: 400 });
      }
      const medicine = await MedicineModel.findById(requested.medicineId).session(session);
      if (!medicine || !medicine.active) throw Object.assign(new Error("This medicine is not active."), { statusCode: 404 });
      const batches = await BatchModel.find({
        medicineId: medicine._id,
        expiry: { $gte: today },
        quantity: { $gte: requested.quantity },
        ...(requested.batchId && mongoose.isValidObjectId(requested.batchId) ? { _id: requested.batchId } : {}),
      }).sort({ expiry: 1, createdAt: 1 }).session(session);
      const selected = batches[0];
      if (!selected) {
        const anyAvailable = await BatchModel.findOne({
          medicineId: medicine._id,
          expiry: { $gte: today },
          quantity: { $gt: 0 },
          ...(requested.batchId && mongoose.isValidObjectId(requested.batchId) ? { _id: requested.batchId } : {}),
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
      const priceIncludesGst = medicinePriceMode === "mrpInclusive";
      const unitPricePaise = priceIncludesGst ? selected.mrpPaise : selected.sellingPricePaise;
      const gross = unitPricePaise * requested.quantity;
      const lineDiscount = Math.min(gross, requested.discountPaise);
      const tax = priceIncludesGst
        ? (() => {
            const totalAfterDiscount = Math.max(0, gross - lineDiscount);
            const taxablePaise = medicine.gstPercent > 0
              ? Math.round(totalAfterDiscount * 100 / (100 + medicine.gstPercent))
              : totalAfterDiscount;
            return { taxablePaise, gstPaise: totalAfterDiscount - taxablePaise, totalPaise: totalAfterDiscount };
          })()
        : calculateTaxable(gross, lineDiscount, medicine.gstPercent);
      lineDiscountPaise += lineDiscount;
      gstPaise += tax.gstPaise;
      lines.push({
        type: "medicine",
        medicineId: medicine._id,
        batchId: selected._id,
        name: medicine.name,
        quantity: requested.quantity,
        unitPricePaise,
        discountPaise: lineDiscount,
        gstPercent: medicine.gstPercent,
        gstPaise: tax.gstPaise,
        totalPaise: tax.totalPaise,
        ...(priceIncludesGst ? { priceIncludesGst: true } : {}),
      });
    } else {
      const service = (settings.services as Array<{ id: string; name: string; feePaise: number; gstPercent: number; active: boolean }>).find(
        (entry) => entry.id === requested.serviceId && entry.active,
      );
      if (!service) throw Object.assign(new Error("Choose an active clinic service."), { statusCode: 400 });
      const gross = service.feePaise * requested.quantity;
      const lineDiscount = Math.min(gross, requested.discountPaise);
      const tax = calculateTaxable(gross, lineDiscount, service.gstPercent);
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
  const discountBasesPaise = lines.map((line) => Math.max(0, Number(line.unitPricePaise) * Number(line.quantity) - Number(line.discountPaise)));
  const discountableTotalPaise = discountBasesPaise.reduce((sum, value) => sum + value, 0);
  const remainingDiscount = Math.min(draft.discountPaise, discountableTotalPaise);
  const taxableBasePaise = discountBasesPaise.map((gross, index) => {
    const line = lines[index];
    if (!line?.priceIncludesGst) return gross;
    return Number(line.gstPercent) > 0
      ? Math.round(gross * 100 / (100 + Number(line.gstPercent)))
      : gross;
  });
  const allocations = discountBasesPaise.map((base) => discountableTotalPaise > 0 ? Math.floor((remainingDiscount * base) / discountableTotalPaise) : 0);
  let discountLeft = remainingDiscount - allocations.reduce((sum, value) => sum + value, 0);
  for (let index = 0; index < allocations.length && discountLeft > 0; index += 1) {
    const room = discountBasesPaise[index] - allocations[index];
    const extra = Math.min(room, discountLeft);
    allocations[index] += extra;
    discountLeft -= extra;
  }
  let adjustedGstPaise = 0;
  const adjustedLines = lines.map((line, index) => {
    const additionalDiscount = allocations[index] ?? 0;
    const taxablePaise = Math.max(0, (taxableBasePaise[index] ?? 0) - additionalDiscount);
    const inclusiveGrossAfterDiscount = line.priceIncludesGst
      ? Math.max(0, Number(line.unitPricePaise) * Number(line.quantity) - Number(line.discountPaise) - additionalDiscount)
      : null;
    const finalTaxablePaise = inclusiveGrossAfterDiscount !== null && Number(line.gstPercent) > 0
      ? Math.round(inclusiveGrossAfterDiscount * 100 / (100 + Number(line.gstPercent)))
      : inclusiveGrossAfterDiscount !== null
        ? inclusiveGrossAfterDiscount
        : taxablePaise;
    const lineGstPaise = inclusiveGrossAfterDiscount !== null
      ? inclusiveGrossAfterDiscount - finalTaxablePaise
      : Math.round(finalTaxablePaise * Number(line.gstPercent) / 100);
    adjustedGstPaise += lineGstPaise;
    return {
      ...line,
      discountPaise: Number(line.discountPaise) + additionalDiscount,
      gstPaise: lineGstPaise,
      totalPaise: inclusiveGrossAfterDiscount !== null ? inclusiveGrossAfterDiscount : finalTaxablePaise + lineGstPaise,
    };
  });
  const totalPaise = adjustedLines.reduce((sum, line) => sum + Number(line.totalPaise), 0);
  const paidPaise = draft.payments.reduce((sum, payment) => sum + payment.amountPaise, 0);
  if (paidPaise > totalPaise) throw Object.assign(new Error("Payments cannot exceed the bill total."), { statusCode: 400 });
  const year = financialYear(today);
  const invoiceSequence = await nextSequence(`invoice:${year}`, session);
  const invoiceNo = `SV/${year}/${String(invoiceSequence).padStart(4, "0")}`;
  const [bill] = await BillModel.create(
    [{
      invoiceNo,
      invoiceCategory: invoiceCategory ?? categoryForDraft(draft, settings.services as Array<{ id: string; category?: string }>),
      financialYear: year,
      patientId: draft.patientId ?? null,
      walkInName: draft.patientId ? "" : draft.walkInName,
      prescriptionId: draft.prescriptionId ?? null,
      date: today,
      lines: adjustedLines,
      discountPaise: lineDiscountPaise + remainingDiscount,
      gstPaise: adjustedGstPaise,
      totalPaise,
      payments: draft.payments,
      paidPaise,
      duePaise: totalPaise - paidPaise,
      status: totalPaise - paidPaise === 0 ? "Paid" : paidPaise > 0 ? "Partial" : "Due",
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
}
