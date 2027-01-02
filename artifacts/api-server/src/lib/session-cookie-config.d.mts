export const SESSION_COOKIE_BY_ROLE: Readonly<{
  admin: "skinveda_admin_session";
  receptionist: "skinveda_receptionist_session";
  staff: "skinveda_staff_session";
}>;
export function staffSessionCookieName(accountId: string | null | undefined): string | null;
export function sessionCookieNameForRole(
  role: "admin" | "receptionist" | "staff",
  staffAccountId?: string | null,
): string | null;
export const SESSION_DURATION_SECONDS: number;
export const SESSION_REFRESH_THRESHOLD_SECONDS: number;
export function sessionCookieOptions(): {
  httpOnly: boolean;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
};
export function clearSessionCookieOptions(): {
  httpOnly: boolean;
  secure: boolean;
  sameSite: "lax";
  path: "/";
};
