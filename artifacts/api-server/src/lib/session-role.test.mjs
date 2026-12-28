import assert from "node:assert/strict";
import test from "node:test";
import { tokenRoleMatchesSelectedRole } from "./session-role.mjs";

test("accepts a token only for its selected role cookie", () => {
  assert.equal(tokenRoleMatchesSelectedRole("admin", "admin"), true);
  assert.equal(tokenRoleMatchesSelectedRole("receptionist", "receptionist"), true);
  assert.equal(tokenRoleMatchesSelectedRole("staff", "staff"), true);
  assert.equal(tokenRoleMatchesSelectedRole("admin", "receptionist"), false);
  assert.equal(tokenRoleMatchesSelectedRole("receptionist", "admin"), false);
  assert.equal(tokenRoleMatchesSelectedRole("staff", "admin"), false);
});

test("legacy role-less tokens remain administrator-only", () => {
  assert.equal(tokenRoleMatchesSelectedRole("admin", undefined), true);
  assert.equal(tokenRoleMatchesSelectedRole("receptionist", undefined), false);
  assert.equal(tokenRoleMatchesSelectedRole("staff", undefined), false);
  assert.equal(tokenRoleMatchesSelectedRole("admin", "unknown"), false);
});
