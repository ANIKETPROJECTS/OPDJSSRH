import test from "node:test";
import assert from "node:assert/strict";
import {
  RETAINED_ADMIN_LOGIN,
  RETAINED_DOCTOR_LOGIN,
  RETAINED_RECEPTION_LOGIN,
  isLegacyReceptionLogin,
  receptionistModulesForMigration,
} from "./login-allowlist.mjs";

test("retains only the requested login identities", () => {
  assert.equal(RETAINED_ADMIN_LOGIN, "admin@gmail.com");
  assert.equal(RETAINED_RECEPTION_LOGIN, "reception@skinvedda.com");
  assert.equal(RETAINED_DOCTOR_LOGIN, "megha@skinvedda.com");
});

test("recognizes the legacy Reception login by either accepted identifier", () => {
  assert.equal(isLegacyReceptionLogin({ username: "RECEPTION@SKINVEDDA.COM" }), true);
  assert.equal(isLegacyReceptionLogin({ displayIdentifier: "reception@skinvedda.com" }), true);
  assert.equal(isLegacyReceptionLogin({ username: "another@example.com" }), false);
  assert.equal(isLegacyReceptionLogin(null), false);
});

test("converts a managed Doctor's authoring grant to Reception review access", () => {
  assert.deepEqual(
    receptionistModulesForMigration(["dashboard", "prescriptions", "billing"], "doctor"),
    ["dashboard", "billing", "prescriptionReview"],
  );
});

test("preserves existing Reception modules and removes duplicates", () => {
  assert.deepEqual(
    receptionistModulesForMigration(["dashboard", "billing", "billing"], "receptionist"),
    ["dashboard", "billing"],
  );
});
