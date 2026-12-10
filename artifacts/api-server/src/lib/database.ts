import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { logger } from "./logger";
import { AdminModel, ClinicSettingsModel } from "./models";

export async function connectDatabase(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI must be configured in Replit Secrets.");
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 15000,
    appName: "SkinVeda Clinic Management",
  });
  logger.info("Connected to MongoDB Atlas");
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
