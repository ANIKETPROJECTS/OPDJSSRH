import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { logger } from "./logger";
import { AdminModel, ClinicSettingsModel, PatientModel } from "./models";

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

  await ClinicSettingsModel.updateOne(
    { key: "primary" },
    { $setOnInsert: { key: "primary" } },
    { upsert: true },
  );
}
