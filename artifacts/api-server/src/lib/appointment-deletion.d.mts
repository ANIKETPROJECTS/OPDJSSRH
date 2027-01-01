type AppointmentDeletionState = {
  appointmentIds: Set<string>;
  prescriptionIds: Set<string>;
  treatmentPlanIds: Set<string>;
};

type InvoiceDeletionState = {
  billIds: Set<string>;
  invoiceNumbers: Set<string>;
};

export function extendAppointmentDeletionGraph(
  state: AppointmentDeletionState,
  records: {
    appointments?: Array<Record<string, unknown>>;
    prescriptions?: Array<Record<string, unknown>>;
  },
): boolean;

export function extendInvoiceDeletionGraph(
  state: InvoiceDeletionState,
  bills: Array<Record<string, unknown>>,
): boolean;
