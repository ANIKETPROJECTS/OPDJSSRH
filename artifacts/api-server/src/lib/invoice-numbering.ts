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

export async function verifyInvoiceNumberConsistency(): Promise<{
  totalBills: number;
  activeBills: number;
  cancelledBills: number;
}> {
  const settings = await ClinicSettingsModel.findOne({ key: "primary" })
    .select("services")
    .lean();
  const configuredServices = Array.isArray(settings?.services)
    ? settings.services as Array<{ id: string; category?: string }>
    : [];
  const serviceCategories = new Map(
    configuredServices.map((service) => [service.id, service.category ?? "procedure"]),
  );
  const bills = await BillModel.find({})
    .select("invoiceNo invoiceCategory date status replacedByInvoiceNos lines")
    .lean() as unknown as BillRecord[];

  const invoiceNumbers = new Set<string>();
  const active = bills.filter((bill) => bill.status !== "Cancelled");
  const cancelled = bills.filter((bill) => bill.status === "Cancelled");
  const maximumSequenceByCounter = new Map<string, number>();

  for (const bill of bills) {
    if (!bill.invoiceNo || invoiceNumbers.has(bill.invoiceNo)) {
      throw new Error("Invoice numbers are missing or duplicated.");
    }
    invoiceNumbers.add(bill.invoiceNo);
    if (bill.status === "Cancelled") continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bill.date)) {
      throw new Error("An active invoice has an invalid issue date.");
    }

    const category = categoryForBill(bill, serviceCategories);
    const code = invoiceCategoryCode(category);
    const compactDate = bill.date.slice(2).replaceAll("-", "");
    const numberPattern = new RegExp(`^SV-${code}-${compactDate}-(\\d+)$`);
    const match = numberPattern.exec(bill.invoiceNo);
    const sequence = Number(match?.[1]);
    if (!match || !Number.isSafeInteger(sequence) || sequence < 1) {
      throw new Error("An active invoice number does not match its date and category.");
    }

    const counterKey = `invoice:daily:${bill.date}:${code}`;
    maximumSequenceByCounter.set(
      counterKey,
      Math.max(maximumSequenceByCounter.get(counterKey) ?? 0, sequence),
    );
  }

  const counterKeys = [...maximumSequenceByCounter.keys()];
  const counters = await CounterModel.find({ key: { $in: counterKeys } })
    .select("key sequence")
    .lean();
  const sequenceByKey = new Map(counters.map((counter) => [counter.key, counter.sequence]));
  for (const [key, maximumSequence] of maximumSequenceByCounter) {
    if ((sequenceByKey.get(key) ?? 0) < maximumSequence) {
      throw new Error("An invoice sequence counter is behind its issued invoices.");
    }
  }

  for (const bill of cancelled) {
    for (const replacement of bill.replacedByInvoiceNos ?? []) {
      if (!invoiceNumbers.has(replacement)) {
        throw new Error("A cancelled invoice references a missing replacement invoice.");
      }
    }
  }

  return {
    totalBills: bills.length,
    activeBills: active.length,
    cancelledBills: cancelled.length,
  };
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
