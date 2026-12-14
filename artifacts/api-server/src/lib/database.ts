import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { logger } from "./logger";
import { AdminModel, ClinicSettingsModel, PatientModel, ReceptionistAccountModel } from "./models";

export async function connectDatabase(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI must be configured in Replit Secrets.");
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 15000,
    appName: "SkinVeda Clinic Management",
  });
  await removeObsoletePatientIdentityIndex();
  logger.info("Connected to MongoDB Atlas");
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
  const existing = await AdminModel.findOne({ singleton: "primary" }).select("_id");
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
      await AdminModel.create({ singleton: "primary", email, passwordHash });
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

  await initializeReceptionistAccount();

  await ClinicSettingsModel.updateOne(
    { key: "primary" },
    { $setOnInsert: { key: "primary" } },
    { upsert: true },
  );
}

async function initializeReceptionistAccount(): Promise<void> {
  const existing = await ReceptionistAccountModel.findOne({ singleton: "tanya" }).select("_id");
  const username = process.env.RECEPTIONIST_USERNAME?.trim().toLowerCase();
  const password = process.env.RECEPTIONIST_PASSWORD;
  if (!username && !password) return;
  if (!username || !password) {
    throw new Error("RECEPTIONIST_USERNAME and RECEPTIONIST_PASSWORD must both be configured.");
  }
  if (existing) return;
  if (username.length < 3 || username.length > 40 || !/^[a-z0-9._-]+$/.test(username)) {
    throw new Error("RECEPTIONIST_USERNAME must be 3–40 characters using letters, numbers, dots, underscores, or hyphens.");
  }
  if (password.length < 12) {
    throw new Error("RECEPTIONIST_PASSWORD must contain at least 12 characters.");
  }

  const passwordHash = await bcrypt.hash(password, 12);
  try {
    await ReceptionistAccountModel.create({
      singleton: "tanya",
      displayName: "Tanya",
      username,
      passwordHash,
    });
    logger.info("Initialized Tanya's receptionist account");
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      logger.info("Tanya's receptionist account was initialized by another process");
    } else {
      throw error;
    }
  }
}
