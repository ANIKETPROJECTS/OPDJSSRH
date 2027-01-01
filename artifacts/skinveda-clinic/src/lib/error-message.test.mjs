import { test } from "node:test";
import assert from "node:assert/strict";
import { errorMessage } from "./error-message.mjs";

test("displays form validation strings instead of replacing them with a generic error", () => {
  assert.equal(errorMessage("Choose a patient title before saving the appointment.", "Appointment could not be saved."), "Choose a patient title before saving the appointment.");
  assert.equal(errorMessage(new Error("HTTP 409: This slot is occupied."), "fallback"), "This slot is occupied.");
  assert.equal(errorMessage("", "fallback"), "fallback");
});
