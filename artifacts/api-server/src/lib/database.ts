import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { logger } from "./logger";
import { AdminModel, ReceptionistAccountModel, StaffAccountModel } from "../modules/accounts/models";
import { PatientModel } from "../modules/clinical/models";
import { ClinicSettingsModel } from "../modules/settings/models";

const RECEPTIONIST_PASSWORD_SECRET_SYNC_VERSION = 1;

export async function connectDatabase(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI must be configured in Replit Secrets.");
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 15000,
    appName: "SkinVeda Clinic Management",
  });
  logger.info("Connected to MongoDB");
}

export async function runDatabaseMaintenance(): Promise<void> {
  await removeObsoletePatientIdentityIndex();
}

async function removeObsoletePatientIdentityIndex(): Promise<void> {
  let indexes: Array<{ name?: string; key: Record<string, unknown>; unique?: boolean }>;
  try {
    indexes = await PatientModel.collection.indexes() as Array<{
      name?: string;
      key: Record<string, unknown>;
      unique?: boolean;
    }>;
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 26) return;
    throw error;
  }
  const obsolete = indexes.find((index) =>
    index.unique === true &&
    Object.hasOwn(index.key, "branchId") &&
    Object.hasOwn(index.key, "patientCode"),
  );
  if (obsolete?.name) {
    await PatientModel.collection.dropIndex(obsolete.name);
    logger.info("Removed an unused legacy patient identity index");
  }
}

export async function initializeAdmin(): Promise<void> {
  const existing = await AdminModel.findOne({ singleton: "primary" })
    .select("_id email username displayName");
  if (!existing) {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;
    if (!email || !password) {
      throw new Error(
        "ADMIN_EMAIL and ADMIN_PASSWORD must be configured in Replit Secrets for first startup.",
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);
    try {
      await AdminModel.create({
        singleton: "primary",
        email,
        username: email,
        displayName: "Administrator",
        passwordHash,
      });
      logger.info("Initialized the single clinic administrator");
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000
      ) {
        logger.info("The clinic administrator was initialized by another process");
      } else {
        throw error;
      }
    }
  }

  const admin = await AdminModel.findOne({ singleton: "primary" }).select("_id email username displayName");
  if (!admin) throw new Error("The clinic administrator could not be initialized.");
  const identityDefaults: Record<string, string> = {};
  if (!admin.username) identityDefaults.username = admin.email;
  if (!admin.displayName) identityDefaults.displayName = "Administrator";
  if (Object.keys(identityDefaults).length > 0) {
    await AdminModel.updateOne({ _id: admin._id }, { $set: identityDefaults });
  }

  await initializeReceptionistAccount();
  await migrateReceptionPrescriptionReviewAccess();

  await ClinicSettingsModel.updateOne(
    { key: "primary" },
    { $setOnInsert: { key: "primary" } },
    { upsert: true },
  );
}

async function initializeReceptionistAccount(): Promise<void> {
  const existing = await ReceptionistAccountModel.findOne({ singleton: "tanya" })
    .select("_id username displayName displayIdentifier modules moduleAccessVersion passwordSecretSyncVersion sessionVersion")
    .lean();
  if (existing) {
    const updates: Record<string, unknown> = {};
    if (existing.displayName === "Tanya") {
      updates.displayName = "Madhuri Receptionist";
    }
    if (existing.username === "tanya@gmail.com") {
      updates.username = "madhuri";
    }
    if (!existing.displayIdentifier) {
      updates.displayIdentifier = "madhuri@gmail.com";
    }
    if (existing.moduleAccessVersion !== 3) {
      const existingModules: string[] = Array.isArray(existing.modules) && existing.modules.length
        ? existing.modules as string[]
        : ["dashboard", "patients", "appointments", "prescriptions", "pharmacy", "billing", "settings"];
      const hadPrescriptionAccess = existingModules.includes("prescriptions");
      updates.modules = [...new Set([
        ...existingModules.filter((module) => module !== "prescriptions"),
        ...(hadPrescriptionAccess ? ["prescriptionReview"] : []),
      ])];
      updates.moduleAccessVersion = 3;
      updates.sessionVersion = (existing.sessionVersion ?? 0) + 1;
    }
    const password = process.env.RECEPTIONIST_PASSWORD;
    if (
      password &&
      (existing.passwordSecretSyncVersion ?? 0) < RECEPTIONIST_PASSWORD_SECRET_SYNC_VERSION
    ) {
      if (password.length < 12) {
        throw new Error("RECEPTIONIST_PASSWORD must be at least 12 characters before it can be synced to the existing account.");
      }
      updates.passwordHash = await bcrypt.hash(password, 12);
      updates.passwordSecretSyncVersion = RECEPTIONIST_PASSWORD_SECRET_SYNC_VERSION;
      updates.sessionVersion = (existing.sessionVersion ?? 0) + 1;
      updates.failedAttempts = 0;
      updates.lockedUntil = null;
    }
    if (Object.keys(updates).length) {
      await ReceptionistAccountModel.updateOne({ _id: existing._id }, { $set: updates });
      if (updates.username) logger.info("Updated the receptionist login username");
      if (updates.displayName) logger.info("Updated the receptionist display name");
      if (updates.passwordSecretSyncVersion) logger.info("Synced the receptionist password from the configured secret and revoked existing sessions");
    }
    return;
  }

  const username = process.env.RECEPTIONIST_USERNAME?.trim().toLowerCase();
  const password = process.env.RECEPTIONIST_PASSWORD;
  if (!username && !password) return;
  if (!username || !password) {
    logger.warn("The receptionist account was not initialized because both receptionist bootstrap secrets must be set.");
    return;
  }
  if (username.length < 3 || username.length > 120 || /[\u0000-\u001f\u007f]/.test(username)) {
    logger.warn("The receptionist account was not initialized because the username does not meet the allowed format.");
    return;
  }
  if (password.length < 12) {
    logger.warn("The receptionist account was not initialized because the password is shorter than 12 characters.");
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  try {
    await ReceptionistAccountModel.create({
      singleton: "tanya",
      displayName: "Madhuri Receptionist",
      username,
      displayIdentifier: "madhuri@gmail.com",
      passwordHash,
      passwordSecretSyncVersion: RECEPTIONIST_PASSWORD_SECRET_SYNC_VERSION,
      moduleAccessVersion: 3,
    });
    logger.info("Initialized the receptionist account");
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      logger.info("The receptionist account was initialized by another process");
    } else {
      throw error;
    }
  }
}

async function migrateReceptionPrescriptionReviewAccess(): Promise<void> {
  const accounts = await StaffAccountModel.find({ moduleAccessVersion: { $ne: 3 } })
    .select("_id profile modules")
    .lean();
  for (const account of accounts) {
    const modules: string[] = Array.isArray(account.modules) ? account.modules as string[] : [];
    const wasReceptionPrescriptionAccess =
      account.profile === "receptionist" && modules.includes("prescriptions");
    const migratedModules = account.profile === "receptionist"
      ? [...new Set([
          ...modules.filter((module) => module !== "prescriptions"),
          ...(wasReceptionPrescriptionAccess ? ["prescriptionReview"] : []),
        ])]
      : [...new Set(modules)];
    await StaffAccountModel.updateOne(
      { _id: account._id, moduleAccessVersion: { $ne: 3 } },
      {
        $set: { modules: migratedModules, moduleAccessVersion: 3 },
        $inc: { sessionVersion: 1 },
      },
    );
  }
}
