export const SESSION_COOKIE_BY_ROLE: Readonly<{
  admin: "skinveda_admin_session";
  receptionist: "skinveda_receptionist_session";
}>;
export const SESSION_DURATION_SECONDS: number;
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
