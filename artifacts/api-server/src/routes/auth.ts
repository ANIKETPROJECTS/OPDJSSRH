import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { Router, type IRouter } from "express";
import {
  GetAdminSessionResponse,
  UpdateAdminProfileBody,
  ChangeAdminPasswordBody,
  ChangeAdminPasswordResponse,
  CreateStaffUserBody,
  GetReceptionistAccountResponse,
  LoginAdminBody,
  LoginAdminResponse,
  LogoutAdminResponse,
  UpdateReceptionistAccountBody,
  UpdateReceptionistAccountResponse,
  UpdateStaffUserBody,
} from "@workspace/api-zod";
import {
  clearSessionCookieOptions,
  createSessionToken,
  LEGACY_SESSION_COOKIE,
  requireAdmin,
  requireSession,
  SESSION_ACCOUNT_HEADER,
  SESSION_COOKIE_BY_ROLE,
  sessionCookieNameForRole,
  sessionCookieOptions,
  staffSessionCookieName,
} from "../lib/auth";
import { AdminModel, ReceptionistAccountModel, StaffAccountModel } from "../modules/accounts/models";
import { allClinicModules, type ClinicModule } from "../lib/auth";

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
  const [admin, receptionist, staff] = await Promise.all([
    AdminModel.findOne({ $or: [{ email: identifier }, { username: identifier }] }),
    ReceptionistAccountModel.findOne({
      $or: [{ username: identifier }, { displayIdentifier: identifier }],
    }),
    StaffAccountModel.findOne({ username: identifier, active: true }),
  ]);
  const candidates = [
    ...(admin ? [{
      account: admin,
      role: "admin" as const,
      loginIdentifier: admin.username || admin.email,
      displayName: admin.displayName || "Administrator",
      profile: "admin" as const,
      modules: allClinicModules(),
    }] : []),
    ...(receptionist ? [{
      account: receptionist,
      role: "receptionist" as const,
      loginIdentifier: receptionist.displayIdentifier || receptionist.username,
      displayName: receptionist.displayName,
      profile: "receptionist" as const,
      modules: receptionist.modules as ClinicModule[],
    }] : []),
    ...(staff ? [{
      account: staff,
      role: "staff" as const,
      loginIdentifier: staff.username,
      displayName: staff.displayName,
      profile: staff.profile,
      modules: staff.modules as ClinicModule[],
    }] : []),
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

  const { account, role, loginIdentifier, displayName, profile, modules } = matches[0]!;
  account.failedAttempts = 0;
  account.lockedUntil = null;
  await account.save();
  const token = createSessionToken(
    account.id,
    loginIdentifier,
    displayName,
    role,
    account.sessionVersion,
  );
  const sessionCookieName = sessionCookieNameForRole(role, role === "staff" ? account.id : null);
  if (sessionCookieName) res.cookie(sessionCookieName, token, sessionCookieOptions());
  if (role === "staff") res.setHeader(SESSION_ACCOUNT_HEADER, account.id);
  res.json(LoginAdminResponse.parse({
    identifier: loginIdentifier,
    displayName,
    role,
    profile,
    modules,
  }));
});

router.use(requireSession);

router.post("/logout", async (req, res): Promise<void> => {
  if (req.admin?.role === "receptionist") {
    await ReceptionistAccountModel.updateOne(
      { _id: req.admin.id },
      { $inc: { sessionVersion: 1 } },
    );
  } else if (req.admin?.role === "staff") {
    await StaffAccountModel.updateOne(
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
  if (role === "staff") {
    const accountCookieName = staffSessionCookieName(req.admin?.id);
    if (accountCookieName) {
      const usedAccountCookie = Boolean(req.cookies?.[accountCookieName]);
      res.clearCookie(accountCookieName, clearSessionCookieOptions());
      if (!usedAccountCookie) {
        res.clearCookie(SESSION_COOKIE_BY_ROLE.staff, clearSessionCookieOptions());
      }
    } else {
      res.clearCookie(SESSION_COOKIE_BY_ROLE.staff, clearSessionCookieOptions());
    }
  } else {
    res.clearCookie(SESSION_COOKIE_BY_ROLE[role], clearSessionCookieOptions());
  }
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
    profile: req.admin?.profile ?? "admin",
    modules: req.admin?.modules ?? [],
  }));
});

