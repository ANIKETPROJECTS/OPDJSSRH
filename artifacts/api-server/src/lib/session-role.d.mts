export type SessionRole = "admin" | "receptionist" | "staff";
export function tokenRoleMatchesSelectedRole(
  selectedRole: SessionRole,
  tokenRole: unknown,
): boolean;
