import bcrypt from "bcryptjs";
import { Router, type IRouter } from "express";
import {
  ChangeAdminPasswordBody,
  ChangeAdminPasswordResponse,
  GetAdminSessionResponse,
  GetReceptionistAccountResponse,
  LoginAdminBody,
  LoginAdminResponse,
  LogoutAdminResponse,
  UpdateReceptionistAccountBody,
  UpdateReceptionistAccountResponse,
} from "@workspace/api-zod";
import {
  clearSessionCookieOptions,
  createSessionToken,
  LEGACY_SESSION_COOKIE,
  requireAdmin,
  requireSession,
  SESSION_COOKIE_BY_ROLE,
  sessionCookieOptions,
} from "../lib/auth";
import { AdminModel, ReceptionistAccountModel } from "../modules/accounts/models";

const router: IRouter = Router();
const MAX_FAILED_ATTEMPTS = 15;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("skinveda-invalid-login-sentinel", 12);

router.post("/login", async (req, res): Promise<void> => {
  const parsed = LoginAdminBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a username or email and password." });
    return;
  }

  const identifier = parsed.data.identifier.trim().toLowerCase();
  const [admin, receptionist] = await Promise.all([
    AdminModel.findOne({ email: identifier }),
    ReceptionistAccountModel.findOne({
      $or: [{ username: identifier }, { displayIdentifier: identifier }],
    }),
  ]);
  const candidates = [
    ...(admin ? [{ account: admin, role: "admin" as const }] : []),
    ...(receptionist ? [{ account: receptionist, role: "receptionist" as const }] : []),
  ];
  if (candidates.length === 0) {
    await bcrypt.compare(parsed.data.password, DUMMY_PASSWORD_HASH);
    res.status(401).json({ error: "Username or password is incorrect." });
    return;
  }

  const now = new Date();
  for (const candidate of candidates) {
    if (candidate.account.lockedUntil && candidate.account.lockedUntil.getTime() <= now.getTime()) {
      candidate.account.failedAttempts = 0;
      candidate.account.lockedUntil = null;
    }
  }
  const unlockedCandidates = candidates.filter(
    ({ account }) => !account.lockedUntil || account.lockedUntil.getTime() <= now.getTime(),
  );
  if (unlockedCandidates.length === 0) {
    const retryAfterSeconds = Math.max(
      1,
      ...candidates.map(({ account }) =>
        account.lockedUntil
          ? Math.ceil(Math.max(0, account.lockedUntil.getTime() - now.getTime()) / 1000)
          : 0,
      ),
    );
    res.setHeader("Retry-After", String(retryAfterSeconds));
    res.status(423).json({
      error: "Sign-in is temporarily locked. Try again later.",
      retryAfterSeconds,
    });
    return;
  }

  const passwordChecks = await Promise.all(unlockedCandidates.map(async (candidate) => ({
    ...candidate,
    matches: await bcrypt.compare(parsed.data.password, candidate.account.passwordHash),
  })));
  const matches = passwordChecks.filter((candidate) => candidate.matches);
  if (matches.length !== 1) {
    if (matches.length === 0) {
      for (const candidate of unlockedCandidates) {
        candidate.account.failedAttempts += 1;
        if (candidate.account.failedAttempts >= MAX_FAILED_ATTEMPTS) {
          candidate.account.lockedUntil = new Date(now.getTime() + LOCK_DURATION_MS);
        }
      }
      await Promise.all(unlockedCandidates.map(({ account }) => account.save()));
      const lockedCandidates = unlockedCandidates.filter(({ account }) => account.lockedUntil);
      if (lockedCandidates.length > 0) {
        const retryAfterSeconds = Math.max(
          1,
          ...lockedCandidates.map(({ account }) =>
            Math.ceil(Math.max(0, account.lockedUntil!.getTime() - now.getTime()) / 1000),
          ),
        );
        res.setHeader("Retry-After", String(retryAfterSeconds));
        res.status(423).json({
          error: "Sign-in is temporarily locked. Try again later.",
          retryAfterSeconds,
        });
        return;
      }
    }
    res.status(401).json({ error: "Username or password is incorrect." });
    return;
  }

  const { account, role } = matches[0]!;
  account.failedAttempts = 0;
  account.lockedUntil = null;
  await account.save();
  const loginIdentifier = role === "admin"
    ? admin!.email
    : receptionist!.displayIdentifier || receptionist!.username;
  const displayName = role === "admin" ? "Administrator" : receptionist!.displayName;
  const token = createSessionToken(
    account.id,
    loginIdentifier,
    displayName,
    role,
    account.sessionVersion,
  );
  res.cookie(SESSION_COOKIE_BY_ROLE[role], token, sessionCookieOptions());
  res.json(LoginAdminResponse.parse({ identifier: loginIdentifier, displayName, role }));
});

