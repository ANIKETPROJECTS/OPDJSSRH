import mongoose, { Schema } from "mongoose";

const counterSchema = new Schema(
  { key: { type: String, required: true, unique: true }, sequence: { type: Number, default: 0 } },
  { timestamps: true },
);
const demoSeedSchema = new Schema(
  { key: { type: String, required: true, unique: true }, seededAt: { type: Date, required: true } },
  { timestamps: true },
);
const accountLoginMigrationSchema = new Schema(
  { key: { type: String, required: true, unique: true }, completedAt: { type: Date, required: true } },
  { timestamps: true },
);

export const CounterModel = mongoose.models.Counter ?? mongoose.model("Counter", counterSchema);
export const DemoSeedModel = mongoose.models.DemoSeed ?? mongoose.model("DemoSeed", demoSeedSchema);
export const AccountLoginMigrationModel =
  mongoose.models.AccountLoginMigration ??
  mongoose.model("AccountLoginMigration", accountLoginMigrationSchema);
