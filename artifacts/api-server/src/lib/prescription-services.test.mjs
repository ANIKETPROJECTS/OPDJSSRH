import { test } from "node:test";
import assert from "node:assert/strict";
import { prescriptionInput } from "./clinical-validation.ts";

test("prescriptions retain selected consultation and procedure IDs", () => {
  const result = prescriptionInput.parse({ patientId: "patient", items: [], serviceIds: ["consultation-1", "procedure-1"] });
  assert.deepEqual(result.serviceIds, ["consultation-1", "procedure-1"]);
});

test("older clients may omit service IDs without clearing them", () => {
  assert.equal(prescriptionInput.parse({ patientId: "patient", items: [] }).serviceIds, undefined);
  assert.deepEqual(prescriptionInput.parse({ patientId: "patient", items: [], serviceIds: [] }).serviceIds, []);
});

test("invalid service selections are rejected", () => {
  assert.equal(prescriptionInput.safeParse({ patientId: "patient", items: [], serviceIds: [""] }).success, false);
});

test("prescriptions accept daily, alternate-day, and weekday treatment schedules", () => {
  const result = prescriptionInput.parse({
    patientId: "patient",
    items: [],
    serviceIds: ["procedure-1"],
    treatmentSchedule: {
      firstDate: "2026-12-30",
      durationDays: 7,
      frequency: "alternateDays",
      slot: "10:15",
    },
  });
  assert.deepEqual(result.treatmentSchedule, {
    firstDate: "2026-12-30",
    durationDays: 7,
    frequency: "alternateDays",
    slot: "10:15",
  });
  assert.deepEqual(prescriptionInput.parse({
    patientId: "patient",
    items: [],
    treatmentSchedule: {
      firstDate: "2026-12-30",
      durationDays: 14,
      frequency: "selectedWeekdays",
      weekdays: [0, 3],
      slot: "10:15",
    },
  }).treatmentSchedule, {
    firstDate: "2026-12-30",
    durationDays: 14,
    frequency: "selectedWeekdays",
    weekdays: [0, 3],
    slot: "10:15",
  });
});

test("treatment schedule input rejects invalid duration, frequency, and time", () => {
  const base = { patientId: "patient", items: [], treatmentSchedule: { firstDate: "2026-12-30", durationDays: 7, frequency: "daily", slot: "10:15" } };
  assert.equal(prescriptionInput.safeParse({ ...base, treatmentSchedule: { ...base.treatmentSchedule, durationDays: 0 } }).success, false);
  assert.equal(prescriptionInput.safeParse({ ...base, treatmentSchedule: { ...base.treatmentSchedule, frequency: "weekly" } }).success, false);
  assert.equal(prescriptionInput.safeParse({ ...base, treatmentSchedule: { ...base.treatmentSchedule, slot: "25:15" } }).success, false);
  assert.equal(prescriptionInput.safeParse({ ...base, treatmentSchedule: { ...base.treatmentSchedule, frequency: "selectedWeekdays", weekdays: [] } }).success, false);
  assert.equal(prescriptionInput.safeParse({ ...base, treatmentSchedule: { ...base.treatmentSchedule, frequency: "selectedWeekdays", weekdays: [0, 0] } }).success, false);
});
