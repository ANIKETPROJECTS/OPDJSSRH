import mongoose, { Schema } from "mongoose";

const adminSchema = new Schema(
  {
    singleton: { type: String, required: true, unique: true, default: "primary" },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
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
    passwordHash: { type: String, required: true },
    passwordSecretSyncVersion: { type: Number, required: true, default: 0 },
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
