import mongoose, { type ClientSession } from "mongoose";
import { BillModel, ReturnModel } from "../modules/billing/models";
import { StockMovementModel } from "../modules/pharmacy/models";
import { ClinicSettingsModel } from "../modules/settings/models";
import { formatInvoiceNumber, invoiceCategoryCode, nextSequence, serialize } from "./clinic-utils";
import type { InvoiceCategory } from "./bill-creation";

type SplitLine = {
  type: "medicine" | "service";
  medicineId?: mongoose.Types.ObjectId | null;
  batchId?: mongoose.Types.ObjectId | null;
  serviceId?: string;
  name: string;
  quantity: number;
  unitPricePaise: number;
  discountPaise: number;
  gstPercent: number;
  gstPaise: number;
  totalPaise: number;
};

function splitError(message: string, statusCode: number) {
  return Object.assign(new Error(message), { statusCode });
}

export async function splitUnpaidBillInSession(billId: string, session: ClientSession) {
  const bill = await BillModel.findById(billId).session(session);
  if (!bill) throw splitError("Invoice not found.", 404);
  if (bill.replacedByInvoiceNos?.length) {
    const existing = await BillModel.find({ invoiceNo: { $in: bill.replacedByInvoiceNos } }).session(session).lean();
    return { items: serialize(existing), total: existing.length, alreadySplit: true };
  }
  if (bill.status !== "Due" || bill.paidPaise !== 0 || bill.duePaise !== bill.totalPaise || bill.payments.length > 0) {
    throw splitError("Only fully unpaid invoices can be split automatically.", 409);
  }
  const priorReturns = await ReturnModel.countDocuments({ type: "sale", referenceId: bill._id }).session(session);
  if (priorReturns > 0) throw splitError("This invoice has return history and cannot be split automatically.", 409);

  const settings = await ClinicSettingsModel.findOne({ key: "primary" }).session(session).lean();
  if (!settings) throw splitError("Clinic settings are not available.", 500);
  const services = settings.services as Array<{ id: string; category?: string }>;
  const groups = new Map<InvoiceCategory, SplitLine[]>();
  const sourceLines = (bill.lines as unknown as Array<{ toObject: () => SplitLine }>).map((line) => line.toObject());
  for (const line of sourceLines) {
    const category: InvoiceCategory = line.type === "medicine"
      ? "medicine"
      : services.find((service) => service.id === line.serviceId)?.category === "consultation"
        ? "consultation"
        : "procedure";
    const group = groups.get(category) ?? [];
    group.push(line);
    groups.set(category, group);
  }
  const categoryOrder: InvoiceCategory[] = ["consultation", "procedure", "medicine"];
  const categories = categoryOrder.filter((category) => groups.has(category));
  if (categories.length < 2) throw splitError("This invoice does not contain multiple categories.", 400);
  const categoryTotals = categories.map((category) => {
    const lines = groups.get(category) ?? [];
    return { category, lines, totalPaise: lines.reduce((sum, line) => sum + Number(line.totalPaise), 0) };
  });
  if (categoryTotals.reduce((sum, category) => sum + category.totalPaise, 0) !== bill.totalPaise) {
    throw splitError("Category totals do not match the invoice total.", 409);
  }

  const medicineLines = groups.get("medicine") ?? [];
  const expectedMedicineQuantity = medicineLines.reduce((sum, line) => sum + Number(line.quantity), 0);
  const movements = await StockMovementModel.find({ type: "sale", referenceId: bill._id }).session(session);
  const movementQuantity = movements.reduce((sum, movement) => sum + Math.abs(Number(movement.quantityChange)), 0);
  if (movementQuantity !== expectedMedicineQuantity) {
    throw splitError("Medicine stock history does not match this invoice. No changes were made.", 409);
  }

  const created = [];
  const invoiceNos: string[] = [];
  let medicineBillId: mongoose.Types.ObjectId | null = null;
  for (const { category, lines, totalPaise } of categoryTotals) {
    const sequence = await nextSequence(`invoice:daily:${bill.date}:${invoiceCategoryCode(category)}`, session);
    const invoiceNo = formatInvoiceNumber(category, bill.date, sequence);
    const discountPaise = lines.reduce((sum, line) => sum + Number(line.discountPaise), 0);
    const gstPaise = lines.reduce((sum, line) => sum + Number(line.gstPaise), 0);
    const [newBill] = await BillModel.create([{
      invoiceNo,
      invoiceCategory: category,
      financialYear: bill.financialYear,
      patientId: bill.patientId,
      walkInName: bill.walkInName,
      prescriptionId: bill.prescriptionId,
      splitFromInvoiceNo: bill.invoiceNo,
      date: bill.date,
      lines,
      discountPaise,
      gstPaise,
      totalPaise,
      payments: [],
      paidPaise: 0,
      duePaise: totalPaise,
      status: totalPaise === 0 ? "Paid" : "Due",
      medicinesProvided: category === "medicine" && bill.medicinesProvided,
      medicinesProvidedAt: category === "medicine" ? bill.medicinesProvidedAt : null,
      medicinesProvidedBy: category === "medicine" ? bill.medicinesProvidedBy : "",
      isDemo: bill.isDemo,
      createdAt: bill.createdAt,
      updatedAt: new Date(),
    }], { session });
    created.push(newBill);
    invoiceNos.push(invoiceNo);
    if (category === "medicine") medicineBillId = newBill._id;
  }
  if (medicineBillId && movements.length > 0) {
    const updated = await StockMovementModel.updateMany(
      { _id: { $in: movements.map((movement) => movement._id) }, referenceId: bill._id },
      { $set: { referenceId: medicineBillId } },
      { session },
    );
    if (updated.modifiedCount !== movements.length) throw splitError("Could not preserve medicine stock references.", 409);
  }

  bill.status = "Cancelled";
  bill.cancelledAt = new Date();
  bill.cancelReason = `Replaced by separate category invoices: ${invoiceNos.join(", ")}`;
  bill.replacedByInvoiceNos = invoiceNos;
  await bill.save({ session });
  return { items: serialize(created.map((createdBill) => createdBill.toObject())), total: created.length, alreadySplit: false };
}

export async function migratePicturedInvoiceForDevelopment() {
  if (process.env.NODE_ENV !== "development") return { status: "not-development" as const };
  const session = await mongoose.startSession();
  try {
    let result:
      | { status: "not-found" | "total-mismatch" }
      | { status: "already-split" | "split"; invoiceNos: string[]; totalPaise: number }
      | undefined;
    await session.withTransaction(async () => {
      const bill = await BillModel.findOne({ invoiceNo: "SV/26-27/0001" }).session(session);
      if (!bill) {
        result = { status: "not-found" };
        return;
      }
      if (bill.replacedByInvoiceNos?.length) {
        result = { status: "already-split", invoiceNos: bill.replacedByInvoiceNos, totalPaise: bill.totalPaise };
        return;
      }
      if (bill.totalPaise !== 1_411_350) {
        result = { status: "total-mismatch" };
        return;
      }
      const split = await splitUnpaidBillInSession(String(bill._id), session);
      result = {
        status: split.alreadySplit ? "already-split" : "split",
        invoiceNos: split.items.map((invoice) => String(invoice.invoiceNo)),
        totalPaise: bill.totalPaise,
      };
    });
    if (!result) throw new Error("Invoice migration transaction returned no result.");
    return result;
  } finally {
    await session.endSession();
  }
}
