export const SESSION_COOKIE_BY_ROLE = Object.freeze({
  admin: "skinveda_admin_session",
  receptionist: "skinveda_receptionist_session",
  staff: "skinveda_staff_session",
});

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
