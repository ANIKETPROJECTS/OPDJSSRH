import mongoose from "mongoose";
import {
  AppointmentModel,
  BatchModel,
  BillModel,
  ClinicSettingsModel,
  DemoSeedModel,
  MedicineModel,
  PatientModel,
  PrescriptionModel,
  PurchaseModel,
  StockMovementModel,
  SupplierModel,
  TemplateModel,
} from "./models";
import { clinicDate, financialYear, nextSequence } from "./clinic-utils";
import { logger } from "./logger";

export async function seedDemoDataIfEmpty(): Promise<void> {
  if (await DemoSeedModel.exists({ key: "starter-v1" })) return;
  const existing = await Promise.all([
    PatientModel.exists({}),
    AppointmentModel.exists({}),
    PrescriptionModel.exists({}),
    TemplateModel.exists({}),
    MedicineModel.exists({}),
    BatchModel.exists({}),
    SupplierModel.exists({}),
    PurchaseModel.exists({}),
    BillModel.exists({}),
    StockMovementModel.exists({}),
  ]);
  if (existing.some(Boolean)) {
    logger.info("Skipped synthetic sample data because clinic records already exist");
    return;
  }

  const session = await mongoose.startSession();
  let stage = "starting the sample-data transaction";
  try {
    await session.withTransaction(async () => {
      stage = "checking sample-data marker";
      if (await DemoSeedModel.exists({ key: "starter-v1" }).session(session)) return;
      stage = "checking clinic settings";
      const settings = await ClinicSettingsModel.findOne({ key: "primary" }).session(session);
      if (!settings) throw new Error("Clinic settings must exist before sample data can be loaded.");

      const today = clinicDate();
      stage = "creating synthetic patients";
      const patientNames = [
        ["DEMO · Asha Mehta", "Female", 29, ["Fragrance sensitivity"]],
        ["DEMO · Kabir Shah", "Male", 42, []],
        ["DEMO · Nisha Rao", "Female", 36, ["Nickel"]],
        ["DEMO · Arjun Iyer", "Male", 24, []],
        ["DEMO · Mira Sen", "Female", 51, ["Penicillin"]],
        ["DEMO · Dev Patel", "Male", 33, []],
      ] as const;
      const patients = [];
      for (let index = 0; index < patientNames.length; index += 1) {
        const [name, gender, age, allergies] = patientNames[index]!;
        const sequence = await nextSequence("patient", session);
        const [patient] = await PatientModel.create(
          [{
            patientId: `SV-${String(sequence).padStart(4, "0")}`,
            name,
            phone: `DEMO-PHONE-${String(index + 1).padStart(4, "0")}`,
            email: `patient${String(index + 1).padStart(2, "0")}@example.invalid`,
            gender,
            age,
            address: "Synthetic sample record · not a real address",
            bloodGroup: index === 0 ? "O+" : "",
            allergies: [...allergies],
            medicalHistory: index === 0 ? "Synthetic sample history only." : "",
            currentMedicines: "",
            skinType: index === 0 ? "Combination" : "",
            referralSource: "Demo dataset",
            notes: "SYNTHETIC DEMO DATA — replace or archive before live clinic use.",
            archived: false,
            isDemo: true,
          }],
          { session },
        );
        patients.push(patient);
      }

      stage = "creating a synthetic supplier";
      const [supplier] = await SupplierModel.create(
        [{
          name: "DEMO · Clinic Supply Co.",
          contactPerson: "Sample Contact",
          phone: "DEMO-PHONE-SUPPLIER",
          gstin: "DEMO-GSTIN",
          drugLicence: "DEMO-LICENCE",
          address: "Synthetic supplier record",
          isDemo: true,
        }],
        { session },
      );

      stage = "creating synthetic medicine records";
      const [cream, sunscreen] = await MedicineModel.create(
        [
          {
            name: "DEMO · Azelaic Acid 10% Cream",
            genericName: "Azelaic acid",
            manufacturer: "Demo Labs",
            category: "cream",
            unit: "tube",
            packSize: 1,
            hsn: "300490",
            gstPercent: 12,
            schedule: "none",
            rack: "DEMO-A1",
            reorderLevel: 5,
            active: true,
            isDemo: true,
          },
          {
            name: "DEMO · Mineral Sunscreen SPF 50",
            genericName: "Zinc oxide sunscreen",
            manufacturer: "Demo Labs",
            category: "lotion",
            unit: "bottle",
            packSize: 1,
            hsn: "330499",
            gstPercent: 18,
            schedule: "none",
            rack: "DEMO-A2",
            reorderLevel: 4,
            active: true,
            isDemo: true,
          },
        ],
        { session, ordered: true },
      );

      const expiration = new Date(`${today}T12:00:00Z`);
      expiration.setUTCFullYear(expiration.getUTCFullYear() + 2);
      const expiry = expiration.toISOString().slice(0, 10);
      stage = "creating synthetic stock batches";
      const [creamBatch, sunscreenBatch] = await BatchModel.create(
        [
          {
            medicineId: cream._id,
            batchNo: "DEMO-AZA-001",
            expiry,
            quantity: 20,
            purchaseRatePaise: 24000,
            mrpPaise: 42000,
            sellingPricePaise: 38000,
            isDemo: true,
          },
          {
            medicineId: sunscreen._id,
            batchNo: "DEMO-SUN-001",
            expiry,
            quantity: 12,
            purchaseRatePaise: 18000,
            mrpPaise: 35000,
            sellingPricePaise: 32000,
            isDemo: true,
          },
        ],
        { session, ordered: true },
      );

      stage = "creating a synthetic supplier purchase";
      const purchaseTotal = 24_000 * 20 + 18_000 * 12;
      const [purchase] = await PurchaseModel.create(
        [{
          supplierId: supplier._id,
          invoiceNo: "DEMO-PUR-0001",
          date: today,
          items: [
            {
              medicineId: cream._id,
              batchNo: creamBatch.batchNo,
              expiry,
              quantity: 20,
              freeQuantity: 0,
              purchaseRatePaise: 24000,
              mrpPaise: 42000,
              sellingPricePaise: 38000,
              discountPaise: 0,
              gstPercent: 12,
              totalPaise: 537600,
            },
            {
              medicineId: sunscreen._id,
              batchNo: sunscreenBatch.batchNo,
              expiry,
              quantity: 12,
              freeQuantity: 0,
              purchaseRatePaise: 18000,
              mrpPaise: 35000,
              sellingPricePaise: 32000,
              discountPaise: 0,
              gstPercent: 18,
              totalPaise: 254880,
            },
          ],
          subtotalPaise: purchaseTotal,
          discountPaise: 0,
          gstPaise: 96480,
          totalPaise: purchaseTotal + 96480,
          payments: [{ mode: "UPI", amountPaise: 300000 }],
          status: "Partial",
          isDemo: true,
        }],
        { session },
      );
      stage = "recording sample stock movements";
      await StockMovementModel.create(
        [
          {
            medicineId: cream._id,
            batchId: creamBatch._id,
            type: "purchase",
            quantityChange: 20,
            referenceId: purchase._id,
            isDemo: true,
          },
          {
            medicineId: sunscreen._id,
            batchId: sunscreenBatch._id,
            type: "purchase",
            quantityChange: 12,
            referenceId: purchase._id,
            isDemo: true,
          },
        ],
        { session, ordered: true },
      );

      const appointmentEntries = [
        { patient: patients[0]!, status: "Waiting", type: "Follow-up", note: "DEMO visit · review skin-care routine" },
        { patient: patients[1]!, status: "Booked", type: "New consultation", note: "DEMO visit · initial consultation" },
        { patient: patients[2]!, status: "In consultation", type: "Procedure", note: "DEMO visit · procedure review" },
        { patient: patients[3]!, status: "Completed", type: "Laser session", note: "DEMO visit · completed sample session" },
      ] as const;
      stage = "creating synthetic appointments";
      const appointments: Array<{ _id: mongoose.Types.ObjectId }> = [];
      for (const entry of appointmentEntries) {
        const [appointment] = await AppointmentModel.create(
          [{
            patientId: entry.patient._id,
            date: today,
            slot: null,
            token: `DEMO-${String(appointments.length + 1).padStart(3, "0")}`,
            type: entry.type,
            status: entry.status,
            note: entry.note,
            isWalkIn: true,
            isDemo: true,
          }],
          { session },
        );
        appointments.push(appointment);
      }

      stage = "creating a synthetic prescription";
      await PrescriptionModel.create(
        [{
          patientId: patients[3]!._id,
          appointmentId: appointments[3]!._id,
          complaints: "SYNTHETIC DEMO DATA — sample concern.",
          findings: "Sample finding only.",
          diagnosis: "Demo follow-up care",
          vitals: {},
          advice: "Use the sample record only to explore the prescription workflow.",
          followUpDate: today,
          items: [
            {
              medicineId: cream._id,
              medicineName: cream.name,
              dose: "Apply a thin layer",
              frequency: "Once daily",
              timing: "Evening",
              duration: "7 days",
              quantity: 1,
              instructions: "Sample instructions; verify before clinical use.",
            },
          ],
          version: 1,
          createdLocalDate: today,
          isDemo: true,
        }],
        { session },
      );
      stage = "creating a synthetic prescription template";
      await TemplateModel.create(
        [{
          name: "DEMO · Basic follow-up",
          diagnosis: "Sample follow-up",
          advice: "Synthetic template for testing; review before clinical use.",
          items: [
            {
              medicineId: cream._id,
              medicineName: cream.name,
              dose: "Apply a thin layer",
              frequency: "Once daily",
              timing: "Evening",
              duration: "7 days",
              quantity: 1,
              instructions: "Demo only",
            },
          ],
          isDemo: true,
        }],
        { session },
      );

      stage = "creating a synthetic invoice";
      const year = financialYear(today);
      const invoiceSequence = await nextSequence(`invoice:${year}`, session);
      const invoiceNo = `SV/${year}/${String(invoiceSequence).padStart(4, "0")}`;
      const lineTotal = 38_000 + Math.round(38_000 * 0.12);
      const [bill] = await BillModel.create(
        [{
          invoiceNo,
          financialYear: year,
          patientId: patients[0]!._id,
          date: today,
          lines: [{
            type: "medicine",
            medicineId: cream._id,
            batchId: creamBatch._id,
            name: cream.name,
            quantity: 1,
            unitPricePaise: 38_000,
            discountPaise: 0,
            gstPercent: 12,
            gstPaise: Math.round(38_000 * 0.12),
            totalPaise: lineTotal,
          }],
          discountPaise: 0,
          gstPaise: Math.round(38_000 * 0.12),
          totalPaise: lineTotal,
          payments: [{ mode: "Cash", amountPaise: lineTotal }],
          paidPaise: lineTotal,
          duePaise: 0,
          status: "Paid",
          isDemo: true,
        }],
        { session },
      );
      creamBatch.quantity -= 1;
      await creamBatch.save({ session });
      stage = "recording sample invoice stock movement";
      await StockMovementModel.create(
        [{
          medicineId: cream._id,
          batchId: creamBatch._id,
          type: "sale",
          quantityChange: -1,
          referenceId: bill._id,
          isDemo: true,
        }],
        { session },
      );
      stage = "marking sample data as loaded";
      await DemoSeedModel.create([{ key: "starter-v1", seededAt: new Date() }], { session });
    });
    logger.info("Loaded synthetic SkinVeda demo records for the empty clinic workspace");
  } catch (error) {
    const errorCode =
      typeof error === "object" && error !== null && "code" in error && typeof error.code === "number"
        ? error.code
        : undefined;
    const duplicateKeyFields =
      typeof error === "object" &&
      error !== null &&
      "keyPattern" in error &&
      typeof error.keyPattern === "object" &&
      error.keyPattern !== null
        ? Object.keys(error.keyPattern)
        : undefined;
    const safeMessage = error instanceof Error
      ? error.message
          .replace(/mongodb(?:\+srv)?:\/\/[^\s"'`]+/gi, "[database address redacted]")
          .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email redacted]")
          .replace(/\b\d{8,}\b/g, "[number redacted]")
          .slice(0, 240)
      : undefined;
    logger.error(
      {
        stage,
        errorName: error instanceof Error ? error.name : "UnknownError",
        ...(errorCode === undefined ? {} : { errorCode }),
        ...(duplicateKeyFields ? { duplicateKeyFields } : {}),
        ...(safeMessage ? { safeMessage } : {}),
      },
      "Synthetic demo data could not be initialized",
    );
    throw error;
  } finally {
    await session.endSession();
  }
}
