const SESSION_ROLES = new Set(["admin", "receptionist", "staff"]);

export function tokenRoleMatchesSelectedRole(selectedRole, tokenRole) {
  if (!SESSION_ROLES.has(selectedRole)) return false;
  const normalizedTokenRole = tokenRole === undefined ? "admin" : tokenRole;
  return selectedRole === normalizedTokenRole;
}
