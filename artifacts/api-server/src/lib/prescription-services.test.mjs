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
