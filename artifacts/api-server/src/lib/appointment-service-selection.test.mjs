import { test } from "node:test";
import assert from "node:assert/strict";
import { appointmentInput } from "./clinical-validation.ts";

const baseAppointment = {
  patientId: "patient-1",
  date: "2026-12-30",
  type: "Procedure",
};

test("appointments retain the selected clinic services", () => {
  const result = appointmentInput.parse({ ...baseAppointment, serviceIds: ["peel-1", "laser-1"] });
  assert.deepEqual(result.serviceIds, ["peel-1", "laser-1"]);
});

test("older appointment requests may omit service IDs", () => {
  assert.equal(appointmentInput.parse(baseAppointment).serviceIds, undefined);
});

test("appointment service selections reject blank and duplicate IDs", () => {
  assert.equal(appointmentInput.safeParse({ ...baseAppointment, serviceIds: [""] }).success, false);
  assert.equal(appointmentInput.safeParse({ ...baseAppointment, serviceIds: ["peel-1", "peel-1"] }).success, false);
});
