function idOf(value) {
  if (typeof value === "string") return value;
  return value && typeof value === "object" && typeof value._id === "string" ? value._id : "";
}

export function groupInvoiceVisits(bills) {
  const groups = new Map();
  for (const bill of bills) {
    const appointment = idOf(bill.visitAppointmentId) || idOf(bill.appointmentId);
    const prescription = idOf(bill.prescriptionId);
    const patient = idOf(bill.patientId);
    const invoice = idOf(bill._id);
    const key = appointment && patient ? `appointment:${patient}:${appointment}`
      : prescription && patient ? `prescription:${patient}:${prescription}`
      : `invoice:${invoice}`;
    groups.set(key, [...(groups.get(key) ?? []), bill]);
  }
  return [...groups.entries()];
}
