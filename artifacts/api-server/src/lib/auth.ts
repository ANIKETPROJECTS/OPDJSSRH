import type { RequestHandler } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { AdminModel, ReceptionistAccountModel, StaffAccountModel } from "../modules/accounts/models";
import { canAccessPrescriptionAuthoring, canDeleteAppointmentCascade, isAdministratorRole } from "./auth-role.mjs";
import { sameOriginMutationAllowed } from "./same-origin-request.mjs";
import {
  clearSessionCookieOptions,
  SESSION_COOKIE_BY_ROLE,
  SESSION_DURATION_SECONDS,
  sessionCookieOptions,
} from "./session-cookie-config.mjs";
import { tokenRoleMatchesSelectedRole } from "./session-role.mjs";

export const LEGACY_SESSION_COOKIE = "skinveda_session";
export {
  clearSessionCookieOptions,
  SESSION_COOKIE_BY_ROLE,
  SESSION_DURATION_SECONDS,
  sessionCookieOptions,
};
export const SESSION_ROLE_HEADER = "x-skinveda-session-role";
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

export const requireSameOriginMutation: RequestHandler = (req, res, next) => {
  if (!sameOriginMutationAllowed(req.method, req.get("origin"), req.get("host"))) {
    res.status(403).json({ error: "The request origin could not be verified." });
    return;
  }
  next();
};

export const requireSession: RequestHandler = async (req, res, next) => {
  const requestedRole = req.get(SESSION_ROLE_HEADER);
  const legacyToken = req.cookies?.[LEGACY_SESSION_COOKIE];
  const role: SessionRole | null =
    requestedRole === "admin" || requestedRole === "receptionist" || requestedRole === "staff"
      ? requestedRole
      : !requestedRole && legacyToken
        ? "admin"
        : null;
  const token = role === null
    ? undefined
    : req.cookies?.[SESSION_COOKIE_BY_ROLE[role]] ??
      (role === "admin" ? legacyToken : undefined);
  if (role === null || typeof token !== "string") {
    res.status(401).json({ error: "Sign in to continue." });
    return;
  }

  try {
    const payload = jwt.verify(token, getJwtSecret()) as JwtPayload;
    if (typeof payload.sub !== "string") {
      res.status(401).json({ error: "Sign in to continue." });
      return;
    }

    if (!tokenRoleMatchesSelectedRole(role, payload.role)) {
      res.status(401).json({ error: "Sign in to continue." });
      return;
    }
    if (role === "admin") {
      const account = await AdminModel.findById(payload.sub)
        .select("_id email username displayName sessionVersion");
      if (!account || payload.version !== account.sessionVersion) {
        res.status(401).json({ error: "Sign in to continue." });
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
        res.status(401).json({ error: "Sign in to continue." });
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
        res.status(401).json({ error: "Sign in to continue." });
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
    next();
  } catch {
    res.status(401).json({ error: "Sign in to continue." });
  }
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
