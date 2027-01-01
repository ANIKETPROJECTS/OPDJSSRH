import assert from "node:assert/strict";
import test from "node:test";
import { patientCreateInput, patientInput } from "./clinical-validation.ts";

const patient = { name: "Test Patient", phone: "9876543210" };

test("patient age and address are accepted and preserved", () => {
  const parsed = patientInput.parse({ ...patient, age: 42, address: "12 Clinic Road" });
  assert.equal(parsed.age, 42);
  assert.equal(parsed.address, "12 Clinic Road");
});

test("patient age is an integer between zero and 120", () => {
  assert.equal(patientInput.safeParse({ ...patient, age: 0 }).success, true);
  assert.equal(patientInput.safeParse({ ...patient, age: 120 }).success, true);
  assert.equal(patientInput.safeParse({ ...patient, age: 121 }).success, false);
  assert.equal(patientInput.safeParse({ ...patient, age: 42.5 }).success, false);
});

test("new patient registration requires a supported title", () => {
  for (const title of ["Mr", "Mrs", "Miss", "Baby"]) {
    assert.equal(patientCreateInput.safeParse({ ...patient, title }).success, true);
  }
  assert.equal(patientCreateInput.safeParse(patient).success, false);
  assert.equal(patientCreateInput.safeParse({ ...patient, title: "Dr" }).success, false);
  assert.equal(patientInput.safeParse(patient).success, true);
});
