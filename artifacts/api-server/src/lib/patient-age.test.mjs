import assert from "node:assert/strict";
import test from "node:test";
import { patientInput } from "./clinical-validation.ts";

const patient = { name: "Test Patient", phone: "9876543210" };

test("legacy patient age is stripped from incoming patient data", () => {
  const parsed = patientInput.parse({ ...patient, age: 42 });
  assert.equal("age" in parsed, false);
});
