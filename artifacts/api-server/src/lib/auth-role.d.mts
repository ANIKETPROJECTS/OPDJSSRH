export function isAdministratorRole(role: unknown): boolean;
export function canAccessPrescriptionAuthoring(
  role: string | undefined,
  profile: string | undefined,
  modules?: string[],
): boolean;
