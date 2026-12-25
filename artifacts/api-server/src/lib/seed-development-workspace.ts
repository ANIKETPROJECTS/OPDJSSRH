import mongoose from "mongoose";
import {
  AppointmentModel,
  BatchModel,
  BillModel,
  DemoSeedModel,
  MedicineModel,
  PatientModel,
  PrescriptionModel,
  PurchaseModel,
  ReturnModel,
  StockMovementModel,
  SupplierModel,
  TemplateModel,
} from "../modules";
import { connectDatabase } from "./database";
import { seedExpandedDemoDataIfMissing } from "./expanded-demo-seed";

async function seed(): Promise<void> {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("This data pack can only run in the development environment.");
  }
  await connectDatabase();
  try {
    if (await DemoSeedModel.exists({ key: "bulk-demo-v3" })) {
      console.log("Development workspace data is already present; no records were changed.");
      return;
    }
    const models = [
      PatientModel,
      AppointmentModel,
      PrescriptionModel,
      TemplateModel,
      MedicineModel,
      BatchModel,
      SupplierModel,
      PurchaseModel,
      BillModel,
      ReturnModel,
      StockMovementModel,
    ];
    const counts = await Promise.all(models.map((model) => model.countDocuments()));
    const countsByCollection = Object.fromEntries(models.map((model, index) => [
      model.collection.collectionName,
      counts[index],
    ]));
    const existingRecords = counts.reduce((sum, count) => sum + count, 0);
    if (existingRecords > 0 && process.env.ALLOW_APPEND_EXISTING !== "1") {
      console.log(JSON.stringify({ seedPreflight: "database-not-empty", counts: countsByCollection }));
      throw new Error("The development database already contains clinic records. No records were changed.");
    }
    if (existingRecords > 0) {
      console.log(JSON.stringify({ seedPreflight: "preserving-existing-records", counts: countsByCollection }));
    }
    await seedExpandedDemoDataIfMissing();
  } finally {
    await mongoose.disconnect();
  }
}

seed().catch(async (error: unknown) => {
  const errorName = error instanceof Error ? error.name : "UnknownError";
  console.error(JSON.stringify({ seed: "failed", errorName }));
  await mongoose.disconnect();
  process.exitCode = 1;
});
