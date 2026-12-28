import assert from "node:assert/strict";
import test from "node:test";
import {
  clearSessionCookieOptions,
  SESSION_COOKIE_BY_ROLE,
  SESSION_DURATION_SECONDS,
  sessionCookieOptions,
} from "./session-cookie-config.mjs";

test("administrator, receptionist, and staff sessions use different cookie names", () => {
  assert.notEqual(SESSION_COOKIE_BY_ROLE.admin, SESSION_COOKIE_BY_ROLE.receptionist);
  assert.notEqual(SESSION_COOKIE_BY_ROLE.admin, SESSION_COOKIE_BY_ROLE.staff);
  assert.notEqual(SESSION_COOKIE_BY_ROLE.receptionist, SESSION_COOKIE_BY_ROLE.staff);
});

test("session cookies stay protected and expire after twelve hours", () => {
  assert.equal(SESSION_DURATION_SECONDS, 12 * 60 * 60);
  assert.deepEqual(sessionCookieOptions(), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 12 * 60 * 60 * 1000,
  });
  assert.deepEqual(clearSessionCookieOptions(), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
  });
});
