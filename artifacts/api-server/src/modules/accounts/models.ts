import mongoose, { Schema } from "mongoose";

const adminSchema = new Schema(
  {
    singleton: { type: String, required: true, unique: true, default: "primary" },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    username: { type: String, lowercase: true, trim: true, maxlength: 120, unique: true, sparse: true },
    displayName: { type: String, trim: true, maxlength: 120, default: "Administrator" },
    passwordHash: { type: String, required: true },
    sessionVersion: { type: Number, required: true, default: 0 },
    failedAttempts: { type: Number, required: true, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true },
);

const receptionistAccountSchema = new Schema(
  {
    singleton: { type: String, required: true, unique: true, default: "tanya" },
    displayName: { type: String, required: true, default: "Madhuri Receptionist" },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    displayIdentifier: { type: String, required: true, default: "madhuri@gmail.com" },
    modules: {
      type: [String],
      required: true,
      enum: ["dashboard", "patients", "appointments", "prescriptions", "prescriptionReview", "pharmacy", "pharmacyResale", "billing", "reports", "settings"],
      default: ["dashboard", "patients", "appointments", "prescriptionReview", "pharmacy", "billing", "settings"],
    },
    moduleAccessVersion: { type: Number },
    passwordHash: { type: String, required: true },
    passwordSecretSyncVersion: { type: Number, required: true, default: 0 },
    sessionVersion: { type: Number, required: true, default: 0 },
    failedAttempts: { type: Number, required: true, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true },
);

const staffAccountSchema = new Schema(
  {
    displayName: { type: String, required: true, trim: true, maxlength: 120 },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 120 },
    passwordHash: { type: String, required: true },
    profile: { type: String, required: true, enum: ["receptionist", "doctor"] },
    modules: {
      type: [String],
      required: true,
      enum: ["dashboard", "patients", "appointments", "prescriptions", "prescriptionReview", "pharmacy", "pharmacyResale", "billing", "reports", "settings"],
      default: [],
    },
    moduleAccessVersion: { type: Number, required: true, default: 3 },
    active: { type: Boolean, required: true, default: true },
    sessionVersion: { type: Number, required: true, default: 0 },
    failedAttempts: { type: Number, required: true, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true },
);

export const AdminModel = mongoose.models.Admin ?? mongoose.model("Admin", adminSchema);
export const ReceptionistAccountModel =
  mongoose.models.ReceptionistAccount ??
  mongoose.model("ReceptionistAccount", receptionistAccountSchema);
export const StaffAccountModel =
  mongoose.models.StaffAccount ?? mongoose.model("StaffAccount", staffAccountSchema);
