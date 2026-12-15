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

const previousSeedKey = "bulk-demo-v2";
const expandedSeedKey = "bulk-demo-v3";

const extraFirstNames = [
  "Ira", "Samar", "Tara", "Zoya", "Manav", "Reva",
  "Aditi", "Yash", "Sana", "Veer", "Kiara", "Om",
] as const;
const extraLastNames = [
  "Arora", "Bose", "Chopra", "Dutta", "Ghosh", "Menon",
  "Bansal", "Khan", "Reddy", "Sethi", "Thakur", "Verma",
] as const;
const extraMedicineCatalog = [
  { name: "Barrier Repair Balm", genericName: "Ceramide moisturizer", category: "cream", unit: "jar", packSize: 1, manufacturer: "Asterion Labs", schedule: "none", gstPercent: 12, purchaseRatePaise: 16800, mrpPaise: 34000, sellingPricePaise: 31000 },
  { name: "Gentle Scalp Cleanser", genericName: "Scalp cleanser", category: "shampoo", unit: "bottle", packSize: 1, manufacturer: "Blue Cedar Pharma", schedule: "none", gstPercent: 12, purchaseRatePaise: 14200, mrpPaise: 29000, sellingPricePaise: 26000 },
  { name: "Peptide Hydration Serum", genericName: "Peptide serum", category: "serum", unit: "bottle", packSize: 1, manufacturer: "Citrine Dermatology", schedule: "none", gstPercent: 12, purchaseRatePaise: 26500, mrpPaise: 52000, sellingPricePaise: 48000 },
  { name: "Daily Shield SPF 30", genericName: "Broad-spectrum sunscreen", category: "cream", unit: "tube", packSize: 1, manufacturer: "Dewdrop Health", schedule: "none", gstPercent: 12, purchaseRatePaise: 18800, mrpPaise: 39000, sellingPricePaise: 35000 },
  { name: "Calm Skin Body Lotion", genericName: "Soothing body lotion", category: "lotion", unit: "bottle", packSize: 1, manufacturer: "Elm Grove Labs", schedule: "none", gstPercent: 12, purchaseRatePaise: 15600, mrpPaise: 32000, sellingPricePaise: 28500 },
  { name: "Nourishing Hair Tonic", genericName: "Scalp tonic", category: "other", unit: "bottle", packSize: 1, manufacturer: "Fernwell Pharma", schedule: "none", gstPercent: 12, purchaseRatePaise: 21400, mrpPaise: 44000, sellingPricePaise: 40500 },
] as const;
const extraSupplierProfiles = [
  ["Citrine Medical Distributors", "Neha Kapoor"],
  ["Mango Tree Derma Supply", "Rohan Das"],
  ["Pioneer Clinic Essentials", "Meera Shah"],
  ["Saffron Pharma Wholesale", "Kunal Iyer"],
] as const;
const extraPaymentModes = ["Cash", "UPI", "Card"] as const;
/**
 * Adds one extra synthetic wave only to the Development database, after the
 * original demo workspace has already been seeded. It never clears or edits
 * existing patients, appointments, or clinic settings.
 */
