export type SessionRole = "admin" | "receptionist";
export function tokenRoleMatchesSelectedRole(
  selectedRole: SessionRole,
  tokenRole: unknown,
): boolean;