router.put("/profile", requireAdmin, async (req, res): Promise<void> => {
  const parsed = UpdateAdminProfileBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid administrator name, username, and current password." });
    return;
  }

  const displayName = parsed.data.displayName.trim();
  const username = parsed.data.username.trim().toLowerCase();
  if (
    displayName.length === 0 ||
    displayName.length > 120 ||
    username.length < 3 ||
    username.length > 120 ||
    /[\u0000-\u001f\u007f]/.test(username)
  ) {
    res.status(400).json({ error: "Use a name up to 120 characters and a username of 3–120 characters." });
    return;
  }

  const admin = await AdminModel.findById(req.admin?.id);
  if (!admin) {
    res.setHeader("x-skinveda-session-invalid", "true");
    res.status(401).json({ error: "Sign in to continue." });
    return;
  }
  if (!await bcrypt.compare(parsed.data.currentPassword, admin.passwordHash)) {
    res.status(400).json({ error: "Current password is incorrect." });
    return;
  }

  const [conflictingAdmin, conflictingReceptionist, conflictingStaff] = await Promise.all([
    AdminModel.exists({
      _id: { $ne: admin._id },
      $or: [{ email: username }, { username }],
    }),
    ReceptionistAccountModel.exists({
      $or: [{ username }, { displayIdentifier: username }],
    }),
    StaffAccountModel.exists({ username }),
  ]);
  if (conflictingAdmin || conflictingReceptionist || conflictingStaff) {
    res.status(409).json({ error: "That username is already in use." });
    return;
  }

  admin.displayName = displayName;
  admin.username = username;
  admin.sessionVersion += 1;
  admin.failedAttempts = 0;
  admin.lockedUntil = null;
  try {
    await admin.save();
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      res.status(409).json({ error: "That username is already in use." });
      return;
    }
    throw error;
  }

  res.cookie(
    SESSION_COOKIE_BY_ROLE.admin,
    createSessionToken(admin.id, admin.username, admin.displayName, "admin", admin.sessionVersion),
    sessionCookieOptions(),
  );
  res.json(GetAdminSessionResponse.parse({
    identifier: admin.username,
    displayName: admin.displayName,
    role: "admin",
    profile: "admin",
    modules: allClinicModules(),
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
    res.setHeader("x-skinveda-session-invalid", "true");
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
    createSessionToken(
      admin.id,
      admin.username || admin.email,
      admin.displayName || "Administrator",
      "admin",
      admin.sessionVersion,
    ),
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
    .select("username displayName modules")
    .lean();
  if (!account) {
    res.status(404).json({ error: "The receptionist account is not configured yet." });
    return;
  }
  res.json(GetReceptionistAccountResponse.parse({
    username: account.username,
    displayName: account.displayName,
    modules: account.modules,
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
    (parsed.data.password !== undefined && parsed.data.password.length < 12) ||
    (parsed.data.modules !== undefined && parsed.data.modules.length === 0)
  ) {
    res.status(400).json({ error: "Use a 3–120 character username without control characters and, if changing the password, at least 12 characters." });
    return;
  }

  const account = await ReceptionistAccountModel.findOne({ singleton: "tanya" });
  if (!account) {
    res.status(404).json({ error: "The receptionist account is not configured yet." });
    return;
  }
  const conflictingStaff = await StaffAccountModel.exists({ username, _id: { $ne: account._id } });
  const conflictingAdmin = await AdminModel.exists({ $or: [{ email: username }, { username }] });
  if (conflictingStaff || conflictingAdmin) {
    res.status(409).json({ error: "That username is already in use." });
    return;
  }

  account.username = username;
  if (parsed.data.password) {
    account.passwordHash = await bcrypt.hash(parsed.data.password, 12);
  }
  if (parsed.data.modules) account.modules = parsed.data.modules as ClinicModule[];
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
    modules: account.modules,
  }));
});

async function staffUsernameIsInUse(username: string, exceptId?: string): Promise<boolean> {
  const [admin, receptionist, staff] = await Promise.all([
    AdminModel.exists({ $or: [{ email: username }, { username }] }),
    ReceptionistAccountModel.exists({
      $or: [{ username }, { displayIdentifier: username }],
    }),
    StaffAccountModel.exists({
      username,
      ...(exceptId ? { _id: { $ne: exceptId } } : {}),
    }),
  ]);
  return Boolean(admin || receptionist || staff);
}

