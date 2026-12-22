import assert from "node:assert/strict";
import test from "node:test";
import { isDateOnly } from "./report-date.ts";

test("report date validation accepts real calendar dates", () => {
  assert.equal(isDateOnly("2024-02-29"), true);
  assert.equal(isDateOnly("2026-12-23"), true);
});

test("report date validation rejects impossible or malformed dates", () => {
  assert.equal(isDateOnly("2026-02-29"), false);
  assert.equal(isDateOnly("2026-02-30"), false);
  assert.equal(isDateOnly("2026-13-01"), false);
  assert.equal(isDateOnly("not-a-date"), false);
});
