import assert from "node:assert/strict";
import test from "node:test";
import { isAdministratorRole } from "./auth-role.mjs";

test("prescription write guard rejects reception sessions", () => {
  assert.equal(isAdministratorRole("receptionist"), false);
  assert.equal(isAdministratorRole("staff"), false);
  assert.equal(isAdministratorRole(undefined), false);
});

test("prescription write guard permits administrator sessions", () => {
  assert.equal(isAdministratorRole("admin"), true);
});
