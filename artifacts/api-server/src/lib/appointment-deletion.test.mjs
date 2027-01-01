import test from "node:test";
import assert from "node:assert/strict";
import {
  extendAppointmentDeletionGraph,
  extendInvoiceDeletionGraph,
} from "./appointment-deletion.mjs";

test("appointment graph includes a full treatment course and prescription versions", () => {
  const state = {
    appointmentIds: new Set(["appointment-1"]),
    prescriptionIds: new Set(),
    treatmentPlanIds: new Set(),
  };

  assert.equal(extendAppointmentDeletionGraph(state, {
    appointments: [
      { _id: "appointment-1", treatmentPrescriptionId: "prescription-1" },
      { _id: "appointment-2", treatmentPrescriptionId: "prescription-1", treatmentPlanId: "course-1" },
    ],
    prescriptions: [
      { _id: "prescription-1", appointmentId: "appointment-1", treatmentSchedule: { planId: "course-1" } },
      { _id: "prescription-2", previousId: "prescription-1", appointmentId: "appointment-1" },
    ],
  }), true);
  assert.deepEqual([...state.appointmentIds].sort(), ["appointment-1", "appointment-2"]);
  assert.deepEqual([...state.prescriptionIds].sort(), ["prescription-1", "prescription-2"]);
  assert.deepEqual([...state.treatmentPlanIds], ["course-1"]);
  assert.equal(extendAppointmentDeletionGraph(state, {
    appointments: [
      { _id: "appointment-1", treatmentPrescriptionId: "prescription-1" },
      { _id: "appointment-2", treatmentPrescriptionId: "prescription-1", treatmentPlanId: "course-1" },
    ],
    prescriptions: [
      { _id: "prescription-1", appointmentId: "appointment-1", treatmentSchedule: { planId: "course-1" } },
      { _id: "prescription-2", previousId: "prescription-1", appointmentId: "appointment-1" },
    ],
  }), false);
});

test("invoice graph includes parent and replacement invoice numbers", () => {
  const state = { billIds: new Set(["bill-child"]), invoiceNumbers: new Set() };
  assert.equal(extendInvoiceDeletionGraph(state, [{
    _id: "bill-child",
    invoiceNo: "INV-CHILD",
    splitFromInvoiceNo: "INV-ORIGINAL",
    replacedByInvoiceNos: [],
  }, {
    _id: "bill-original",
    invoiceNo: "INV-ORIGINAL",
    splitFromInvoiceNo: "",
    replacedByInvoiceNos: ["INV-CHILD", "INV-SIBLING"],
  }]), true);
  assert.deepEqual([...state.billIds].sort(), ["bill-child", "bill-original"]);
  assert.deepEqual([...state.invoiceNumbers].sort(), ["INV-CHILD", "INV-ORIGINAL", "INV-SIBLING"]);
  assert.equal(extendInvoiceDeletionGraph(state, [{
    _id: "bill-child",
    invoiceNo: "INV-CHILD",
    splitFromInvoiceNo: "INV-ORIGINAL",
    replacedByInvoiceNos: [],
  }, {
    _id: "bill-original",
    invoiceNo: "INV-ORIGINAL",
    splitFromInvoiceNo: "",
    replacedByInvoiceNos: ["INV-CHILD", "INV-SIBLING"],
  }]), false);
});
