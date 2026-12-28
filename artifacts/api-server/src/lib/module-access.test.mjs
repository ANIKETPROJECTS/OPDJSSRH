import assert from "node:assert/strict";
import test from "node:test";
import {
  isPrescriptionMedicineLookup,
  isPrescriptionPatientListRequest,
  isSharedSettingsRead,
  moduleForApiRequest,
} from "./module-access.mjs";

test("maps route groups to the module permissions that own them", () => {
  assert.equal(moduleForApiRequest("GET", "/dashboard"), "dashboard");
  assert.equal(moduleForApiRequest("POST", "/patients"), "patients");
  assert.equal(moduleForApiRequest("GET", "/appointments/slots"), "appointments");
  assert.equal(moduleForApiRequest("PUT", "/prescriptions/abc", "doctor"), "prescriptions");
  assert.equal(moduleForApiRequest("GET", "/prescriptions/abc", "receptionist"), "prescriptionReview");
  assert.equal(moduleForApiRequest("PUT", "/prescriptions/abc", "receptionist"), "prescriptionReview");
  assert.equal(moduleForApiRequest("POST", "/prescriptions", "receptionist"), "prescriptions");
  assert.equal(moduleForApiRequest("DELETE", "/prescriptions/abc", "receptionist"), "prescriptions");
  assert.equal(moduleForApiRequest("POST", "/prescriptions/abc/invoices"), "billing");
  assert.equal(moduleForApiRequest("POST", "/prescriptions/abc/payments"), "billing");
  assert.equal(moduleForApiRequest("GET", "/pharmacy/invoice-extraction/abc/file"), "pharmacy");
  assert.equal(moduleForApiRequest("POST", "/bills/abc/return"), "billing");
  assert.equal(moduleForApiRequest("GET", "/reports"), "reports");
});

test("keeps shared settings reads and prescription medicine lookup explicit", () => {
  assert.equal(isSharedSettingsRead("GET", "/settings"), true);
  assert.equal(isSharedSettingsRead("PUT", "/settings"), false);
  assert.equal(isPrescriptionMedicineLookup("GET", "/medicines"), true);
  assert.equal(isPrescriptionMedicineLookup("POST", "/medicines"), false);
  assert.equal(isPrescriptionPatientListRequest("GET", "/patients"), true);
  assert.equal(isPrescriptionPatientListRequest("POST", "/patients"), false);
});

test("leaves public and authentication endpoints outside module gates", () => {
  assert.equal(moduleForApiRequest("GET", "/healthz"), null);
  assert.equal(moduleForApiRequest("POST", "/auth/login"), null);
});
