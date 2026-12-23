import assert from "node:assert/strict";
import test from "node:test";
import { getPrescriptionEditorReturnRoute, getReturnRoute, normalizeInternalAppRoute, returnButtonLabel, routeWithSource } from "./navigation.ts";

test("return routes only accept known internal clinic pages", () => {
  assert.equal(normalizeInternalAppRoute("/appointments?date=2026-12-17&view=week"), "/appointments?date=2026-12-17&view=week");
  assert.equal(normalizeInternalAppRoute("/patients/abc123/edit?from=%2Fpatients"), "/patients/abc123/edit?from=%2Fpatients");
  assert.equal(normalizeInternalAppRoute("//example.com"), null);
  assert.equal(normalizeInternalAppRoute("https://example.com"), null);
  assert.equal(normalizeInternalAppRoute("/api/appointments"), null);
  assert.equal(normalizeInternalAppRoute("/appointments?from=https%3A%2F%2Fevil.example"), "/appointments");
});

test("unsafe or missing sources use the module fallback", () => {
  assert.equal(getReturnRoute("?from=https%3A%2F%2Fexample.com", "/prescriptions"), "/prescriptions");
  assert.equal(getReturnRoute("", "/patients"), "/patients");
});

test("saving a doctor prescription never redirects back to the Digital workspace", () => {
  assert.equal(
    getPrescriptionEditorReturnRoute("?from=%2Fhandwritten-prescriptions%3FprescriptionId%3Drx-1", "/prescriptions?patientId=p-1"),
    "/prescriptions?patientId=p-1",
  );
});

test("saving a doctor prescription preserves other safe return routes", () => {
  assert.equal(
    getPrescriptionEditorReturnRoute("?from=%2Fappointments%3Fdate%3D2026-12-23", "/prescriptions"),
    "/appointments?date=2026-12-23",
  );
});

test("return button names the appointment source explicitly", () => {
  assert.equal(returnButtonLabel("/appointments?date=2026-12-17"), "Back to Appointments");
});

test("cross-page links capture the immediate source and discard unsafe sources", () => {
  const target = routeWithSource("/prescriptions?patientId=p-1", "/appointments?date=2026-12-17&view=week");
  const parsed = new URL(target, "http://localhost");
  assert.equal(parsed.pathname, "/prescriptions");
  assert.equal(parsed.searchParams.get("patientId"), "p-1");
  assert.equal(parsed.searchParams.get("from"), "/appointments?date=2026-12-17&view=week");
  assert.equal(routeWithSource("/patients", "https://example.com"), "/patients");
  const sanitized = new URL(routeWithSource("/patients?from=https%3A%2F%2Fevil.example", "/billing?tab=payments"), "http://localhost");
  assert.equal(sanitized.searchParams.get("from"), "/billing?tab=payments");
});
