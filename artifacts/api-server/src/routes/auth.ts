import bcrypt from "bcryptjs";
import { Router, type IRouter } from "express";
import {
  ChangeAdminPasswordBody,
  GetAdminSessionResponse,
  LoginAdminBody,
  LoginAdminResponse,
  LogoutAdminResponse,
  ChangeAdminPasswordResponse,
} from "@workspace/api-zod";
import {
  clearSessionCookieOptions,
  createSessionToken,
  requireSession,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "../lib/auth";
import { AdminModel } from "../lib/models";

const router: IRouter = Router();
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

router.post("/login", async (req, res): Promise<void> => {
  const parsed = LoginAdminBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid email and password." });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const admin = await AdminModel.findOne({ email });
  if (!admin) {
    res.status(401).json({ error: "Email or password is incorrect." });
    return;
  }

  const now = new Date();
  if (admin.lockedUntil && admin.lockedUntil.getTime() > now.getTime()) {
    res.status(423).json({
      error: "Too many failed attempts. Try again after the 15-minute lockout.",
    });
    return;
  }

  if (admin.lockedUntil && admin.lockedUntil.getTime() <= now.getTime()) {
    admin.failedAttempts = 0;
    admin.lockedUntil = null;
  }

  const passwordMatches = await bcrypt.compare(parsed.data.password, admin.passwordHash);
  if (!passwordMatches) {
    admin.failedAttempts += 1;
    if (admin.failedAttempts >= MAX_FAILED_ATTEMPTS) {
      admin.lockedUntil = new Date(now.getTime() + LOCK_DURATION_MS);
    }
    await admin.save();

    if (admin.lockedUntil) {
      res.status(423).json({
        error: "Too many failed attempts. Try again after the 15-minute lockout.",
      });
      return;
    }
    res.status(401).json({ error: "Email or password is incorrect." });
    return;
  }

  admin.failedAttempts = 0;
  admin.lockedUntil = null;
  await admin.save();
  const token = createSessionToken(
    admin.id,
    admin.email,
    admin.sessionVersion,
  );
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
  res.json(LoginAdminResponse.parse({ email: admin.email }));
});

router.use(requireSession);

router.post("/logout", async (req, res): Promise<void> => {
  await AdminModel.updateOne(
    { _id: req.admin?.id },
    { $inc: { sessionVersion: 1 } },
  );
  res.clearCookie(SESSION_COOKIE, clearSessionCookieOptions());
  res.json(LogoutAdminResponse.parse({ success: true, message: "Signed out." }));
});

router.get("/me", (req, res): void => {
  res.json(GetAdminSessionResponse.parse({ email: req.admin?.email }));
});

router.put("/password", async (req, res): Promise<void> => {
  const parsed = ChangeAdminPasswordBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Use a new password with at least 12 characters." });
    return;
  }

  const admin = await AdminModel.findById(req.admin?.id);
  if (!admin) {
    res.status(401).json({ error: "Sign in to continue." });
    return;
  }

  const currentPasswordMatches = await bcrypt.compare(
    parsed.data.currentPassword,
    admin.passwordHash,
  );
  if (!currentPasswordMatches) {
    res.status(400).json({ error: "Current password is incorrect." });
    return;
  }

  admin.passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
  admin.failedAttempts = 0;
  admin.lockedUntil = null;
  admin.sessionVersion += 1;
  await admin.save();
  res.cookie(
    SESSION_COOKIE,
    createSessionToken(admin.id, admin.email, admin.sessionVersion),
    sessionCookieOptions(),
  );
  res.json(
    ChangeAdminPasswordResponse.parse({
      success: true,
      message: "Password changed successfully.",
    }),
  );
});

export default router;