export async function seedExpandedDemoDataIfMissing(): Promise<void> {
  if (process.env.NODE_ENV !== "development") return;
  if (await DemoSeedModel.exists({ key: expandedSeedKey })) return;

  const session = await mongoose.startSession();
  let seeded = false;
  let stage = "starting the expanded demo-data transaction";
  try {
    await session.withTransaction(async () => {
      if (await DemoSeedModel.exists({ key: expandedSeedKey }).session(session)) return;
      if (!(await DemoSeedModel.exists({ key: previousSeedKey }).session(session))) return;

      const today = clinicDate();
      const settings = await ClinicSettingsModel.findOne({ key: "primary" }).session(session);
      if (!settings) throw new Error("Clinic settings must exist before the extra demo data can be loaded.");
      if (!Array.isArray(settings.services) || settings.services.length === 0) {
        throw new Error("Add at least one clinic service before loading the extra demo invoices.");
      }

      stage = "creating additional synthetic patients";
      const patientInputs = [];
      for (let index = 0; index < 48; index += 1) {
        const firstName = extraFirstNames[index % extraFirstNames.length]!;
        const lastOffset = (Math.floor(index / extraFirstNames.length) * 3 + index % extraFirstNames.length) % extraLastNames.length;
        const sequence = await nextSequence("patient", session);
        patientInputs.push({
          patientId: `SV-${String(sequence).padStart(4, "0")}`,
          name: `${firstName} ${extraLastNames[lastOffset]!}`,
          phone: `DEMO-PHONE-PLUS-${String(index + 1).padStart(4, "0")}`,
          email: `extra-patient-${String(index + 1).padStart(3, "0")}@example.invalid`,
          gender: (["Female", "Male", "Female", "Other"] as const)[index % 4],
          age: 19 + ((index * 5) % 58),
          address: `Sample ${["Lakeview", "Orchard", "Riverside", "Hilltop"][index % 4]}, Sample City`,
          bloodGroup: (["O+", "B+", "A+", "AB+", ""] as const)[index % 5],
          allergies: index % 7 === 0 ? ["Synthetic sample · fragrance"] : [],
          medicalHistory: index % 4 === 0 ? "Synthetic sample history for workflow review." : "",
          currentMedicines: index % 5 === 0 ? "Sample entry · review before clinical use." : "",
          skinType: (["Oily", "Dry", "Combination", "Sensitive", "Normal"] as const)[index % 5],
          referralSource: (["Website", "Friend", "Walk-in", "Social media", "Returning patient"] as const)[index % 5],
          notes: "Synthetic sample profile; no real patient data.",
          archived: index === 47,
          isDemo: true,
        });
      }
      const patients = await PatientModel.create(patientInputs, { session, ordered: true });
      const activePatients = patients.slice(0, -1);

      stage = "creating additional synthetic appointments";
      const appointmentOffsets = [
        ...Array.from({ length: 45 }, (_, index) => index - 45),
        ...Array.from({ length: 10 }, () => 0),
        ...Array.from({ length: 25 }, (_, index) => index + 1),
      ];
      const todayStatuses = ["Waiting", "In consultation", "Booked", "Completed", "Booked", "Waiting", "Completed", "No-show", "Booked", "In consultation"] as const;
      const [openHour, openMinute] = settings.hours.open.split(":").map(Number);
      const [closeHour, closeMinute] = settings.hours.close.split(":").map(Number);
      const slotDuration = Number(settings.slotMinutes);
      const openAt = openHour * 60 + openMinute;
      const closeAt = closeHour * 60 + closeMinute;
      if (!Number.isFinite(openAt) || !Number.isFinite(closeAt) || !Number.isFinite(slotDuration) || slotDuration < 5 || closeAt <= openAt) {
        throw new Error("Clinic hours and appointment duration must be valid before scheduling extra sample appointments.");
      }
      const availableSlots: string[] = [];
      for (let minute = openAt; minute + slotDuration <= closeAt; minute += slotDuration) {
        availableSlots.push(`${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`);
      }
      const dates = [...new Set(appointmentOffsets.map((offset) => addDays(today, offset)))];
      const existingAppointments = await AppointmentModel.find({
        date: { $in: dates },
        slot: { $type: "string" },
      }).select("date slot").session(session).lean();
      const reservedSlotsByDate = new Map<string, Set<string>>();
      for (const appointment of existingAppointments) {
        const reserved = reservedSlotsByDate.get(appointment.date) ?? new Set<string>();
        reserved.add(appointment.slot);
        reservedSlotsByDate.set(appointment.date, reserved);
      }
      const appointmentInputs = appointmentOffsets.map((offset, index) => {
        const date = addDays(today, offset);
        const reserved = reservedSlotsByDate.get(date) ?? new Set<string>();
        let isWalkIn = index % 9 === 0;
        let slot: string | null = null;
        if (!isWalkIn) {
          slot = availableSlots.find((candidate) => !reserved.has(candidate)) ?? null;
          if (slot) reserved.add(slot);
          else isWalkIn = true;
        }
        reservedSlotsByDate.set(date, reserved);
        const status =
          offset < 0
            ? (index % 12 === 0 ? "No-show" : index % 17 === 0 ? "Cancelled" : "Completed")
            : offset === 0
              ? todayStatuses[index - 45]!
              : index % 13 === 0 ? "Cancelled" : "Booked";
        return {
          patientId: activePatients[index % activePatients.length]!._id,
          date,
          slot,
          scheduledSlot: slot,
          token: `${isWalkIn ? "W" : "A"}-PLUS-${String(index + 1).padStart(3, "0")}`,
          type: (["New consultation", "Follow-up", "Procedure", "Laser session"] as const)[index % 4],
          status,
          note: ([
            "Sample skin-care consultation.",
            "Routine follow-up sample.",
            "Sample procedure review.",
            "Sample laser consultation.",
          ] as const)[index % 4],
          isWalkIn,
          isDemo: true,
        };
      });
      const appointments = await AppointmentModel.create(appointmentInputs, { session, ordered: true });

      stage = "creating additional synthetic medicines and batches";
      const medicines = await MedicineModel.create(
        extraMedicineCatalog.map(({ purchaseRatePaise: _purchase, mrpPaise: _mrp, sellingPricePaise: _selling, ...medicine }) => ({
          ...medicine,
          active: true,
          isDemo: true,
        })),
        { session, ordered: true },
      );
      const supplierInputs = extraSupplierProfiles.map(([name, contactPerson], index) => ({
        name,
        contactPerson,
        phone: `DEMO-SUPPLIER-PLUS-${String(index + 1).padStart(2, "0")}`,
        gstin: `DEMO-GSTIN-PLUS-${String(index + 1).padStart(2, "0")}`,
        drugLicence: `DEMO-LICENCE-PLUS-${String(index + 1).padStart(2, "0")}`,
        address: `Sample Trade Centre ${index + 11}, Sample City`,
        isDemo: true,
      }));
      const suppliers = await SupplierModel.create(supplierInputs, { session, ordered: true });
      const batchInputs = [];
      const batchSources: Array<{
        medicineIndex: number;
        purchaseQuantity: number;
        purchaseRatePaise: number;
        mrpPaise: number;
        sellingPricePaise: number;
      }> = [];
      for (let medicineIndex = 0; medicineIndex < medicines.length; medicineIndex += 1) {
        const catalog = extraMedicineCatalog[medicineIndex]!;
        for (let batchIndex = 0; batchIndex < 2; batchIndex += 1) {
          const purchaseQuantity = batchIndex === 0 ? 30 + medicineIndex * 2 : 18 + medicineIndex;
          batchInputs.push({
            medicineId: medicines[medicineIndex]!._id,
            batchNo: `PLUS-${String(medicineIndex + 1).padStart(2, "0")}-${batchIndex + 1}`,
            expiry: addDays(today, batchIndex === 0 ? 35 + medicineIndex * 9 : 340 + medicineIndex * 11),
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

      stage = "creating additional synthetic purchases and stock history";
      const purchaseDetails: Array<{
        document: InstanceType<typeof PurchaseModel>;
        batches: typeof batchRecords;
      }> = [];
      const purchaseMovements = [];
      for (let supplierIndex = 0; supplierIndex < suppliers.length; supplierIndex += 1) {
        const batches = batchRecords.filter((batch) => batch.medicineIndex % suppliers.length === supplierIndex);
        const date = addDays(today, -[4, 11, 19, 28][supplierIndex]!);
        const items = batches.map((batch) => {
          const catalog = extraMedicineCatalog[batch.medicineIndex]!;
          const gross = batch.purchaseRatePaise * batch.purchaseQuantity;
          const gstPaise = Math.round(gross * catalog.gstPercent / 100);
          return {
            medicineId: medicines[batch.medicineIndex]!._id,
            batchNo: batch.document.batchNo,
            expiry: batch.document.expiry,
            quantity: batch.purchaseQuantity,
            freeQuantity: 0,
            purchaseRatePaise: batch.purchaseRatePaise,
            mrpPaise: batch.mrpPaise,
            sellingPricePaise: batch.sellingPricePaise,
            discountPaise: 0,
            gstPercent: catalog.gstPercent,
            totalPaise: gross + gstPaise,
          };
        });
        const subtotalPaise = batches.reduce((total, batch) => total + batch.purchaseRatePaise * batch.purchaseQuantity, 0);
        const gstPaise = items.reduce((total, item) =>
          total + Math.round(item.purchaseRatePaise * item.quantity * item.gstPercent / 100), 0);
        const totalPaise = subtotalPaise + gstPaise;
        const paidPaise = Math.floor(totalPaise * [1, 0.6, 0, 0.8][supplierIndex]!);
        const [purchase] = await PurchaseModel.create(
          [{
            supplierId: suppliers[supplierIndex]!._id,
            invoiceNo: `EXP-PUR-${String(supplierIndex + 1).padStart(4, "0")}`,
            date,
            items,
            subtotalPaise,
            discountPaise: 0,
            gstPaise,
            totalPaise,
            payments: paidPaise > 0
              ? [{ mode: extraPaymentModes[supplierIndex % extraPaymentModes.length]!, amountPaise: paidPaise, paidAt: new Date(`${date}T12:00:00+05:30`) }]
              : [],
            status: paidPaise >= totalPaise ? "Paid" : paidPaise > 0 ? "Partial" : "Unpaid",
            isDemo: true,
          }],
          { session },
        );
        if (!purchase) throw new Error("An extra synthetic purchase could not be created.");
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
      await StockMovementModel.create(purchaseMovements, { session, ordered: true });

      stage = "creating additional synthetic purchase return";
      const purchaseReturnTarget = purchaseDetails[0]!;
      const returnedBatch = purchaseReturnTarget.batches[0]!;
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
      if (!purchaseLine || returnedBatch.document.quantity < 2) {
        throw new Error("The extra synthetic purchase return does not have enough stock.");
      }
      const purchaseReturnAmount = purchaseReturnCredit(
        purchaseLine.totalPaise,
        purchaseLine.quantity + purchaseLine.freeQuantity,
        0,
        0,
        1,
      );
      returnedBatch.document.quantity -= 1;
      await returnedBatch.document.save({ session });
      await ReturnModel.create(
        [{
          type: "purchase",
          referenceId: purchaseReturnTarget.document._id,
          items: [{ batchId: returnedBatch.document._id, quantity: 1, amountPaise: purchaseReturnAmount }],
          amountPaise: purchaseReturnAmount,
          reason: "Synthetic sample supplier return.",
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
          reason: "Synthetic sample supplier return.",
          isDemo: true,
        }],
        { session },
      );
      const paidOnPurchase = (purchaseReturnTarget.document.payments as unknown as Array<{ amountPaise: number }>)
        .reduce((total, payment) => total + payment.amountPaise, 0);
      purchaseReturnTarget.document.status =
        paidOnPurchase >= purchaseReturnTarget.document.totalPaise - purchaseReturnAmount
          ? "Paid"
          : paidOnPurchase > 0 ? "Partial" : "Unpaid";
      await purchaseReturnTarget.document.save({ session });

      stage = "creating additional synthetic prescriptions and templates";
      const eligibleAppointments = appointments.filter((appointment) =>
        appointment.status === "Completed" || appointment.status === "In consultation",
      );
      if (eligibleAppointments.length < 24) {
        throw new Error("The extra sample dataset needs more completed appointments for prescriptions.");
      }
      const prescriptionInputs = [];
      for (let index = 0; index < 30; index += 1) {
        const appointment = eligibleAppointments[index]!;
        const patient = activePatients.find((candidate) => String(candidate._id) === String(appointment.patientId));
        const medicine = medicines[index % medicines.length]!;
        prescriptionInputs.push({
          patientId: patient!._id,
          appointmentId: appointment._id,
          complaints: ([
            "Sample entry · uneven skin tone",
            "Sample entry · routine skin review",
            "Sample entry · scalp care follow-up",
            "Sample entry · dry skin review",
          ] as const)[index % 4],
          findings: "Synthetic sample notes only; not clinical guidance.",
          diagnosis: (["Sample acne follow-up", "Sample skin review", "Sample scalp review", "Sample hydration review"] as const)[index % 4],
          vitals: { sampleOnly: true },
          procedures: index % 5 === 0 ? "Sample procedure entry" : "",
          investigations: "",
          advice: "Synthetic sample prescription for interface testing only.",
          followUpDate: addDays(appointment.date, 14 + (index % 10)),
          items: [{
            medicineId: medicine._id,
            medicineName: medicine.name,
            dose: "Sample dose · verify before use",
            frequency: index % 2 === 0 ? "Once daily" : "As recorded in sample",
            timing: index % 2 === 0 ? "Evening" : "After consultation",
            duration: `${7 + (index % 3) * 7} days`,
            quantity: 1 + (index % 3),
            instructions: "SYNTHETIC SAMPLE ONLY · verify before clinical use.",
          }],
          version: 1,
          previousId: null,
          billingRevision: 0,
          createdLocalDate: appointment.date,
          isDemo: true,
        });
      }
      const prescriptions = await PrescriptionModel.create(prescriptionInputs, { session, ordered: true });
      const templateNames = [
        "Barrier repair follow-up",
        "Scalp wellness review",
        "Sun protection follow-up",
        "Sensitivity care review",
        "Hair recovery plan",
        "Hydration maintenance",
        "Acne check-in",
        "Laser follow-up plan",
      ] as const;
      const templateInputs = templateNames.map((name, index) => {
        const medicine = medicines[index % medicines.length]!;
        return {
          name,
          diagnosis: `Sample ${["skin", "scalp", "sun-care", "sensitivity"][index % 4]} review`,
          advice: "Synthetic sample template; review before clinical use.",
          items: [{
            medicineId: medicine._id,
            medicineName: medicine.name,
            dose: "Sample instruction",
            frequency: "Once daily",
            timing: "As recorded",
            duration: "14 days",
            quantity: 1,
            instructions: "SYNTHETIC SAMPLE ONLY",
          }],
          isDemo: true,
        };
      });
      await TemplateModel.create(templateInputs, { session, ordered: true });

      stage = "creating additional synthetic invoices and sales history";
      const billInputs = [];
      for (let index = 0; index < 60; index += 1) {
        const prescription = index < prescriptions.length ? prescriptions[index]! : null;
        const patient = prescription
          ? activePatients.find((candidate) => String(candidate._id) === String(prescription.patientId))!
          : activePatients[index % activePatients.length]!;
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
        if (index % 5 !== 0) {
          const medicineIndex = (index * 5 + 2) % medicines.length;
          const quantity = index % 12 === 0 ? 2 : 1;
          const batch = batchRecords.find((candidate) =>
            candidate.medicineIndex === medicineIndex &&
            candidate.document.expiry >= today &&
            candidate.document.quantity >= quantity,
          );
          if (batch) {
            const medicine = medicines[medicineIndex]!;
            const catalog = extraMedicineCatalog[medicineIndex]!;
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
        const paymentRatio = index % 10 === 0 ? 0 : index % 6 === 0 ? 0.55 : 1;
        const paidPaise = Math.floor(totalPaise * paymentRatio);
        const date = addDays(today, -((index * 5) % 100));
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
            ? [{ mode: extraPaymentModes[index % extraPaymentModes.length]!, amountPaise: paidPaise, paidAt: new Date(`${date}T12:00:00+05:30`) }]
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
      if (saleMovements.length) await StockMovementModel.create(saleMovements, { session, ordered: true });

      stage = "creating additional synthetic sale return";
      const returnBill = bills.find((bill) =>
        bill.status === "Paid" &&
        (bill.lines as unknown as Array<{ type: string; batchId?: mongoose.Types.ObjectId | null; quantity: number }>)
          .some((line) => line.type === "medicine" && line.batchId && line.quantity > 0),
      );
      if (!returnBill) throw new Error("The extra sample dataset needs a paid medicine invoice for its return example.");
      const returnLine = (returnBill.lines as unknown as Array<{
        type: string;
        medicineId?: mongoose.Types.ObjectId | null;
        batchId?: mongoose.Types.ObjectId | null;
        quantity: number;
        totalPaise: number;
      }>).find((line) => line.type === "medicine" && line.batchId && line.quantity > 0)!;
      const returnBatch = batchRecords.find((record) => String(record.document._id) === String(returnLine.batchId));
      if (!returnBatch || !returnLine.medicineId) throw new Error("The extra sample return has no matching stock batch.");
      const saleReturnAmount = purchaseReturnCredit(returnLine.totalPaise, returnLine.quantity, 0, 0, 1);
      returnBatch.document.quantity += 1;
      await returnBatch.document.save({ session });
      await ReturnModel.create(
        [{
          type: "sale",
          referenceId: returnBill._id,
          items: [{ batchId: returnBatch.document._id, quantity: 1, amountPaise: saleReturnAmount }],
          amountPaise: saleReturnAmount,
          reason: "Synthetic sample patient return.",
          isDemo: true,
        }],
        { session },
      );
      await StockMovementModel.create(
        [{
          medicineId: returnLine.medicineId,
          batchId: returnBatch.document._id,
          type: "sale_return",
          quantityChange: 1,
          referenceId: returnBill._id,
          reason: "Synthetic sample patient return.",
          isDemo: true,
        }],
        { session },
      );
      returnBill.duePaise = Math.max(0, returnBill.totalPaise - returnBill.paidPaise - saleReturnAmount);
      if (saleReturnAmount >= returnBill.totalPaise) returnBill.status = "Returned";
      else if (returnBill.duePaise === 0) returnBill.status = "Paid";
      else returnBill.status = returnBill.paidPaise > 0 ? "Partial" : "Due";
      await returnBill.save({ session });

      stage = "saving extra inventory balances and seed marker";
      for (const batch of batchRecords) await batch.document.save({ session });
      await DemoSeedModel.create([{ key: expandedSeedKey, seededAt: new Date() }], { session });
      seeded = true;
    });

    if (seeded) {
      logger.info({
        patients: 48,
        appointments: 80,
        prescriptions: 30,
        templates: 8,
        medicines: 6,
        batches: 12,
        suppliers: 4,
        purchases: 4,
        invoices: 60,
      }, "Added expanded synthetic SkinVeda Development records");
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
      "Unable to add expanded synthetic demo data",
    );
    throw error;
  } finally {
    await session.endSession();
  }
}
