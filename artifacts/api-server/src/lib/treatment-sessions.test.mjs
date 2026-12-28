import test from "node:test";
import assert from "node:assert/strict";
import { treatmentSessionDates } from "./treatment-sessions.mjs";

test("daily treatment creates one session per day in the course", () => {
  assert.deepEqual(
    treatmentSessionDates({ firstDate: "2026-12-29", durationDays: 7, frequency: "daily" }),
    ["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04"],
  );
});

test("alternate-day treatment creates dates two days apart within the course", () => {
  assert.deepEqual(
    treatmentSessionDates({ firstDate: "2026-12-29", durationDays: 7, frequency: "alternateDays" }),
    ["2026-12-29", "2026-12-31", "2027-01-02", "2027-01-04"],
  );
});

test("treatment schedule rejects invalid dates and durations", () => {
  assert.throws(() => treatmentSessionDates({ firstDate: "2026-02-30", durationDays: 7, frequency: "daily" }));
  assert.throws(() => treatmentSessionDates({ firstDate: "2026-12-29", durationDays: 0, frequency: "daily" }));
});
