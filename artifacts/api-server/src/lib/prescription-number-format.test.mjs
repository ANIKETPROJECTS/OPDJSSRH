import assert from "node:assert/strict";
import test from "node:test";
import { formatPrescriptionNumber } from "./prescription-number-format.mjs";

test("formats prescription numbers with the Indian local date and time", () => {
  const timestamp = new Date("2026-12-22T19:32:03.000Z");
  assert.equal(formatPrescriptionNumber("2026-12-23", timestamp), "RX261223010203");
});

test("rejects invalid dates and timestamps", () => {
  assert.throws(() => formatPrescriptionNumber("23-12-2026", new Date()));
  assert.throws(() => formatPrescriptionNumber("2026-12-23", new Date("invalid")));
});
