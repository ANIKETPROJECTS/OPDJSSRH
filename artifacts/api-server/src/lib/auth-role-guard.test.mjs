import assert from "node:assert/strict";
import test from "node:test";
import { canAccessPrescriptionAuthoring, canDeleteAppointmentCascade, isAdministratorRole } from "./auth-role.mjs";

test("prescription write guard rejects reception sessions", () => {
  assert.equal(isAdministratorRole("receptionist"), false);
  assert.equal(isAdministratorRole("staff"), false);
  assert.equal(isAdministratorRole(undefined), false);
});

test("prescription write guard permits administrator sessions", () => {
  assert.equal(isAdministratorRole("admin"), true);
});

test("prescription authoring access follows the separate module grant", () => {
  assert.equal(canAccessPrescriptionAuthoring("staff", "receptionist", ["prescriptionReview"]), false);
  assert.equal(canAccessPrescriptionAuthoring("staff", "receptionist", ["prescriptions"]), true);
  assert.equal(canAccessPrescriptionAuthoring("staff", "doctor", []), true);
  assert.equal(canAccessPrescriptionAuthoring("admin", undefined, []), true);
});

test("appointment cascade deletion is limited to administrators and reception", () => {
  assert.equal(canDeleteAppointmentCascade("admin"), true);
  assert.equal(canDeleteAppointmentCascade("receptionist"), true);
  assert.equal(canDeleteAppointmentCascade("staff", "receptionist"), true);
  assert.equal(canDeleteAppointmentCascade("staff", "doctor"), false);
  assert.equal(canDeleteAppointmentCascade(undefined), false);
});