function validStaffIdentity(displayName: string, username: string): boolean {
  return displayName.trim().length > 0 &&
    displayName.trim().length <= 120 &&
    username.length >= 3 &&
    username.length <= 120 &&
    !/[\u0000-\u001f\u007f]/.test(username);
}

function serializeStaffUser(user: {
  id?: string;
  _id?: unknown;
  displayName: string;
  username: string;
  profile: "receptionist" | "doctor";
  modules: string[];
  active: boolean;
}) {
  return {
    id: user.id ?? String(user._id),
    displayName: user.displayName,
    username: user.username,
    profile: user.profile,
    modules: user.modules,
    active: user.active,
  };
}

router.get("/users", requireAdmin, async (_req, res): Promise<void> => {
  const users = await StaffAccountModel.find()
    .select("_id displayName username profile modules active")
    .sort({ displayName: 1, username: 1 })
    .lean();
  res.json({ items: users.map(serializeStaffUser), total: users.length });
});

router.post("/users", requireAdmin, async (req, res): Promise<void> => {
  const parsed = CreateStaffUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a name, username, password, profile, and at least one module." });
    return;
  }
  const displayName = parsed.data.displayName.trim();
  const username = parsed.data.username.trim().toLowerCase();
  if (!validStaffIdentity(displayName, username)) {
    res.status(400).json({ error: "Use a name up to 120 characters and a username of 3–120 characters." });
    return;
  }
  if (parsed.data.modules.length === 0) {
    res.status(400).json({ error: "Select at least one module." });
    return;
  }
  if (
    parsed.data.profile === "doctor" && parsed.data.modules.includes("prescriptionReview")
  ) {
    res.status(400).json({ error: "Reception uses Prescription review; Doctor uses Prescriptions." });
    return;
  }
  if (await staffUsernameIsInUse(username)) {
    res.status(409).json({ error: "That username is already in use." });
    return;
  }
  try {
    const user = await StaffAccountModel.create({
      displayName,
      username,
      passwordHash: await bcrypt.hash(parsed.data.password, 12),
      profile: parsed.data.profile,
      modules: parsed.data.modules as ClinicModule[],
    });
    res.status(201).json(serializeStaffUser(user));
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      res.status(409).json({ error: "That username is already in use." });
      return;
    }
    throw error;
  }
});

router.put("/users/:id", requireAdmin, async (req, res): Promise<void> => {
  const parsed = UpdateStaffUserBody.safeParse(req.body);
  const id = Array.isArray(req.params.id) ? req.params.id[0] ?? "" : req.params.id;
  if (!mongoose.isValidObjectId(id) || !parsed.success || Object.keys(parsed.data).length === 0) {
    res.status(400).json({ error: "Choose a valid account and provide at least one change." });
    return;
  }
  const user = await StaffAccountModel.findById(id);
  if (!user) {
    res.status(404).json({ error: "Staff account not found." });
    return;
  }

  const displayName = parsed.data.displayName?.trim() ?? user.displayName;
  const username = parsed.data.username?.trim().toLowerCase() ?? user.username;
  if (!validStaffIdentity(displayName, username)) {
    res.status(400).json({ error: "Use a name up to 120 characters and a username of 3–120 characters." });
    return;
  }
  if (parsed.data.modules && parsed.data.modules.length === 0) {
    res.status(400).json({ error: "Select at least one module." });
    return;
  }
  const updatedProfile = parsed.data.profile ?? user.profile;
  const updatedModules = parsed.data.modules ?? user.modules;
  if (
    updatedProfile === "doctor" && updatedModules.includes("prescriptionReview")
  ) {
    res.status(400).json({ error: "Reception uses Prescription review; Doctor uses Prescriptions." });
    return;
  }
  if (username !== user.username && await staffUsernameIsInUse(username, id)) {
    res.status(409).json({ error: "That username is already in use." });
    return;
  }

  user.displayName = displayName;
  user.username = username;
  if (parsed.data.profile) user.profile = parsed.data.profile;
  if (parsed.data.modules) user.modules = parsed.data.modules as ClinicModule[];
  if (parsed.data.active !== undefined) user.active = parsed.data.active;
  if (parsed.data.password) user.passwordHash = await bcrypt.hash(parsed.data.password, 12);
  user.sessionVersion += 1;
  user.failedAttempts = 0;
  user.lockedUntil = null;
  try {
    await user.save();
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      res.status(409).json({ error: "That username is already in use." });
      return;
    }
    throw error;
  }
  res.json(serializeStaffUser(user));
});

export default router;
