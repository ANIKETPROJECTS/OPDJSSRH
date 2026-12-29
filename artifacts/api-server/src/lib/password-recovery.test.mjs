import test from "node:test";
import assert from "node:assert/strict";
import { recoveryCodeMatches } from "./password-recovery.mjs";

const recoveryCode = "clinic-recovery-code-with-at-least-32-characters";

test("accepts a matching sufficiently long recovery code", () => {
  assert.equal(recoveryCodeMatches(recoveryCode, recoveryCode), true);
});

test("rejects a different recovery code", () => {
  assert.equal(recoveryCodeMatches(`${recoveryCode}x`, recoveryCode), false);
});

test("rejects missing or short recovery codes", () => {
  assert.equal(recoveryCodeMatches(undefined, recoveryCode), false);
  assert.equal(recoveryCodeMatches("short", recoveryCode), false);
  assert.equal(recoveryCodeMatches(recoveryCode, "short"), false);
});
