function add(set, value) {
  if (value === null || value === undefined || value === "") return false;
  const normalized = String(value);
  if (set.has(normalized)) return false;
  set.add(normalized);
  return true;
}

/**
 * Extend the related appointment, prescription-version, and treatment-course sets.
 * @param {{ appointmentIds: Set<string>, prescriptionIds: Set<string>, treatmentPlanIds: Set<string> }} state
 * @param {{ appointments?: Array<Record<string, any>>, prescriptions?: Array<Record<string, any>> }} records
 * @returns {boolean} Whether any linked identifier was added.
 */
export function extendAppointmentDeletionGraph(state, records) {
  let changed = false;
  for (const appointment of records.appointments ?? []) {
    changed = add(state.appointmentIds, appointment._id) || changed;
    changed = add(state.prescriptionIds, appointment.treatmentPrescriptionId) || changed;
    changed = add(state.treatmentPlanIds, appointment.treatmentPlanId) || changed;
  }
  for (const prescription of records.prescriptions ?? []) {
    changed = add(state.prescriptionIds, prescription._id) || changed;
    changed = add(state.appointmentIds, prescription.appointmentId) || changed;
    changed = add(state.prescriptionIds, prescription.previousId) || changed;
    changed = add(state.treatmentPlanIds, prescription.treatmentSchedule?.planId) || changed;
  }
  return changed;
}

/**
 * Extend invoice identifiers across split and replacement relationships.
 * @param {{ billIds: Set<string>, invoiceNumbers: Set<string> }} state
 * @param {Array<Record<string, any>>} bills
 * @returns {boolean} Whether any linked identifier was added.
 */
export function extendInvoiceDeletionGraph(state, bills) {
  let changed = false;
  for (const bill of bills) {
    changed = add(state.billIds, bill._id) || changed;
    changed = add(state.invoiceNumbers, bill.invoiceNo) || changed;
    changed = add(state.invoiceNumbers, bill.splitFromInvoiceNo) || changed;
    for (const replacement of bill.replacedByInvoiceNos ?? []) {
      changed = add(state.invoiceNumbers, replacement) || changed;
    }
  }
  return changed;
}
