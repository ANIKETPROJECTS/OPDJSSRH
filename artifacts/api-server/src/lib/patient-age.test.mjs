import assert from "node:assert/strict";
import test from "node:test";
import { patientInput } from "./clinical-validation.ts";

const patient = { name: "Test Patient", phone: "9876543210" };

test("patient age is optional and accepts a whole number from zero to 125", () => {
  assert.equal(patientInput.parse(patient).age, undefined);
  assert.equal(patientInput.parse({ ...patient, age: null }).age, null);
  assert.equal(patientInput.parse({ ...patient, age: 0 }).age, 0);
  assert.equal(patientInput.parse({ ...patient, age: 42 }).age, 42);
  assert.equal(patientInput.parse({ ...patient, age: 125 }).age, 125);
});

test("patient age rejects negative, fractional, over-limit, and text values", () => {
  for (const age of [-1, 4.5, 126, "42"]) {
    assert.equal(patientInput.safeParse({ ...patient, age }).success, false);
  }
});
