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
  ReturnModel,
  StockMovementModel,
  SupplierModel,
  TemplateModel,
} from "../modules";
import { addDays, clinicDate, financialYear, nextSequence } from "./clinic-utils";
import { purchaseReturnCredit } from "./purchase-return-credit";
import { logger } from "./logger";

const seedKey = "bulk-demo-v2";

const demoSettings = {
  key: "primary",
  clinic: {
    name: "SkinVeda Demo Clinic",
    address: "Sample Road, Demo City",
    phone: "DEMO-PHONE-CLINIC",
    gstin: "DEMO-GSTIN-CLINIC",
    drugLicenceNumber: "DEMO-LICENCE-CLINIC",
  },
  doctor: {
    name: "Dr. Ananya Rao (Demo)",
    qualification: "MBBS, MD Dermatology",
    registrationNumber: "DEMO-REG-001",
  },
  hours: { open: "10:00", close: "19:00" },
  slotMinutes: 30,
  weeklyOff: [0],
  holidays: [],
  services: [
    { id: "demo-consultation", name: "Dermatology consultation", feePaise: 60000, gstPercent: 0, active: true },
    { id: "demo-follow-up", name: "Follow-up consultation", feePaise: 35000, gstPercent: 0, active: true },
    { id: "demo-peel", name: "Chemical peel session", feePaise: 250000, gstPercent: 18, active: true },
    { id: "demo-laser", name: "Laser hair reduction", feePaise: 400000, gstPercent: 18, active: true },
    { id: "demo-hair", name: "Hair and scalp assessment", feePaise: 90000, gstPercent: 0, active: true },
  ],
  printPreferences: { prescriptionPaper: "A4" as const },
};

const firstNames = [
  "Asha", "Kabir", "Nisha", "Arjun", "Mira", "Dev",
  "Ishita", "Rohan", "Anaya", "Vihaan", "Leela", "Neel",
];
const lastNames = [
  "Mehta", "Shah", "Rao", "Iyer", "Sen", "Patel",
  "Nair", "Kapoor", "Desai", "Malhotra", "Joshi", "Kulkarni",
];
const skinTypes = ["Combination", "Oily", "Dry", "Sensitive", "Normal"] as const;
const allergySets = [
  [],
  ["Fragrance sensitivity"],
  ["Nickel"],
  ["Pollen"],
  ["Penicillin"],
] as const;
const referralSources = ["Website", "Walk-in", "Returning patient", "Clinic referral"] as const;
const appointmentTypes = ["New consultation", "Follow-up", "Procedure", "Laser session"] as const;
const appointmentSlots = [
  "09:00", "09:30", "10:00", "10:30", "11:00", "11:30",
  "12:00", "13:00", "13:30", "14:00", "14:30", "15:00",
];
const paymentModes = ["UPI", "Card", "Cash"] as const;

