export type ClinicModule =
  | "dashboard"
  | "patients"
  | "appointments"
  | "prescriptions"
  | "prescriptionReview"
  | "pharmacy"
  | "billing"
  | "reports"
  | "settings";

export function moduleForApiRequest(method: string, path: string, profile?: string | null): ClinicModule | null;
export function isDoctorRestrictedAppointmentMutation(method: string, path: string, profile?: string | null): boolean;
export function isDoctorPatientRecordRead(method: string, path: string, profile?: string | null): boolean;
export function isDoctorRestrictedPatientMutation(method: string, path: string, profile?: string | null): boolean;
export function isSharedSettingsRead(method: string, path: string): boolean;
export function isPrescriptionMedicineLookup(method: string, path: string): boolean;
export function isPrescriptionPatientListRequest(method: string, path: string): boolean;
