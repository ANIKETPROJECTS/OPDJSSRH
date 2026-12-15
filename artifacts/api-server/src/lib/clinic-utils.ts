import type { ClientSession } from "mongoose";
import { CounterModel } from "../modules/system/models";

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

export async function nextPrescriptionNumber(date = clinicDate()): Promise<string> {
  const year = financialYear(date);
  const sequence = await nextSequence(`prescription:${year}`);
  return `RX/${year}/${String(sequence).padStart(4, "0")}`;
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
