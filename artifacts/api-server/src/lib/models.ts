import mongoose, { Schema } from "mongoose";

const adminSchema = new Schema(
  {
    singleton: { type: String, required: true, unique: true, default: "primary" },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    failedAttempts: { type: Number, required: true, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true },
);

const serviceSchema = new Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    feePaise: { type: Number, required: true, min: 0 },
    gstPercent: { type: Number, required: true, min: 0, max: 100 },
    active: { type: Boolean, required: true, default: true },
  },
  { _id: false },
);

const settingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: "primary" },
    clinic: {
      name: { type: String, required: true, default: "SkinVeda Skin, Hair and Laser Clinic" },
      address: { type: String, required: true, default: "" },
      phone: { type: String, required: true, default: "" },
      gstin: { type: String, required: true, default: "" },
      drugLicenceNumber: { type: String, required: true, default: "" },
    },
    doctor: {
      name: { type: String, required: true, default: "" },
      qualification: { type: String, required: true, default: "" },
      registrationNumber: { type: String, required: true, default: "" },
    },
    hours: {
      open: { type: String, required: true, default: "" },
      close: { type: String, required: true, default: "" },
    },
    slotMinutes: { type: Number, required: true, default: 15, min: 5, max: 240 },
    weeklyOff: { type: [Number], required: true, default: [] },
    holidays: { type: [String], required: true, default: [] },
    services: { type: [serviceSchema], required: true, default: [] },
    printPreferences: {
      prescriptionPaper: { type: String, enum: ["A4", "A5"], required: true, default: "A4" },
    },
  },
  { timestamps: true, minimize: false },
);

export const AdminModel =
  mongoose.models.Admin ?? mongoose.model("Admin", adminSchema);
export const ClinicSettingsModel =
  mongoose.models.ClinicSettings ??
  mongoose.model("ClinicSettings", settingsSchema);
