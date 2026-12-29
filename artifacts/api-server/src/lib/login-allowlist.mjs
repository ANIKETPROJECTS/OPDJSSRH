export const RETAINED_ADMIN_LOGIN = "admin@gmail.com";
export const RETAINED_RECEPTION_LOGIN = "reception@skinvedda.com";
export const RETAINED_DOCTOR_LOGIN = "megha@skinvedda.com";

export function isLegacyReceptionLogin(account) {
  return [account?.username, account?.displayIdentifier]
    .some((value) => typeof value === "string" && value.trim().toLowerCase() === RETAINED_RECEPTION_LOGIN);
}

export function receptionistModulesForMigration(modules, priorProfile) {
  const uniqueModules = [...new Set(Array.isArray(modules) ? modules.filter((module) => typeof module === "string") : [])];
  if (priorProfile !== "doctor" || !uniqueModules.includes("prescriptions")) return uniqueModules;
  return [...new Set([
    ...uniqueModules.filter((module) => module !== "prescriptions"),
    "prescriptionReview",
  ])];
}