router.use(requireSession);

router.post("/logout", async (req, res): Promise<void> => {
  if (req.admin?.role === "receptionist") {
    await ReceptionistAccountModel.updateOne(
      { _id: req.admin.id },
      { $inc: { sessionVersion: 1 } },
    );
  } else {
    await AdminModel.updateOne(
      { _id: req.admin?.id },
      { $inc: { sessionVersion: 1 } },
    );
  }
  const role = req.admin?.role ?? "admin";
  res.clearCookie(SESSION_COOKIE_BY_ROLE[role], clearSessionCookieOptions());
  if (role === "admin") {
    res.clearCookie(LEGACY_SESSION_COOKIE, clearSessionCookieOptions());
  }
  res.json(LogoutAdminResponse.parse({ success: true, message: "Signed out." }));
});

router.get("/me", (req, res): void => {
  res.json(GetAdminSessionResponse.parse({
    identifier: req.admin?.identifier,
    displayName: req.admin?.displayName,
    role: req.admin?.role,
  }));
});

router.put("/password", requireAdmin, async (req, res): Promise<void> => {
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
    SESSION_COOKIE_BY_ROLE.admin,
    createSessionToken(admin.id, admin.email, "Administrator", "admin", admin.sessionVersion),
    sessionCookieOptions(),
  );
  res.json(
    ChangeAdminPasswordResponse.parse({
      success: true,
      message: "Password changed successfully.",
    }),
  );
});

router.get("/receptionist", requireAdmin, async (_req, res): Promise<void> => {
  const account = await ReceptionistAccountModel.findOne({ singleton: "tanya" })
    .select("username displayName")
    .lean();
  if (!account) {
    res.status(404).json({ error: "The receptionist account is not configured yet." });
    return;
  }
  res.json(GetReceptionistAccountResponse.parse({
    username: account.username,
    displayName: account.displayName,
  }));
});

router.put("/receptionist", requireAdmin, async (req, res): Promise<void> => {
  const parsed = UpdateReceptionistAccountBody.safeParse(req.body);
  const username = parsed.success ? parsed.data.username.trim().toLowerCase() : "";
  if (
    !parsed.success ||
    username.length < 3 ||
    username.length > 120 ||
    /[\u0000-\u001f\u007f]/.test(username) ||
    (parsed.data.password !== undefined && parsed.data.password.length < 12)
  ) {
    res.status(400).json({ error: "Use a 3–120 character username without control characters and, if changing the password, at least 12 characters." });
    return;
  }

  const account = await ReceptionistAccountModel.findOne({ singleton: "tanya" });
  if (!account) {
    res.status(404).json({ error: "The receptionist account is not configured yet." });
    return;
  }

  account.username = username;
  if (parsed.data.password) {
    account.passwordHash = await bcrypt.hash(parsed.data.password, 12);
  }
  account.sessionVersion += 1;
  account.failedAttempts = 0;
  account.lockedUntil = null;
  try {
    await account.save();
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      res.status(409).json({ error: "That username is already in use." });
      return;
    }
    throw error;
  }

  res.json(UpdateReceptionistAccountResponse.parse({
    username: account.username,
    displayName: account.displayName,
  }));
});

export default router;
