import type { RequestHandler, Response } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { AdminModel, ReceptionistAccountModel, StaffAccountModel } from "../modules/accounts/models";
import { canAccessPrescriptionAuthoring, canDeleteAppointmentCascade, isAdministratorRole } from "./auth-role.mjs";
import { sameOriginMutationAllowed } from "./same-origin-request.mjs";
import {
  clearSessionCookieOptions,
  SESSION_COOKIE_BY_ROLE,
  SESSION_DURATION_SECONDS,
  SESSION_REFRESH_THRESHOLD_SECONDS,
  sessionCookieNameForRole,
  sessionCookieOptions,
  staffSessionCookieName,
} from "./session-cookie-config.mjs";
import { tokenRoleMatchesSelectedRole } from "./session-role.mjs";

export const LEGACY_SESSION_COOKIE = "skinveda_session";
export {
  clearSessionCookieOptions,
  SESSION_COOKIE_BY_ROLE,
  SESSION_DURATION_SECONDS,
  SESSION_REFRESH_THRESHOLD_SECONDS,
  sessionCookieNameForRole,
  sessionCookieOptions,
  staffSessionCookieName,
};
export const SESSION_ROLE_HEADER = "x-skinveda-session-role";
export const SESSION_ACCOUNT_HEADER = "x-skinveda-session-account";
export type SessionRole = "admin" | "receptionist" | "staff";
export type ClinicModule =
  | "dashboard"
  | "patients"
  | "appointments"
  | "prescriptions"
  | "prescriptionReview"
  | "pharmacy"
  | "pharmacyResale"
  | "billing"
  | "reports"
  | "settings";
export type StaffProfile = "receptionist" | "doctor";
export type SessionUser = {
  id: string;
  identifier: string;
  displayName: string;
  role: SessionRole;
  profile?: StaffProfile;
  modules: ClinicModule[];
};

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters.");
  }
  return secret;
}

export function createSessionToken(
  userId: string,
  identifier: string,
  displayName: string,
  role: SessionRole,
  sessionVersion: number,
): string {
  return jwt.sign({ identifier, displayName, role, version: sessionVersion }, getJwtSecret(), {
    subject: userId,
    expiresIn: SESSION_DURATION_SECONDS,
  });
}

function refreshSessionIfNeeded(res: Response, role: SessionRole, payload: JwtPayload, user: SessionUser): void {
  if (typeof payload.exp !== "number" || typeof payload.version !== "number") return;
  const secondsRemaining = payload.exp - Math.floor(Date.now() / 1000);
  if (secondsRemaining > SESSION_REFRESH_THRESHOLD_SECONDS) return;
  res.cookie(
    sessionCookieNameForRole(role, role === "staff" ? user.id : null) ?? SESSION_COOKIE_BY_ROLE[role],
    createSessionToken(user.id, user.identifier, user.displayName, role, payload.version),
    sessionCookieOptions(),
  );
}

export const requireSameOriginMutation: RequestHandler = (req, res, next) => {
  if (!sameOriginMutationAllowed(req.method, req.get("origin"), req.get("host"))) {
    res.status(403).json({ error: "The request origin could not be verified." });
    return;
  }
  next();
};

function rejectSession(res: Response): void {
  res.setHeader("x-skinveda-session-invalid", "true");
  res.status(401).json({ error: "Sign in to continue." });
}

