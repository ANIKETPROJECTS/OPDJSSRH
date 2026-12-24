import mongoose from "mongoose";
import {
  AppointmentModel,
  BatchModel,
  ClinicSettingsModel,
  DemoSeedModel,
  MedicineModel,
  PatientModel,
  PrescriptionModel,
} from "../modules";
import { addDays, clinicDate } from "./clinic-utils";
import { connectDatabase } from "./database";
import { logger } from "./logger";
import { formatPrescriptionNumber } from "./prescription-number-format.mjs";

const workflow = [
  {
    type: "New consultation" as const,
    note: "Skin-care consultation.",
    complaints: "Persistent dryness around the cheeks.",
    findings: "Mild dryness noted around the cheeks.",
    diagnosis: "Dry skin follow-up",
    advice: "Use a gentle cleanser, moisturize regularly, and apply sun protection during the day.",
  },
  {
    type: "Follow-up" as const,
    note: "Scalp-care follow-up.",
    complaints: "Scalp flaking and occasional itching.",
    findings: "Fine flaking observed on the scalp.",
    diagnosis: "Scalp-care follow-up",
    advice: "Continue the agreed scalp-care routine and return for review.",
  },
  {
    type: "Procedure" as const,
    note: "Post-treatment skin review.",
    complaints: "Uneven skin tone after recent outdoor exposure.",
    findings: "Mild uneven pigmentation noted.",
    diagnosis: "Skin tone follow-up",
    advice: "Use sun protection and attend the planned follow-up visit.",
  },
] as const;

async function seedTodayPrescriptions(): Promise<void> {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("This prescription pack can only run in the development environment.");
  }

  await connectDatabase();
  const today = clinicDate();
  const seedKey = `today-prescriptions:${today}`;
  if (await DemoSeedModel.exists({ key: seedKey })) {
    logger.info({ date: today }, "Today's prescriptions are already present");
    await mongoose.disconnect();
    return;
  }

  const session = await mongoose.startSession();
  let created = 0;
  let stage = "starting today's prescription transaction";
  try {
    await session.withTransaction(async () => {
      if (await DemoSeedModel.exists({ key: seedKey }).session(session)) return;

      stage = "checking clinic services and stock";
      const settings = await ClinicSettingsModel.findOne({ key: "primary" }).session(session);
      if (!settings) throw new Error("Clinic settings are required.");

      const existingAppointments = await AppointmentModel.find({ date: today })
        .select("patientId")
        .session(session)
        .lean();
      const patientsWithVisits = new Set(existingAppointments.map((appointment) => String(appointment.patientId)));
      const patients = await PatientModel.find({ isDemo: true, archived: { $ne: true } })
        .select("_id")
        .sort({ patientId: 1 })
        .session(session)
        .lean();
      const availablePatients = patients.filter((patient) => !patientsWithVisits.has(String(patient._id)));
      if (availablePatients.length < workflow.length) {
        throw new Error("Three unbooked patient records are required.");
      }

      const saleableBatches = await BatchModel.find({
        isDemo: true,
        expiry: { $gte: today },
        quantity: { $gt: 0 },
      })
        .select("medicineId")
        .session(session)
        .lean();
      const saleableMedicineIds = [...new Set(saleableBatches.map((batch) => String(batch.medicineId)))];
      const medicines = await MedicineModel.find({
        isDemo: true,
        active: { $ne: false },
        _id: { $in: saleableMedicineIds },
      })
        .select("_id name category")
        .sort({ name: 1 })
        .session(session)
        .lean();
      if (medicines.length < workflow.length) {
        throw new Error("Three active medicines with available stock are required.");
      }

      const services = (settings.services as Array<{
        id: string;
        category?: string;
        active?: boolean;
      }>).filter((service) => service.active !== false);
      const consultationService = services.find((service) => service.category === "consultation");
      const procedureService = services.find((service) => service.category !== "consultation");

      stage = "creating today's patient visits";
      const appointments = await AppointmentModel.create(
        workflow.map((visit, index) => ({
          patientId: availablePatients[index]!._id,
          date: today,
          slot: null,
          scheduledSlot: null,
          token: `W-${today.slice(5).replace("-", "")}-${String(101 + index).padStart(3, "0")}`,
          type: visit.type,
          status: "Completed",
          note: visit.note,
          isWalkIn: true,
          isDemo: true,
        })),
        { session, ordered: true },
      );

      stage = "creating today's prescriptions";
      const usedNumbers = new Set(
        (await PrescriptionModel.find({ createdLocalDate: today })
          .select("prescriptionNo")
          .session(session)
          .lean())
          .map((prescription) => prescription.prescriptionNo),
      );
      const issuedAt = new Date();
      issuedAt.setMilliseconds(0);
      const prescriptionInputs = workflow.map((visit, index) => {
        const medicine = medicines[index]!;
        let timestamp = new Date(issuedAt.getTime() + index * 1000);
        let prescriptionNo = formatPrescriptionNumber(today, timestamp);
        while (usedNumbers.has(prescriptionNo)) {
          timestamp = new Date(timestamp.getTime() + 1000);
          prescriptionNo = formatPrescriptionNumber(today, timestamp);
        }
        usedNumbers.add(prescriptionNo);
        const itemIsTopical = ["cream", "lotion", "serum", "shampoo"].includes(medicine.category);
        return {
          prescriptionNo,
          patientId: availablePatients[index]!._id,
          appointmentId: appointments[index]!._id,
          complaints: visit.complaints,
          findings: visit.findings,
          diagnosis: visit.diagnosis,
          advice: visit.advice,
          followUpDate: addDays(today, 14 + index * 7),
          serviceIds: [
            ...(consultationService ? [consultationService.id] : []),
            ...(index === 2 && procedureService ? [procedureService.id] : []),
          ],
          items: [{
            medicineId: medicine._id,
            medicineName: medicine.name,
            dose: itemIsTopical ? "Apply a thin layer" : "One unit",
            frequency: index === 1 ? "Twice daily" : "Once daily",
            timing: itemIsTopical ? "After cleansing" : "As directed",
            duration: `${7 + index * 7} days`,
            quantity: 1,
            instructions: itemIsTopical
              ? "Apply to clean, dry skin."
              : "Follow the clinician's directions.",
          }],
          createdLocalDate: today,
          isDemo: true,
        };
      });
      await PrescriptionModel.create(prescriptionInputs, { session, ordered: true });
      await DemoSeedModel.create([{ key: seedKey, seededAt: new Date() }], { session });
      created = prescriptionInputs.length;
    });
    if (created > 0) {
      logger.info({ count: created, date: today }, "Added today's prescription records");
    }
  } catch (error) {
    logger.error(
      {
        stage,
        errorName: error instanceof Error ? error.name : "UnknownError",
      },
      "Unable to add today's prescriptions",
    );
    throw error;
  } finally {
    await session.endSession();
    await mongoose.disconnect();
  }
}

seedTodayPrescriptions().catch(async (error: unknown) => {
  logger.error(
    { errorName: error instanceof Error ? error.name : "UnknownError" },
    "Today's prescription seed failed",
  );
  await mongoose.disconnect();
  process.exitCode = 1;
});
