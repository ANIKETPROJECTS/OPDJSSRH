import type { ClientSession } from "mongoose";
import { CounterModel } from "../modules/system/models";
import { PrescriptionModel } from "../modules/clinical/models";
import { formatPrescriptionNumber } from "./prescription-number-format.mjs";

export function clinicDate(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((value) => value.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function addDays(date: string, count: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day + count, 12));
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}-${String(value.getUTCDate()).padStart(2, "0")}`;
}

export function financialYear(date: string): string {
  const [rawYear, rawMonth] = date.split("-");
  const year = Number(rawYear);
  const nextYear = rawMonth && Number(rawMonth) >= 4 ? year + 1 : year;
  const startYear = nextYear === year ? year - 1 : year;
  return `${String(startYear).slice(-2)}-${String(nextYear).slice(-2)}`;
}

export async function nextSequence(key: string, session?: ClientSession): Promise<number> {
  const counter = await CounterModel.findOneAndUpdate(
    { key },
    { $inc: { sequence: 1 }, $setOnInsert: { key } },
    { upsert: true, returnDocument: "after", session },
  );
  if (!counter) throw new Error("Unable to allocate a sequence number.");
  return counter.sequence;
}

export type NumberedInvoiceCategory = "consultation" | "procedure" | "medicine" | "mixed";

export function invoiceCategoryCode(category: NumberedInvoiceCategory): string {
  return category === "consultation" ? "C"
    : category === "procedure" ? "P"
      : category === "medicine" ? "M" : "X";
}

export function formatInvoiceNumber(category: NumberedInvoiceCategory, date: string, sequence: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(sequence) || sequence < 1) {
    throw new Error("A valid invoice date and sequence are required.");
  }
  const compactDate = date.slice(2).replaceAll("-", "");
  return `SV-${invoiceCategoryCode(category)}-${compactDate}-${String(sequence).padStart(2, "0")}`;
}

export async function nextInvoiceNumber(category: NumberedInvoiceCategory, date: string, session?: ClientSession): Promise<string> {
  const code = invoiceCategoryCode(category);
  const sequence = await nextSequence(`invoice:daily:${date}:${code}`, session);
  return formatInvoiceNumber(category, date, sequence);
}

export async function nextPrescriptionNumber(date = clinicDate(), timestamp = new Date()): Promise<string> {
  const timeCode = formatPrescriptionNumber(date, timestamp).slice(-6);
  const counterKey = `prescription:time:${date}:${timeCode}`;
  let sequence = await nextSequence(counterKey);
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const candidate = formatPrescriptionNumber(date, new Date(timestamp.getTime() + (sequence - 1) * 1000));
    if (!await PrescriptionModel.exists({ prescriptionNo: candidate })) return candidate;
    sequence = await nextSequence(counterKey);
  }
  throw new Error("Unable to allocate a unique prescription number.");
}

export function serialize<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function rupeesToPaise(value: number): number {
  return Math.round(value * 100);
}

export function calculateTaxable(amountPaise: number, discountPaise: number, gstPercent: number) {
  const taxablePaise = Math.max(0, amountPaise - discountPaise);
  const gstPaise = Math.round((taxablePaise * gstPercent) / 100);
  return { taxablePaise, gstPaise, totalPaise: taxablePaise + gstPaise };
}
