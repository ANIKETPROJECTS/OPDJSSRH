import type { RequestHandler } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { AdminModel } from "./models";

export const SESSION_COOKIE = "skinveda_session";
const SESSION_DURATION_SECONDS = 12 * 60 * 60;

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters.");
  }
  return secret;
}

export function createSessionToken(
  adminId: string,
  email: string,
  sessionVersion: number,
): string {
  return jwt.sign({ email, version: sessionVersion }, getJwtSecret(), {
    subject: adminId,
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
  const token = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== "string") {
    res.status(401).json({ error: "Sign in to continue." });
    return;
  }

  try {
    const payload = jwt.verify(token, getJwtSecret()) as JwtPayload;
    if (typeof payload.sub !== "string") {
      res.status(401).json({ error: "Sign in to continue." });
      return;
    }

    const admin = await AdminModel.findById(payload.sub).select("_id email sessionVersion");
    if (!admin || payload.version !== admin.sessionVersion) {
      res.status(401).json({ error: "Sign in to continue." });
      return;
    }

    req.admin = { id: admin.id, email: admin.email };
    next();
  } catch {
    res.status(401).json({ error: "Sign in to continue." });
  }
};

declare global {
  namespace Express {
    interface Request {
      admin?: { id: string; email: string };
    }
  }
}
