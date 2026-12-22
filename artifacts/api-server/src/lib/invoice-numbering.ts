import mongoose from "mongoose";
import { BillModel } from "../modules/billing/models";
import { CounterModel } from "../modules/system/models";
import { ClinicSettingsModel } from "../modules/settings/models";
import { formatInvoiceNumber, invoiceCategoryCode, type NumberedInvoiceCategory } from "./clinic-utils";

type BillRecord = {
  _id: unknown;
  invoiceNo: string;
  previousInvoiceNo?: string;
  invoiceCategory?: string;
  date: string;
  status: string;
  createdAt?: Date;
  replacedByInvoiceNos?: string[];
  lines?: Array<{ type?: string; serviceId?: string }>;
};

const MIGRATION_KEY = "invoice-category-prefix-format-v1";

function categoryForBill(bill: BillRecord, serviceCategories: Map<string, string>): NumberedInvoiceCategory {
  const category = bill.invoiceCategory;
  if (category === "consultation" || category === "procedure" || category === "medicine") return category;
  if (category === "other") return "procedure";

  const lineCategories = new Set((bill.lines ?? []).map((line) => {
    if (line.type === "medicine") return "medicine";
    return serviceCategories.get(line.serviceId ?? "") === "consultation" ? "consultation" : "procedure";
  }));
  return lineCategories.size === 1 ? [...lineCategories][0] as NumberedInvoiceCategory : "mixed";
}

export async function migrateExistingInvoiceNumbers(): Promise<{ status: "not-supported-environment" | "already-applied" | "applied"; count: number }> {
  if (process.env.NODE_ENV !== "development" && process.env.NODE_ENV !== "production") {
    return { status: "not-supported-environment", count: 0 };
  }

  const session = await mongoose.startSession();
  let result: { status: "already-applied" | "applied"; count: number } = { status: "already-applied", count: 0 };
  try {
    await session.withTransaction(async () => {
      if (await CounterModel.exists({ key: MIGRATION_KEY }).session(session)) {
        result = { status: "already-applied", count: 0 };
        return;
      }

      const settings = await ClinicSettingsModel.findOne({ key: "primary" }).session(session).lean();
      const configuredServices = Array.isArray(settings?.services) ? settings.services as Array<{ id: string; category?: string }> : [];
      const serviceCategories = new Map(configuredServices.map((service) => [service.id, service.category ?? "procedure"]));
      const bills = await BillModel.find({}).sort({ date: 1, createdAt: 1, _id: 1 }).session(session);
      const cancelled = bills.filter((bill) => bill.status === "Cancelled") as unknown as BillRecord[];
      const active = bills.filter((bill) => bill.status !== "Cancelled") as unknown as BillRecord[];
      const occupied = new Set(cancelled.map((bill) => bill.invoiceNo));
      const assignments = new Map<string, { bill: BillRecord; nextInvoiceNo: string }>();
      const nextByDateAndCategory = new Map<string, number>();

      for (const bill of active) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(bill.date)) throw new Error("An invoice has an invalid issue date; numbering migration was stopped.");
        const category = categoryForBill(bill, serviceCategories);
        const code = invoiceCategoryCode(category);
        const counterKey = `${bill.date}:${code}`;
        let sequence = nextByDateAndCategory.get(counterKey) ?? 0;
        let nextInvoiceNo = "";
        do {
          sequence += 1;
          nextInvoiceNo = formatInvoiceNumber(category, bill.date, sequence);
        } while (occupied.has(nextInvoiceNo));
        nextByDateAndCategory.set(counterKey, sequence);
        occupied.add(nextInvoiceNo);
        assignments.set(String(bill._id), { bill, nextInvoiceNo });
      }

      for (const { bill } of assignments.values()) {
        await BillModel.updateOne(
          { _id: bill._id },
          { $set: { invoiceNo: `SV-TEMP-${String(bill._id)}` } },
          { session },
        );
      }

      const renumberedByOldNumber = new Map<string, string>();
      for (const { bill, nextInvoiceNo } of assignments.values()) {
        const update: Record<string, unknown> = { invoiceNo: nextInvoiceNo };
        if (bill.invoiceNo !== nextInvoiceNo && !bill.previousInvoiceNo) update.previousInvoiceNo = bill.invoiceNo;
        await BillModel.updateOne({ _id: bill._id }, { $set: update }, { session });
        renumberedByOldNumber.set(bill.invoiceNo, nextInvoiceNo);
      }

      for (const bill of cancelled) {
        const references = bill.replacedByInvoiceNos ?? [];
        if (!references.length) continue;
        const nextReferences = references.map((invoiceNo) => renumberedByOldNumber.get(invoiceNo) ?? invoiceNo);
        await BillModel.updateOne({ _id: bill._id }, { $set: { replacedByInvoiceNos: nextReferences } }, { session });
      }

      for (const [key, sequence] of nextByDateAndCategory) {
        const separator = key.lastIndexOf(":");
        const date = key.slice(0, separator);
        const code = key.slice(separator + 1);
        await CounterModel.findOneAndUpdate(
          { key: `invoice:daily:${date}:${code}` },
          { $max: { sequence }, $setOnInsert: { key: `invoice:daily:${date}:${code}` } },
          { upsert: true, session },
        );
      }
      await CounterModel.findOneAndUpdate(
        { key: MIGRATION_KEY },
        { $setOnInsert: { key: MIGRATION_KEY, sequence: 1 } },
        { upsert: true, session },
      );
      result = { status: "applied", count: assignments.size };
    });
    return result;
  } finally {
    await session.endSession();
  }
}
