import type { RequestHandler } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { AdminModel, ReceptionistAccountModel } from "../modules/accounts/models";

export const LEGACY_SESSION_COOKIE = "skinveda_session";
export const SESSION_COOKIE_BY_ROLE = {
  admin: "skinveda_admin_session",
  receptionist: "skinveda_receptionist_session",
} as const;
export const SESSION_ROLE_HEADER = "x-skinveda-session-role";
const SESSION_DURATION_SECONDS = 12 * 60 * 60;
export type SessionRole = "admin" | "receptionist";
export type SessionUser = {
  id: string;
  identifier: string;
  displayName: string;
  role: SessionRole;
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

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DURATION_SECONDS * 1000,
  };
}

export function clearSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "lax" as const,
    path: "/",
  };
}

export const requireSession: RequestHandler = async (req, res, next) => {
  const requestedRole = req.get(SESSION_ROLE_HEADER);
  const legacyToken = req.cookies?.[LEGACY_SESSION_COOKIE];
  const role: SessionRole | null =
    requestedRole === "admin" || requestedRole === "receptionist"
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

    const tokenRole = payload.role === undefined ? "admin" : payload.role;
    if (role !== tokenRole) {
      res.status(401).json({ error: "Sign in to continue." });
      return;
    }
    if (role === "admin") {
      const account = await AdminModel.findById(payload.sub).select("_id email sessionVersion");
      if (!account || payload.version !== account.sessionVersion) {
        res.status(401).json({ error: "Sign in to continue." });
        return;
      }
      req.admin = { id: account.id, identifier: account.email, displayName: "Administrator", role };
      if (legacyToken) {
        if (!req.cookies?.[SESSION_COOKIE_BY_ROLE.admin]) {
          res.cookie(SESSION_COOKIE_BY_ROLE.admin, token, sessionCookieOptions());
        }
        res.clearCookie(LEGACY_SESSION_COOKIE, clearSessionCookieOptions());
      }
    } else {
      const account = await ReceptionistAccountModel.findById(payload.sub)
        .select("_id username displayIdentifier displayName sessionVersion");
      if (!account || payload.version !== account.sessionVersion) {
        res.status(401).json({ error: "Sign in to continue." });
        return;
      }
      req.admin = {
        id: account.id,
        identifier: account.displayIdentifier || account.username,
        displayName: account.displayName,
        role,
      };
    }
    next();
  } catch {
    res.status(401).json({ error: "Sign in to continue." });
  }
};

export const requireAdmin: RequestHandler = (req, res, next) => {
  if (req.admin?.role !== "admin") {
    res.status(403).json({ error: "Administrator access is required." });
    return;
  }
  next();
};

export const requirePrescriptionEditor: RequestHandler = (req, res, next) => {
  if (req.admin?.role !== "admin" && req.admin?.role !== "receptionist") {
    res.status(403).json({ error: "Prescription editing access is required." });
    return;
  }
  next();
};

declare global {
  namespace Express {
    interface Request {
      admin?: SessionUser;
    }
  }
}
