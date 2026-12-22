import mongoose from "mongoose";
import { connectDatabase } from "./database";
import { seedExpandedDemoDataIfMissing } from "./expanded-demo-seed";

async function seed(): Promise<void> {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("This data pack can only run in the development environment.");
  }
  await connectDatabase();
  try {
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
