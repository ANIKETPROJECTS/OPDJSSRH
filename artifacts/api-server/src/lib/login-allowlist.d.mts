export const RETAINED_ADMIN_LOGIN: string;
export const RETAINED_RECEPTION_LOGIN: string;
export const RETAINED_DOCTOR_LOGIN: string;
export function isLegacyReceptionLogin(account: {
  username?: unknown;
  displayIdentifier?: unknown;
} | null | undefined): boolean;
export function receptionistModulesForMigration(modules: unknown, priorProfile: string): string[];
