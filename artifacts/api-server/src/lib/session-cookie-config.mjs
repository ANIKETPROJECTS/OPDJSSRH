export const SESSION_COOKIE_BY_ROLE = Object.freeze({
  admin: "skinveda_admin_session",
  receptionist: "skinveda_receptionist_session",
  staff: "skinveda_staff_session",
});

export function staffSessionCookieName(accountId) {
  if (typeof accountId !== "string" || !/^[a-f0-9]{24}$/i.test(accountId)) return null;
  return `${SESSION_COOKIE_BY_ROLE.staff}_${accountId.toLowerCase()}`;
}

export function sessionCookieNameForRole(role, staffAccountId = null) {
  if (role === "staff") return staffSessionCookieName(staffAccountId) ?? SESSION_COOKIE_BY_ROLE.staff;
  return SESSION_COOKIE_BY_ROLE[role] ?? null;
}

export const SESSION_DURATION_SECONDS = 30 * 24 * 60 * 60;
export const SESSION_REFRESH_THRESHOLD_SECONDS = 7 * 24 * 60 * 60;

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DURATION_SECONDS * 1000,
  };
}

export function clearSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
  };
}