const medicineCatalog = [
  { name: "Azelaic Acid 10% Cream", genericName: "Azelaic acid", manufacturer: "Sample Dermatology Labs", category: "cream" as const, unit: "tube", packSize: 1, hsn: "300490", gstPercent: 12, schedule: "none" as const, rack: "A-01", reorderLevel: 8, purchaseRatePaise: 22000, mrpPaise: 42000, sellingPricePaise: 38000 },
  { name: "Mineral Sunscreen SPF 50", genericName: "Zinc oxide sunscreen", manufacturer: "SunCare Demo Labs", category: "lotion" as const, unit: "bottle", packSize: 1, hsn: "330499", gstPercent: 18, schedule: "none" as const, rack: "A-02", reorderLevel: 10, purchaseRatePaise: 18000, mrpPaise: 36000, sellingPricePaise: 32000 },
  { name: "Niacinamide 5% Serum", genericName: "Niacinamide", manufacturer: "Sample Dermatology Labs", category: "serum" as const, unit: "bottle", packSize: 1, hsn: "330499", gstPercent: 18, schedule: "none" as const, rack: "A-03", reorderLevel: 7, purchaseRatePaise: 26000, mrpPaise: 52000, sellingPricePaise: 46000 },
  { name: "Ketoconazole 2% Shampoo", genericName: "Ketoconazole", manufacturer: "HairCare Demo Labs", category: "shampoo" as const, unit: "bottle", packSize: 1, hsn: "300490", gstPercent: 12, schedule: "H" as const, rack: "B-01", reorderLevel: 6, purchaseRatePaise: 24000, mrpPaise: 48000, sellingPricePaise: 42000 },
  { name: "Vitamin C 10% Serum", genericName: "Ascorbic acid", manufacturer: "Sample Dermatology Labs", category: "serum" as const, unit: "bottle", packSize: 1, hsn: "330499", gstPercent: 18, schedule: "none" as const, rack: "A-04", reorderLevel: 5, purchaseRatePaise: 30000, mrpPaise: 62000, sellingPricePaise: 55000 },
  { name: "Gentle Foaming Cleanser", genericName: "Mild syndet cleanser", manufacturer: "Everyday Skin Demo Labs", category: "other" as const, unit: "bottle", packSize: 1, hsn: "340130", gstPercent: 18, schedule: "none" as const, rack: "C-01", reorderLevel: 8, purchaseRatePaise: 16000, mrpPaise: 34000, sellingPricePaise: 30000 },
  { name: "Hyaluronic Acid Serum", genericName: "Sodium hyaluronate", manufacturer: "Sample Dermatology Labs", category: "serum" as const, unit: "bottle", packSize: 1, hsn: "330499", gstPercent: 18, schedule: "none" as const, rack: "A-05", reorderLevel: 5, purchaseRatePaise: 28000, mrpPaise: 58000, sellingPricePaise: 51000 },
  { name: "Biotin 5 mg Tablets", genericName: "Biotin", manufacturer: "Wellness Demo Labs", category: "tablet" as const, unit: "strip", packSize: 10, hsn: "300450", gstPercent: 12, schedule: "none" as const, rack: "D-01", reorderLevel: 10, purchaseRatePaise: 9000, mrpPaise: 18000, sellingPricePaise: 15000 },
  { name: "Ceramide Barrier Cream", genericName: "Ceramide complex", manufacturer: "Everyday Skin Demo Labs", category: "cream" as const, unit: "tube", packSize: 1, hsn: "330499", gstPercent: 18, schedule: "none" as const, rack: "A-06", reorderLevel: 6, purchaseRatePaise: 25000, mrpPaise: 50000, sellingPricePaise: 44000 },
  { name: "Scalp Soothing Lotion", genericName: "Scalp care lotion", manufacturer: "HairCare Demo Labs", category: "lotion" as const, unit: "bottle", packSize: 1, hsn: "330499", gstPercent: 18, schedule: "none" as const, rack: "B-02", reorderLevel: 8, purchaseRatePaise: 20000, mrpPaise: 42000, sellingPricePaise: 37000 },
] as const;

const supplierProfiles = [
  ["Lotus Derma Distributors", "Riya Khanna"],
  ["Aster Clinic Supplies", "Karan Shah"],
  ["Cedar Health Wholesale", "Maya Nair"],
  ["Bluebell Medical Trade", "Aarav Desai"],
  ["Evergreen Pharma Supply", "Tara Mehta"],
] as const;

const visitNotes = [
  "Synthetic demo visit for a skin-care review.",
  "Synthetic demo visit for an initial consultation.",
  "Synthetic demo visit for a procedure follow-up.",
  "Synthetic demo visit for a laser session.",
] as const;