export const requireSession: RequestHandler = async (req, res, next) => {
  const requestedRole = req.get(SESSION_ROLE_HEADER);
  const requestedAccountId = req.get(SESSION_ACCOUNT_HEADER);
  const legacyToken = req.cookies?.[LEGACY_SESSION_COOKIE];
  const role: SessionRole | null =
    requestedRole === "admin" || requestedRole === "receptionist" || requestedRole === "staff"
      ? requestedRole
      : !requestedRole && legacyToken
        ? "admin"
        : null;
  const staffCookieName = role === "staff" && requestedAccountId
    ? staffSessionCookieName(requestedAccountId)
    : null;
  const token = role === null
    ? undefined
    : role === "staff"
      ? (staffCookieName ? req.cookies?.[staffCookieName] : undefined) ??
        (!requestedAccountId ? req.cookies?.[SESSION_COOKIE_BY_ROLE.staff] : undefined)
      : req.cookies?.[SESSION_COOKIE_BY_ROLE[role]] ?? (role === "admin" ? legacyToken : undefined);
  if (role === null || typeof token !== "string") {
    rejectSession(res);
    return;
  }
  if (role === "staff" && requestedAccountId && !staffCookieName) {
    rejectSession(res);
    return;
  }

  const secret = getJwtSecret();
  let payload: JwtPayload;
  try {
    payload = jwt.verify(token, secret) as JwtPayload;
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !["JsonWebTokenError", "TokenExpiredError", "NotBeforeError"].includes(error.name)
    ) throw error;
    rejectSession(res);
    return;
  }
  if (typeof payload.sub !== "string" || !tokenRoleMatchesSelectedRole(role, payload.role)) {
    rejectSession(res);
    return;
  }
  if (role === "staff" && requestedAccountId && payload.sub !== requestedAccountId) {
    rejectSession(res);
    return;
  }

  if (role === "admin") {
    const account = await AdminModel.findById(payload.sub)
      .select("_id email username displayName sessionVersion");
    if (!account || payload.version !== account.sessionVersion) {
      rejectSession(res);
      return;
    }
    req.admin = {
      id: account.id,
      identifier: account.username || account.email,
      displayName: account.displayName || "Administrator",
      role,
      profile: undefined,
      modules: allClinicModules(),
    };
    if (legacyToken) {
      if (!req.cookies?.[SESSION_COOKIE_BY_ROLE.admin]) {
        res.cookie(SESSION_COOKIE_BY_ROLE.admin, token, sessionCookieOptions());
      }
      res.clearCookie(LEGACY_SESSION_COOKIE, clearSessionCookieOptions());
    }
  } else if (role === "receptionist") {
    const account = await ReceptionistAccountModel.findById(payload.sub)
      .select("_id username displayIdentifier displayName modules sessionVersion");
    if (!account || payload.version !== account.sessionVersion) {
      rejectSession(res);
      return;
    }
    req.admin = {
      id: account.id,
      identifier: account.displayIdentifier || account.username,
      displayName: account.displayName,
      role,
      profile: "receptionist",
      modules: account.modules as ClinicModule[],
    };
  } else {
    const account = await StaffAccountModel.findById(payload.sub)
      .select("_id username displayName profile modules active sessionVersion");
    if (!account || !account.active || payload.version !== account.sessionVersion) {
      rejectSession(res);
      return;
    }
    req.admin = {
      id: account.id,
      identifier: account.username,
      displayName: account.displayName,
      role,
      profile: account.profile as StaffProfile,
      modules: account.modules as ClinicModule[],
    };
  }
  if (role === "staff") {
    const accountCookieName = staffSessionCookieName(req.admin!.id);
    if (accountCookieName) {
      res.setHeader(SESSION_ACCOUNT_HEADER, req.admin!.id);
      if (!req.cookies?.[accountCookieName]) {
        res.cookie(accountCookieName, token, sessionCookieOptions());
      }
    }
  }
  refreshSessionIfNeeded(res, role, payload, req.admin!);
  next();
};

export const requireAdmin: RequestHandler = (req, res, next) => {
  if (!isAdministratorRole(req.admin?.role)) {
    res.status(403).json({ error: "Administrator access is required." });
    return;
  }
  next();
};

export const requireAdminOrReceptionist: RequestHandler = (req, res, next) => {
  if (!canDeleteAppointmentCascade(req.admin?.role, req.admin?.profile)) {
    res.status(403).json({ error: "Administrator or Reception access is required." });
    return;
  }
  next();
};

export function requireModuleAccess(module: ClinicModule): RequestHandler {
  return requireAnyModuleAccess(module);
}

export function requireAnyModuleAccess(...modules: ClinicModule[]): RequestHandler {
  return (req, res, next) => {
    if (req.admin?.role === "admin" || modules.some((module) => req.admin?.modules.includes(module))) {
      next();
      return;
    }
    res.status(403).json({ error: "Your account does not have access to this module." });
  };
}

export const requireDoctorOrAdmin: RequestHandler = (req, res, next) => {
  if (req.admin?.role === "admin" || req.admin?.profile === "doctor") {
    next();
    return;
  }
  res.status(403).json({ error: "Doctor access is required." });
};

export const requirePrescriptionAuthoringAccess: RequestHandler = (req, res, next) => {
  if (canAccessPrescriptionAuthoring(req.admin?.role, req.admin?.profile, req.admin?.modules)) {
    next();
    return;
  }
  res.status(403).json({ error: "Prescriptions module access is required." });
};

export function allClinicModules(): ClinicModule[] {
  return ["dashboard", "patients", "appointments", "prescriptions", "prescriptionReview", "pharmacy", "pharmacyResale", "billing", "reports", "settings"];
}

declare global {
  namespace Express {
    interface Request {
      admin?: SessionUser;
    }
  }
}
