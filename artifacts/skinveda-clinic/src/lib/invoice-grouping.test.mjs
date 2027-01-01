import { test } from "node:test";
import assert from "node:assert/strict";
import { groupInvoiceVisits } from "./invoice-grouping.mjs";

test("groups category invoices and linked prescription invoices by appointment", () => {
  const bills = [
    { _id: "c1", patientId: { _id: "patient" }, appointmentId: "visit1" },
    { _id: "p1", patientId: { _id: "patient" }, visitAppointmentId: "visit1" },
    { _id: "m1", patientId: { _id: "patient" }, prescriptionId: "rx1", visitAppointmentId: "visit1" },
    { _id: "c2", patientId: { _id: "patient" }, appointmentId: "visit2" },
    { _id: "p2", patientId: { _id: "patient" }, appointmentId: "visit2" },
    { _id: "resale", patientId: { _id: "patient" } },
  ];
  assert.deepEqual(groupInvoiceVisits(bills).map(([, rows]) => rows.map((bill) => bill._id)), [["c1", "p1", "m1"], ["c2", "p2"], ["resale"]]);
});

test("keeps unrelated prescriptions and patients separate", () => {
  const bills = [
    { _id: "a", patientId: "p1", prescriptionId: "rx" },
    { _id: "b", patientId: "p1", prescriptionId: "rx" },
    { _id: "c", patientId: "p2", prescriptionId: "rx" },
    { _id: "d", patientId: "p1", prescriptionId: "other" },
    { _id: "e", patientId: "p1" },
    { _id: "f", patientId: "p1" },
  ];
  assert.deepEqual(groupInvoiceVisits(bills).map(([, rows]) => rows.map((bill) => bill._id)), [["a", "b"], ["c"], ["d"], ["e"], ["f"]]);
});
