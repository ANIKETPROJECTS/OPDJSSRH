import assert from "node:assert/strict";
import test from "node:test";
import {
  isPrescriptionMedicineLookup,
  isPrescriptionPatientListRequest,
  isDoctorRestrictedAppointmentMutation,
  isDoctorPatientRecordRead,
  isDoctorRestrictedPatientMutation,
  isSharedSettingsRead,
  moduleForApiRequest,
} from "./module-access.mjs";

test("maps route groups to the module permissions that own them", () => {
  assert.equal(moduleForApiRequest("GET", "/dashboard"), "dashboard");
  assert.equal(moduleForApiRequest("PUT", "/settings/services"), "settings");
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
  assert.equal(moduleForApiRequest("GET", "/pharmacy/resale-patients"), "pharmacyResale");
  assert.equal(moduleForApiRequest("GET", "/pharmacy/resale-stock"), "pharmacyResale");
  assert.equal(moduleForApiRequest("POST", "/pharmacy/resale-bills"), "pharmacyResale");
  assert.equal(moduleForApiRequest("POST", "/pharmacy/resale-bills/abc/return"), "pharmacyResale");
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

test("doctors cannot mutate existing appointment schedules or status", () => {
  assert.equal(isDoctorRestrictedAppointmentMutation("PUT", "/appointments/abc", "doctor"), true);
  assert.equal(isDoctorRestrictedAppointmentMutation("PATCH", "/appointments/abc/status", "doctor"), true);
  assert.equal(isDoctorRestrictedAppointmentMutation("DELETE", "/appointments/abc", "doctor"), true);
  assert.equal(isDoctorRestrictedAppointmentMutation("GET", "/appointments/abc", "doctor"), false);
  assert.equal(isDoctorRestrictedAppointmentMutation("POST", "/appointments", "doctor"), true);
  assert.equal(isDoctorRestrictedAppointmentMutation("DELETE", "/appointments/abc", "receptionist"), false);
});

test("doctors may read an appointment-linked patient record but cannot edit patients", () => {
  assert.equal(isDoctorPatientRecordRead("GET", "/patients/abc", "doctor"), true);
  assert.equal(isDoctorPatientRecordRead("GET", "/patients/abc/history", "doctor"), true);
  assert.equal(isDoctorPatientRecordRead("GET", "/patients", "doctor"), false);
  assert.equal(isDoctorPatientRecordRead("GET", "/patients/abc/edit", "doctor"), false);
  assert.equal(isDoctorRestrictedPatientMutation("POST", "/patients", "doctor"), true);
  assert.equal(isDoctorRestrictedPatientMutation("PUT", "/patients/abc", "doctor"), true);
  assert.equal(isDoctorRestrictedPatientMutation("DELETE", "/patients/abc", "doctor"), true);
  assert.equal(isDoctorRestrictedPatientMutation("PATCH", "/patients/abc/archive", "doctor"), true);
  assert.equal(isDoctorRestrictedPatientMutation("PUT", "/patients/abc", "receptionist"), false);
});

test("leaves public and authentication endpoints outside module gates", () => {
  assert.equal(moduleForApiRequest("GET", "/healthz"), null);
  assert.equal(moduleForApiRequest("POST", "/auth/login"), null);
});
