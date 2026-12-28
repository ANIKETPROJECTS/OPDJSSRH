export type ClinicModule =
  | "dashboard"
  | "patients"
  | "appointments"
  | "prescriptions"
  | "pharmacy"
  | "billing"
  | "reports"
  | "settings";

export function moduleForApiRequest(method: string, path: string, profile?: string | null): ClinicModule | null;
export function isSharedSettingsRead(method: string, path: string): boolean;
export function isPrescriptionMedicineLookup(method: string, path: string): boolean;
