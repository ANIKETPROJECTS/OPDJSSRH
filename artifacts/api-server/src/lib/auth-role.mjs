export function isAdministratorRole(role) {
  return role === "admin";
}

export function canAccessPrescriptionAuthoring(role, profile, modules = []) {
  return isAdministratorRole(role) ||
    profile === "doctor" ||
    (profile === "receptionist" && modules.includes("prescriptions"));
}
