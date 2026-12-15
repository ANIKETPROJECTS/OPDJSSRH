import mongoose from "mongoose";
import { connectDatabase } from "./database";
import { AppointmentModel, PatientModel, PrescriptionModel } from "../modules/clinical/models";
import { MedicineModel } from "../modules/pharmacy/models";
import { DemoSeedModel } from "../modules/system/models";
import { addDays, clinicDate } from "./clinic-utils";

async function seed(): Promise<void> {
  if (process.env.NODE_ENV !== "development") throw new Error("Development only");
  await connectDatabase();
  const patient = await PatientModel.findOne({ patientId: "SV-0083", isDemo: true });
  if (!patient || !(await DemoSeedModel.exists({ key: "bulk-demo-v3" }))) throw new Error("Sample patient or seed marker not found");
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      if (await DemoSeedModel.exists({ key: "patient-history-sample-v1" }).session(session)) return;
      const medicine = await MedicineModel.findOne({ isDemo: true }).session(session);
      if (!medicine) throw new Error("Sample medicine not found");
      const appointment = await AppointmentModel.findOne({ patientId: patient._id, isDemo: true }).session(session);
      const date = appointment?.date ?? addDays(clinicDate(), -14);
      await PrescriptionModel.create([{
        patientId: patient._id,
        appointmentId: appointment?._id ?? null,
        complaints: "Synthetic example: routine skin review.",
        findings: "Synthetic example findings for preview only.",
        diagnosis: "Sample skin review",
        advice: "Synthetic example only; not clinical advice.",
        followUpDate: addDays(date, 21),
        createdLocalDate: date,
        items: [{
          medicineId: medicine._id,
          medicineName: medicine.name,
          dose: "Sample dose",
          frequency: "Once daily",
          timing: "Evening",
          duration: "14 days",
          quantity: 1,
          instructions: "Synthetic sample, not for clinical use.",
        }],
        isDemo: true,
      }], { session });
      await DemoSeedModel.create([{ key: "patient-history-sample-v1", seededAt: new Date() }], { session });
    });
    console.log("Sample patient history is ready.");
  } finally {
    await session.endSession();
    await mongoose.disconnect();
  }
}

seed().catch(async (error: unknown) => {
  console.error("Sample history could not be added:", error instanceof Error ? error.name : "UnknownError");
  await mongoose.disconnect();
  process.exitCode = 1;
});