export async function seedDemoDataIfEmpty(): Promise<void> {
  if (await DemoSeedModel.exists({ key: seedKey })) return;

  const session = await mongoose.startSession();
  let stage = "starting the demo-data transaction";
  let seeded = false;

  try {
    await session.withTransaction(async () => {
      stage = "checking the demo-data marker";
      if (await DemoSeedModel.exists({ key: seedKey }).session(session)) return;

      stage = "checking for existing clinic records";
      const recordModels = [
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
      for (const model of recordModels) {
        if (await model.exists({}).session(session)) {
          logger.info("Skipped synthetic demo records because clinic data already exists");
          return;
        }
      }
      stage = "setting demo clinic defaults";
      const { key, ...settingsFields } = demoSettings;
      await ClinicSettingsModel.updateOne(
        { key },
        { $set: settingsFields, $setOnInsert: { key } },
        { upsert: true, setDefaultsOnInsert: true, session },
      );

      const settings = await ClinicSettingsModel.findOne({ key: "primary" }).session(session);
      if (!settings) throw new Error("Clinic settings must exist before demo data can be loaded.");

      const today = clinicDate();
      stage = "creating synthetic patients";
      const patientInputs = [];
      for (let index = 0; index < 36; index += 1) {
        const firstName = firstNames[index % firstNames.length]!;
        const lastNameOffset = (Math.floor(index / firstNames.length) * 4 + index % firstNames.length) % lastNames.length;
        const sequence = await nextSequence("patient", session);
        const allergies = allergySets[index % allergySets.length]!;
        patientInputs.push({
          patientId: `SV-${String(sequence).padStart(4, "0")}`,
          name: `${firstName} ${lastNames[lastNameOffset]!}`,
          phone: `DEMO-PHONE-${String(index + 1).padStart(4, "0")}`,
          email: `patient${String(index + 1).padStart(3, "0")}@example.invalid`,
          gender: (["Female", "Male", "Female", "Other"] as const)[index % 4],
          age: 21 + ((index * 7) % 43),
          address: `Sample ${["Park", "Garden", "Heights", "Colony"][index % 4]}, Demo City`,
          bloodGroup: (["O+", "B+", "A+", "AB+", ""] as const)[index % 5],
          allergies: [...allergies],
          medicalHistory: index % 3 === 0 ? "Synthetic demo history for workflow review." : "",
          currentMedicines: index % 4 === 0 ? "Demo entry · review before clinical use." : "",
          skinType: skinTypes[index % skinTypes.length],
          referralSource: referralSources[index % referralSources.length],
          notes: "Synthetic demo profile; no real patient data.",
          archived: index === 34,
          isDemo: true,
        });
      }
      const patients = await PatientModel.create(patientInputs, { session, ordered: true });

      stage = "creating synthetic appointments";
      const appointmentOffsets = [
        ...Array.from({ length: 24 }, (_, index) => index - 24),
        ...Array.from({ length: 8 }, () => 0),
        ...Array.from({ length: 20 }, (_, index) => index + 1),
      ];
      const todayStatuses = ["Waiting", "In consultation", "Booked", "Completed", "Booked", "Waiting", "Completed", "No-show"] as const;
      const slotsUsedByDate = new Map<string, number>();
      const appointmentInputs = appointmentOffsets.map((offset, index) => {
        const date = addDays(today, offset);
        const isWalkIn = index % 8 === 0;
        const usedSlots = slotsUsedByDate.get(date) ?? 0;
        const slot = isWalkIn ? null : appointmentSlots[usedSlots % appointmentSlots.length]!;
        if (!isWalkIn) slotsUsedByDate.set(date, usedSlots + 1);
        const status =
          offset < 0
            ? (index % 10 === 0 ? "No-show" : index % 13 === 0 ? "Cancelled" : "Completed")
            : offset === 0
              ? todayStatuses[index - 24]!
              : index % 11 === 0 ? "Cancelled" : "Booked";
        return {
          patientId: patients[index % patients.length]!._id,
          date,
          slot,
          scheduledSlot: slot,
          token: `${isWalkIn ? "W" : "A"}-${String(index + 1).padStart(3, "0")}`,
          type: appointmentTypes[index % appointmentTypes.length]!,
          status,
          note: visitNotes[index % visitNotes.length]!,
          isWalkIn,
          isDemo: true,
        };
      });
      const appointments = await AppointmentModel.create(appointmentInputs, { session, ordered: true });

      stage = "creating synthetic medicine records";
      const medicineInputs = medicineCatalog.map(({
        purchaseRatePaise: _purchaseRatePaise,
        mrpPaise: _mrpPaise,
        sellingPricePaise: _sellingPricePaise,
        ...medicine
      }) => ({ ...medicine, active: true, isDemo: true }));
      const medicines = await MedicineModel.create(medicineInputs, { session, ordered: true });

      stage = "creating synthetic suppliers";
      const suppliers = await SupplierModel.create(
        supplierProfiles.map(([name, contactPerson], index) => ({
          name,
          contactPerson,
          phone: `DEMO-SUPPLIER-${String(index + 1).padStart(2, "0")}`,
          gstin: `DEMO-GSTIN-${String(index + 1).padStart(2, "0")}`,
          drugLicence: `DEMO-LICENCE-${String(index + 1).padStart(2, "0")}`,
          address: `Sample Trade Centre ${index + 1}, Demo City`,
          isDemo: true,
        })),
        { session, ordered: true },
      );

      stage = "creating synthetic inventory batches";
      const batchSources: Array<{
        medicineIndex: number;
        purchaseQuantity: number;
        purchaseRatePaise: number;
        mrpPaise: number;
        sellingPricePaise: number;
      }> = [];
      const batchInputs = [];
      for (let medicineIndex = 0; medicineIndex < medicines.length; medicineIndex += 1) {
        const catalog = medicineCatalog[medicineIndex]!;
        for (let batchIndex = 0; batchIndex < 2; batchIndex += 1) {
          const purchaseQuantity =
            medicineIndex === 9
              ? (batchIndex === 0 ? 6 : 0)
              : batchIndex === 0 ? 18 + ((medicineIndex * 7) % 15) : 8 + ((medicineIndex * 3) % 10);
          const expiryDays = batchIndex === 0
            ? [22, 35, 48, 62, 75, 90, 120, 45, 80, 55][medicineIndex]!
            : 300 + medicineIndex * 17;
          batchInputs.push({
            medicineId: medicines[medicineIndex]!._id,
            batchNo: `DEMO-${String(medicineIndex + 1).padStart(2, "0")}-${batchIndex + 1}`,
            expiry: addDays(today, expiryDays),
            quantity: purchaseQuantity,
            purchaseRatePaise: catalog.purchaseRatePaise,
            mrpPaise: catalog.mrpPaise,
            sellingPricePaise: catalog.sellingPricePaise,
            isDemo: true,
          });
          batchSources.push({
            medicineIndex,
            purchaseQuantity,
            purchaseRatePaise: catalog.purchaseRatePaise,
            mrpPaise: catalog.mrpPaise,
            sellingPricePaise: catalog.sellingPricePaise,
          });
        }
      }
      const batchDocuments = await BatchModel.create(batchInputs, { session, ordered: true });
      const batchRecords = batchDocuments.map((document, index) => ({
        document,
        ...batchSources[index]!,
      }));

      stage = "creating synthetic purchase and stock history";
      const groupedBatches = new Map<number, typeof batchRecords>();
      for (const batch of batchRecords) {
        if (batch.purchaseQuantity === 0) continue;
        const supplierIndex = batch.medicineIndex % suppliers.length;
        const group = groupedBatches.get(supplierIndex) ?? [];
        group.push(batch);
        groupedBatches.set(supplierIndex, group);
      }
      const purchaseDetails: Array<{
        document: InstanceType<typeof PurchaseModel>;
        batches: typeof batchRecords;
      }> = [];
      const purchaseMovements = [];
      for (const [supplierIndex, batches] of groupedBatches.entries()) {
        const date = addDays(today, -[42, 34, 26, 18, 9][supplierIndex % 5]!);
        const items = batches.map((batch) => {
          const medicine = medicines[batch.medicineIndex]!;
          const gross = batch.purchaseRatePaise * batch.purchaseQuantity;
          const gstPercent = medicineCatalog[batch.medicineIndex]!.gstPercent;
          return {
            medicineId: medicine._id,
            batchNo: batch.document.batchNo,
            expiry: batch.document.expiry,
            quantity: batch.purchaseQuantity,
            freeQuantity: 0,
            purchaseRatePaise: batch.purchaseRatePaise,
            mrpPaise: batch.mrpPaise,
            sellingPricePaise: batch.sellingPricePaise,
            discountPaise: 0,
            gstPercent,
            totalPaise: gross + Math.round(gross * gstPercent / 100),
          };
        });
        const subtotalPaise = batches.reduce((total, batch) => total + batch.purchaseRatePaise * batch.purchaseQuantity, 0);
        const gstPaise = items.reduce((total, item) =>
          total + Math.round(item.purchaseRatePaise * item.quantity * item.gstPercent / 100), 0);
        const totalPaise = subtotalPaise + gstPaise;
        const paidRatio = [1, 0.65, 0, 0.8, 1][supplierIndex % 5]!;
        const paidPaise = Math.floor(totalPaise * paidRatio);
        const [purchase] = await PurchaseModel.create(
          [{
            supplierId: suppliers[supplierIndex]!._id,
            invoiceNo: `DEMO-PUR-${String(supplierIndex + 1).padStart(4, "0")}`,
            date,
            items,
            subtotalPaise,
            discountPaise: 0,
            gstPaise,
            totalPaise,
            payments: paidPaise > 0
              ? [{ mode: paymentModes[supplierIndex % paymentModes.length]!, amountPaise: paidPaise, paidAt: new Date(`${date}T12:00:00+05:30`) }]
              : [],
            status: paidPaise >= totalPaise ? "Paid" : paidPaise > 0 ? "Partial" : "Unpaid",
            isDemo: true,
          }],
          { session },
        );
        if (!purchase) throw new Error("A demo purchase could not be created.");
        purchaseDetails.push({ document: purchase, batches });
        for (const batch of batches) {
          purchaseMovements.push({
            medicineId: medicines[batch.medicineIndex]!._id,
            batchId: batch.document._id,
            type: "purchase" as const,
            quantityChange: batch.purchaseQuantity,
            referenceId: purchase._id,
            isDemo: true,
          });
        }
      }
      if (purchaseMovements.length) {
        await StockMovementModel.create(purchaseMovements, { session, ordered: true });
      }

      stage = "creating a synthetic purchase return";
      const purchaseReturnTarget = purchaseDetails.find((purchase) =>
        purchase.batches.some((batch) => batch.document.quantity > 1),
      );
      if (purchaseReturnTarget) {
        const returnedBatch = purchaseReturnTarget.batches.find((batch) => batch.document.quantity > 1)!;
        const purchaseItems = purchaseReturnTarget.document.items as unknown as Array<{
          medicineId: mongoose.Types.ObjectId;
          batchNo: string;
          quantity: number;
          freeQuantity: number;
          totalPaise: number;
        }>;
        const purchaseLine = purchaseItems.find((item) =>
          String(item.medicineId) === String(returnedBatch.document.medicineId) &&
          item.batchNo === returnedBatch.document.batchNo,
        );
        if (purchaseLine) {
          const purchasedQuantity = purchaseLine.quantity + purchaseLine.freeQuantity;
          const amountPaise = purchaseReturnCredit(purchaseLine.totalPaise, purchasedQuantity, 0, 0, 1);
          returnedBatch.document.quantity -= 1;
          await returnedBatch.document.save({ session });
          await ReturnModel.create(
            [{
              type: "purchase",
              referenceId: purchaseReturnTarget.document._id,
              items: [{ batchId: returnedBatch.document._id, quantity: 1, amountPaise }],
              amountPaise,
              reason: "Synthetic demo supplier return.",
              isDemo: true,
            }],
            { session },
          );
          await StockMovementModel.create(
            [{
              medicineId: returnedBatch.document.medicineId,
              batchId: returnedBatch.document._id,
              type: "purchase_return",
              quantityChange: -1,
              referenceId: purchaseReturnTarget.document._id,
              reason: "Synthetic demo supplier return.",
              isDemo: true,
            }],
            { session },
          );
          const totalReturned = amountPaise;
          const adjustedTotal = Math.max(0, purchaseReturnTarget.document.totalPaise - totalReturned);
          const purchasePayments = purchaseReturnTarget.document.payments as unknown as Array<{ amountPaise: number }>;
          const amountPaid = purchasePayments.reduce((total, payment) => total + payment.amountPaise, 0);
          purchaseReturnTarget.document.status =
            amountPaid >= adjustedTotal ? "Paid" : amountPaid > 0 ? "Partial" : "Unpaid";
          await purchaseReturnTarget.document.save({ session });
        }
      }

      stage = "creating synthetic prescriptions and templates";
      const prescriptionAppointments = appointments.filter((appointment) =>
        appointment.status === "Completed" || appointment.status === "In consultation",
      );
      const prescriptionInputs = [];
      for (let index = 0; index < 28; index += 1) {
        const appointment = prescriptionAppointments[index % prescriptionAppointments.length]!;
        const patient = patients.find((candidate) => String(candidate._id) === String(appointment.patientId));
        const medicineIndex = index % medicines.length;
        const medicine = medicines[medicineIndex]!;
        const complaints = [
          "Synthetic demo entry · uneven skin tone",
          "Synthetic demo entry · routine skin review",
          "Synthetic demo entry · scalp care follow-up",
          "Synthetic demo entry · dry skin review",
        ] as const;
        prescriptionInputs.push({
          patientId: patient!._id,
          appointmentId: appointment._id,
          complaints: complaints[index % complaints.length]!,
          findings: "Synthetic demo notes only; not clinical guidance.",
          diagnosis: ["Demo acne follow-up", "Demo skin review", "Demo scalp review", "Demo hydration review"][index % 4]!,
          vitals: { demoOnly: true },
          procedures: index % 5 === 0 ? "Sample procedure entry" : "",
          investigations: "",
          advice: "Synthetic demo prescription for interface testing only.",
          followUpDate: addDays(appointment.date, 14 + (index % 10)),
          items: [{
            medicineId: medicine._id,
            medicineName: medicine.name,
            dose: medicine.category === "tablet" ? "Sample dose" : "Apply as directed in this demo",
            frequency: index % 2 === 0 ? "Once daily" : "As recorded in demo",
            timing: index % 2 === 0 ? "Evening" : "After consultation",
            duration: `${7 + (index % 3) * 7} days`,
            quantity: 1 + (index % 3),
            instructions: "DEMO ONLY · verify before any clinical use.",
          }],
          version: 1,
          previousId: null,
          billingRevision: 0,
          createdLocalDate: appointment.date,
          isDemo: true,
        });
      }
      const prescriptions = await PrescriptionModel.create(prescriptionInputs, { session, ordered: true });
      const templateInputs = [0, 1, 2, 3].map((index) => {
        const medicine = medicines[index]!;
        return {
          name: ["Acne review template", "Hydration follow-up", "Scalp care review", "Sun-care routine"][index]!,
          diagnosis: ["Demo acne follow-up", "Demo skin review", "Demo scalp review", "Demo sun-care review"][index]!,
          advice: "Synthetic demo template; review before clinical use.",
          items: [{
            medicineId: medicine._id,
            medicineName: medicine.name,
            dose: "Demo instruction",
            frequency: "Once daily",
            timing: "As recorded",
            duration: "14 days",
            quantity: 1,
            instructions: "DEMO ONLY",
          }],
          isDemo: true,
        };
      });
      await TemplateModel.create(templateInputs, { session, ordered: true });

      stage = "creating synthetic invoices and sale history";
      const billInputs = [];
      for (let index = 0; index < 36; index += 1) {
        const date = addDays(today, -((index * 3) % 60));
        const prescription = index < prescriptions.length ? prescriptions[index]! : null;
        const patient = prescription
          ? patients.find((candidate) => String(candidate._id) === String(prescription.patientId))!
          : patients[index % patients.length]!;
        const service = settings.services[index % settings.services.length]!;
        const serviceGstPaise = Math.round(service.feePaise * service.gstPercent / 100);
        const lines: Array<{
          type: "medicine" | "service";
          medicineId?: mongoose.Types.ObjectId;
          batchId?: mongoose.Types.ObjectId;
          serviceId?: string;
          name: string;
          quantity: number;
          unitPricePaise: number;
          discountPaise: number;
          gstPercent: number;
          gstPaise: number;
          totalPaise: number;
        }> = [{
          type: "service",
          serviceId: service.id,
          name: service.name,
          quantity: 1,
          unitPricePaise: service.feePaise,
          discountPaise: 0,
          gstPercent: service.gstPercent,
          gstPaise: serviceGstPaise,
          totalPaise: service.feePaise + serviceGstPaise,
        }];

        if (index % 4 !== 0) {
          const medicineIndex = (index * 3 + 1) % medicines.length;
          const quantity = index % 9 === 0 ? 2 : 1;
          const batch = batchRecords.find((candidate) =>
            candidate.medicineIndex === medicineIndex &&
            candidate.document.expiry >= today &&
            candidate.document.quantity >= quantity,
          );
          if (batch) {
            const medicine = medicines[medicineIndex]!;
            const catalog = medicineCatalog[medicineIndex]!;
            const gross = batch.sellingPricePaise * quantity;
            const gstPaise = Math.round(gross * catalog.gstPercent / 100);
            batch.document.quantity -= quantity;
            lines.push({
              type: "medicine",
              medicineId: medicine._id,
              batchId: batch.document._id,
              name: medicine.name,
              quantity,
              unitPricePaise: batch.sellingPricePaise,
              discountPaise: 0,
              gstPercent: catalog.gstPercent,
              gstPaise,
              totalPaise: gross + gstPaise,
            });
          }
        }

        const totalPaise = lines.reduce((total, line) => total + line.totalPaise, 0);
        const paymentRatio = index % 9 === 0 ? 0 : index % 6 === 0 ? 0.55 : 1;
        const paidPaise = Math.floor(totalPaise * paymentRatio);
        const year = financialYear(date);
        const invoiceSequence = await nextSequence(`invoice:${year}`, session);
        billInputs.push({
          invoiceNo: `SV/${year}/${String(invoiceSequence).padStart(4, "0")}`,
          financialYear: year,
          patientId: patient._id,
          walkInName: "",
          prescriptionId: prescription?._id ?? null,
          date,
          lines,
          discountPaise: 0,
          gstPaise: lines.reduce((total, line) => total + line.gstPaise, 0),
          totalPaise,
          payments: paidPaise > 0
            ? [{ mode: paymentModes[index % paymentModes.length]!, amountPaise: paidPaise, paidAt: new Date(`${date}T12:00:00+05:30`) }]
            : [],
          paidPaise,
          duePaise: totalPaise - paidPaise,
          status: paidPaise === totalPaise ? "Paid" : paidPaise > 0 ? "Partial" : "Due",
          cancelledAt: null,
          cancelReason: "",
          isDemo: true,
        });
      }
      const bills = await BillModel.create(billInputs, { session, ordered: true });
      const saleMovements = [];
      for (const bill of bills) {
        for (const line of bill.lines as unknown as Array<{
          type: string;
          medicineId?: mongoose.Types.ObjectId | null;
          batchId?: mongoose.Types.ObjectId | null;
          quantity: number;
        }>) {
          if (line.type !== "medicine" || !line.medicineId || !line.batchId) continue;
          saleMovements.push({
            medicineId: line.medicineId,
            batchId: line.batchId,
            type: "sale" as const,
            quantityChange: -line.quantity,
            referenceId: bill._id,
            isDemo: true,
          });
        }
      }
      if (saleMovements.length) {
        await StockMovementModel.create(saleMovements, { session, ordered: true });
      }

      stage = "creating a synthetic sale return";
      const returnBill = bills.find((bill) =>
        bill.status === "Paid" &&
        (bill.lines as unknown as Array<{ type: string; batchId?: mongoose.Types.ObjectId | null; quantity: number; totalPaise: number }>)
          .some((line) => line.type === "medicine" && line.batchId && line.quantity > 0),
      );
      if (returnBill) {
        const returnLine = (returnBill.lines as unknown as Array<{
          type: string;
          medicineId?: mongoose.Types.ObjectId | null;
          batchId?: mongoose.Types.ObjectId | null;
          quantity: number;
          totalPaise: number;
        }>).find((line) => line.type === "medicine" && line.batchId && line.quantity > 0)!;
        const batch = batchRecords.find((record) => String(record.document._id) === String(returnLine.batchId));
        if (batch && returnLine.medicineId) {
          const amountPaise = purchaseReturnCredit(returnLine.totalPaise, returnLine.quantity, 0, 0, 1);
          batch.document.quantity += 1;
          await batch.document.save({ session });
          await ReturnModel.create(
            [{
              type: "sale",
              referenceId: returnBill._id,
              items: [{ batchId: batch.document._id, quantity: 1, amountPaise }],
              amountPaise,
              reason: "Synthetic demo patient return.",
              isDemo: true,
            }],
            { session },
          );
          await StockMovementModel.create(
            [{
              medicineId: returnLine.medicineId,
              batchId: batch.document._id,
              type: "sale_return",
              quantityChange: 1,
              referenceId: returnBill._id,
              reason: "Synthetic demo patient return.",
              isDemo: true,
            }],
            { session },
          );
          returnBill.duePaise = Math.max(0, returnBill.totalPaise - returnBill.paidPaise - amountPaise);
          if (amountPaise >= returnBill.totalPaise) returnBill.status = "Returned";
          else if (returnBill.duePaise === 0) returnBill.status = "Paid";
          else returnBill.status = returnBill.paidPaise > 0 ? "Partial" : "Due";
          await returnBill.save({ session });
        }
      }

      stage = "saving inventory balances and seed marker";
      for (const batch of batchRecords) {
        await batch.document.save({ session });
      }
      await DemoSeedModel.create([{ key: seedKey, seededAt: new Date() }], { session });
      seeded = true;
    });

    if (seeded) {
      logger.info({
        patients: 36,
        appointments: 52,
        prescriptions: 28,
        templates: 4,
        medicines: 10,
        batches: 20,
        suppliers: 5,
        purchases: 5,
        invoices: 36,
      }, "Loaded synthetic SkinVeda demo workspace records");
    }
  } catch (error) {
    const errorCode =
      typeof error === "object" && error !== null && "code" in error && typeof error.code === "number"
        ? error.code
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
        ...(safeMessage ? { safeMessage } : {}),
      },
      "Synthetic demo data could not be initialized",
    );
    throw error;
  } finally {
    await session.endSession();
  }
}
