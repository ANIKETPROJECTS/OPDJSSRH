import mongoose from "mongoose";
import {
  AppointmentModel,
  BatchModel,
  BillModel,
  ClinicSettingsModel,
  CounterModel,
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
import { addDays, clinicDate, financialYear, nextInvoiceNumber, nextSequence } from "./clinic-utils";
import { formatPrescriptionNumber } from "./prescription-number-format.mjs";
import { purchaseReturnCredit } from "./purchase-return-credit";
import { logger } from "./logger";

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
  { name: "Barrier Repair Balm", genericName: "Ceramide moisturizer", category: "cream", unit: "jar", packSize: 1, manufacturer: "Aurelia Derma Labs", schedule: "none", gstPercent: 12, reorderLevel: 55, purchaseRatePaise: 16800, mrpPaise: 34000, sellingPricePaise: 31000 },
  { name: "Gentle Scalp Cleanser", genericName: "Scalp cleanser", category: "shampoo", unit: "bottle", packSize: 1, manufacturer: "Blue Cedar Pharma", schedule: "none", gstPercent: 12, reorderLevel: 55, purchaseRatePaise: 14200, mrpPaise: 29000, sellingPricePaise: 26000 },
  { name: "Peptide Hydration Serum", genericName: "Peptide serum", category: "serum", unit: "bottle", packSize: 1, manufacturer: "Citrine Dermatology", schedule: "none", gstPercent: 12, reorderLevel: 55, purchaseRatePaise: 26500, mrpPaise: 52000, sellingPricePaise: 48000 },
  { name: "Daily Shield SPF 30", genericName: "Broad-spectrum sunscreen", category: "cream", unit: "tube", packSize: 1, manufacturer: "Dewdrop Health", schedule: "none", gstPercent: 12, reorderLevel: 55, purchaseRatePaise: 18800, mrpPaise: 39000, sellingPricePaise: 35000 },
  { name: "Calm Skin Body Lotion", genericName: "Soothing body lotion", category: "lotion", unit: "bottle", packSize: 1, manufacturer: "Elm Grove Labs", schedule: "none", gstPercent: 12, reorderLevel: 25, purchaseRatePaise: 15600, mrpPaise: 32000, sellingPricePaise: 28500 },
  { name: "Nourishing Hair Tonic", genericName: "Scalp tonic", category: "other", unit: "bottle", packSize: 1, manufacturer: "Fernwell Pharma", schedule: "none", gstPercent: 12, reorderLevel: 25, purchaseRatePaise: 21400, mrpPaise: 44000, sellingPricePaise: 40500 },
  { name: "Azelaic Acid Cream 10%", genericName: "Azelaic acid", category: "cream", unit: "tube", packSize: 1, manufacturer: "Grove Dermatology", schedule: "none", gstPercent: 12, reorderLevel: 25, purchaseRatePaise: 17600, mrpPaise: 36000, sellingPricePaise: 32500 },
  { name: "Niacinamide Serum 5%", genericName: "Niacinamide", category: "serum", unit: "bottle", packSize: 1, manufacturer: "Harbor Skin Sciences", schedule: "none", gstPercent: 12, reorderLevel: 25, purchaseRatePaise: 23000, mrpPaise: 47000, sellingPricePaise: 42500 },
  { name: "Vitamin C Serum 10%", genericName: "Ascorbic acid", category: "serum", unit: "bottle", packSize: 1, manufacturer: "Ivory Derma Labs", schedule: "none", gstPercent: 12, reorderLevel: 25, purchaseRatePaise: 25200, mrpPaise: 51000, sellingPricePaise: 46500 },
  { name: "Ketoconazole Shampoo 2%", genericName: "Ketoconazole", category: "shampoo", unit: "bottle", packSize: 1, manufacturer: "Juniper Pharma", schedule: "H", gstPercent: 12, reorderLevel: 25, purchaseRatePaise: 19400, mrpPaise: 39500, sellingPricePaise: 36000 },
  { name: "Ceramide Moisturizer", genericName: "Ceramide complex", category: "cream", unit: "tube", packSize: 1, manufacturer: "Kestrel Healthcare", schedule: "none", gstPercent: 12, reorderLevel: 25, purchaseRatePaise: 21000, mrpPaise: 43000, sellingPricePaise: 39000 },
  { name: "Hyaluronic Acid Serum", genericName: "Sodium hyaluronate", category: "serum", unit: "bottle", packSize: 1, manufacturer: "Linden Skin Care", schedule: "none", gstPercent: 12, reorderLevel: 25, purchaseRatePaise: 24000, mrpPaise: 49000, sellingPricePaise: 44500 },
  { name: "Biotin 5 mg Tablets", genericName: "Biotin", category: "tablet", unit: "strip", packSize: 10, manufacturer: "Morrow Wellness", schedule: "none", gstPercent: 12, reorderLevel: 25, purchaseRatePaise: 9000, mrpPaise: 18000, sellingPricePaise: 15000 },
  { name: "Scalp Soothing Lotion", genericName: "Scalp care lotion", category: "lotion", unit: "bottle", packSize: 1, manufacturer: "Northfield Pharma", schedule: "none", gstPercent: 12, reorderLevel: 25, purchaseRatePaise: 18500, mrpPaise: 38000, sellingPricePaise: 34500 },
  { name: "Mineral Sunscreen SPF 50", genericName: "Zinc oxide sunscreen", category: "lotion", unit: "bottle", packSize: 1, manufacturer: "Oakwell Dermaceuticals", schedule: "none", gstPercent: 12, reorderLevel: 25, purchaseRatePaise: 22000, mrpPaise: 45000, sellingPricePaise: 41000 },
  { name: "Gentle Foaming Cleanser", genericName: "Mild syndet cleanser", category: "other", unit: "bottle", packSize: 1, manufacturer: "Pinecrest Health", schedule: "none", gstPercent: 12, reorderLevel: 25, purchaseRatePaise: 14800, mrpPaise: 30500, sellingPricePaise: 27500 },
] as const;
const extraSupplierProfiles = [
  ["Citrine Medical Distributors", "Neha Kapoor"],
  ["Mango Tree Derma Supply", "Rohan Das"],
  ["Pioneer Clinic Essentials", "Meera Shah"],
  ["Saffron Pharma Wholesale", "Kunal Iyer"],
  ["Aurelia Healthcare Distribution", "Rhea Menon"],
  ["Blue Cedar Medical Supply", "Arjun Sethi"],
  ["Evergreen Derma Distributors", "Naina Rao"],
  ["Harbor Pharma Partners", "Devika Nair"],
  ["Northfield Clinic Supplies", "Kabir Mehta"],
] as const;
const extraPaymentModes = ["Cash", "UPI", "Card"] as const;
const serviceDateOffsets = [4, 11, 19, 28, 36, 45, 54, 63, 72] as const;
/**
 * Adds a synthetic workflow pack only to the Development database. It never
 * clears or edits existing clinic records, staff accounts, or clinic settings.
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

      const today = clinicDate();
      const settings = await ClinicSettingsModel.findOne({ key: "primary" }).session(session);
      if (!settings) throw new Error("Clinic settings must exist before workflow records can be loaded.");
      const configuredServices = settings.services as Array<{
        id: string;
        name: string;
        feePaise: number;
        category?: string;
        active?: boolean;
      }>;
      const defaultServices = [
        { id: "dev-consultation-initial", name: "Dermatology consultation", feePaise: 60000, category: "consultation" },
        { id: "dev-consultation-followup", name: "Follow-up consultation", feePaise: 35000, category: "consultation" },
        { id: "dev-procedure-peel", name: "Chemical peel session", feePaise: 250000, category: "procedure" },
        { id: "dev-procedure-laser", name: "Laser hair reduction", feePaise: 400000, category: "procedure" },
        { id: "dev-procedure-scalp", name: "Hair and scalp assessment", feePaise: 90000, category: "procedure" },
      ] as const;
      const serviceAdditions = defaultServices.filter((service) =>
        !configuredServices.some((entry) => entry.active !== false && entry.category === service.category),
      );
      if (serviceAdditions.length) {
        const existingIds = new Set(configuredServices.map((service) => service.id));
        settings.services.push(...serviceAdditions.map((service, index) => {
          let id: string = service.id;
          while (existingIds.has(id)) id = `${service.id}-${index + 1}`;
          existingIds.add(id);
          return { ...service, id, active: true };
        }));
        await settings.save({ session });
      }
      const activeServices = (settings.services as Array<{
        id: string;
        name: string;
        feePaise: number;
        category?: string;
        active?: boolean;
      }>)
        .filter((service) => service.active !== false);
      const consultationServices = activeServices.filter((service) => service.category === "consultation");
      const procedureServices = activeServices.filter((service) => service.category !== "consultation");
      if (!consultationServices.length || !procedureServices.length) {
        throw new Error("Active consultation and procedure services are required before workflow records can be loaded.");
      }

      stage = "creating additional synthetic patients";
      const patientInputs = [];
      const existingPatientRows = await PatientModel.find({ patientId: /^SV-\d+$/ })
        .select("patientId").session(session).lean();
      const maxPatientSequence = existingPatientRows.reduce((max, patient) => {
        const match = /^SV-(\d+)$/.exec(patient.patientId);
        return Math.max(max, match ? Number(match[1]) : 0);
      }, 0);
      await CounterModel.updateOne(
        { key: "patient" },
        { $max: { sequence: maxPatientSequence }, $setOnInsert: { key: "patient" } },
        { upsert: true, session },
      );
      for (let index = 0; index < 79; index += 1) {
        const firstName = extraFirstNames[index % extraFirstNames.length]!;
        const lastOffset = (Math.floor(index / extraFirstNames.length) * 3 + index % extraFirstNames.length) % extraLastNames.length;
        const sequence = await nextSequence("patient", session);
        patientInputs.push({
          patientId: `SV-${String(sequence).padStart(4, "0")}`,
          name: `${firstName} ${extraLastNames[lastOffset]!}`,
          phone: `9${String(100000000 + index).padStart(9, "0")}`,
          email: `patient${String(index + 1).padStart(3, "0")}@example.invalid`,
          gender: (["Female", "Male", "Female", "Other"] as const)[index % 4],
          address: `${12 + index}, ${["Lakeview Road", "Orchard Street", "Riverside Avenue", "Hilltop Lane"][index % 4]}, Bengaluru`,
          bloodGroup: (["O+", "B+", "A+", "AB+", ""] as const)[index % 5],
          allergies: index % 7 === 0 ? ["Fragrance sensitivity"] : [],
          medicalHistory: index % 4 === 0 ? "Seasonal skin dryness during colder months." : "",
          currentMedicines: index % 5 === 0 ? "Uses a daily sunscreen." : "",
          skinType: (["Oily", "Dry", "Combination", "Sensitive", "Normal"] as const)[index % 5],
          referralSource: (["Website", "Friend", "Walk-in", "Social media", "Returning patient"] as const)[index % 5],
          notes: (["Prefers afternoon appointments.", "Follow-up requested after the next visit.", "Referred by an existing patient.", "Contact details confirmed at registration."] as const)[index % 4],
          archived: index === 78,
          isDemo: true,
        });
      }
      const patients = await PatientModel.create(patientInputs, { session, ordered: true });
      const activePatients = patients.slice(0, -1);

      stage = "creating additional synthetic appointments";
      const appointmentOffsets = [
        ...Array.from({ length: 72 }, (_, index) => index - 72),
        ...Array.from({ length: 12 }, () => 0),
        ...Array.from({ length: 48 }, (_, index) => index + 1),
      ];
      const todayStatuses = ["Waiting", "In consultation", "Booked", "Completed", "Booked", "Waiting", "Completed", "No-show", "Booked", "In consultation", "Completed", "Booked"] as const;
      const parseClockMinutes = (value: unknown): number | null => {
        if (typeof value !== "string" || !/^\d{2}:\d{2}$/.test(value)) return null;
        const [hour, minute] = value.split(":").map(Number);
        if (hour! > 23 || minute! > 59) return null;
        return hour! * 60 + minute!;
      };
      const configuredOpen = parseClockMinutes(settings.hours?.open);
      const configuredClose = parseClockMinutes(settings.hours?.close);
      const configuredSlot = Number(settings.slotMinutes);
      const validConfiguredHours = configuredOpen !== null && configuredClose !== null && configuredClose > configuredOpen;
      const openAt = validConfiguredHours ? configuredOpen : 10 * 60;
      const closeAt = validConfiguredHours ? configuredClose : 19 * 60;
      const slotDuration = Number.isFinite(configuredSlot) && configuredSlot >= 5 ? configuredSlot : 30;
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
              ? todayStatuses[index - 72]!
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
            "Initial skin-care consultation.",
            "Routine follow-up visit.",
            "Procedure review.",
            "Laser consultation.",
          ] as const)[index % 4],
          isWalkIn,
          isDemo: true,
        };
      });
      const appointments = await AppointmentModel.create(appointmentInputs, { session, ordered: true });

      stage = "creating additional synthetic medicines and batches";
      const existingMedicineNames = new Set(
        (await MedicineModel.find().select("name").session(session).lean())
          .map((medicine) => String(medicine.name).toLowerCase()),
      );
      const medicineInputs = extraMedicineCatalog.map(({ purchaseRatePaise: _purchase, mrpPaise: _mrp, sellingPricePaise: _selling, ...medicine }, index) => {
        let name: string = medicine.name;
        let suffix = 1;
        while (existingMedicineNames.has(name.toLowerCase())) {
          suffix += 1;
          name = `${medicine.name} ${suffix}`;
        }
        existingMedicineNames.add(name.toLowerCase());
        return { ...medicine, name, active: true, isDemo: true, rack: `R-${String(index + 1).padStart(2, "0")}` };
      });
      const medicines = await MedicineModel.create(
        medicineInputs,
        { session, ordered: true },
      );
      const existingSupplierNames = new Set(
        (await SupplierModel.find().select("name").session(session).lean())
          .map((supplier) => String(supplier.name).toLowerCase()),
      );
      const supplierInputs = extraSupplierProfiles.map(([baseName, contactPerson], index) => {
        let name: string = baseName;
        let suffix = 1;
        while (existingSupplierNames.has(name.toLowerCase())) {
          suffix += 1;
          name = `${baseName} ${suffix}`;
        }
        existingSupplierNames.add(name.toLowerCase());
        return {
        name,
        contactPerson,
        phone: `9${String(300000000 + index).padStart(9, "0")}`,
        address: `${20 + index}, ${["Outer Ring Road", "Commercial Street", "Brigade Road", "Mysore Road"][index % 4]}, Bengaluru`,
        isDemo: true,
      };
      });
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
            batchNo: `SKV-${String(medicineIndex + 1).padStart(3, "0")}-${batchIndex + 1}`,
            expiry: medicineIndex === 0 && batchIndex === 0
              ? addDays(today, -10)
              : addDays(today, batchIndex === 0 ? 35 + medicineIndex * 9 : 340 + medicineIndex * 11),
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
        const date = addDays(today, -serviceDateOffsets[supplierIndex]!);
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
        const paidPaise = Math.floor(totalPaise * [1, 0.6, 0, 0.8, 1, 0.45, 0, 0.75, 0.3][supplierIndex]!);
        const [purchase] = await PurchaseModel.create(
          [{
            supplierId: suppliers[supplierIndex]!._id,
            invoiceNo: `PUR/${financialYear(date)}/${String(supplierIndex + 31).padStart(4, "0")}`,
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
        if (!purchase) throw new Error("A purchase record could not be created.");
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

      stage = "creating purchase returns";
      for (const purchaseReturnTarget of purchaseDetails.slice(0, 2)) {
        const returnedBatch = purchaseReturnTarget.batches.find((batch) => batch.document.quantity > 2);
        if (!returnedBatch) throw new Error("A purchase return needs an available stock batch.");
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
        if (!purchaseLine) throw new Error("A purchase return could not be matched to its original line.");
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
            reason: "Damaged packaging returned to supplier.",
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
            reason: "Damaged packaging returned to supplier.",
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
      }

      stage = "creating additional synthetic prescriptions and templates";
      const eligibleAppointments = appointments.filter((appointment) =>
        appointment.status === "Completed" || appointment.status === "In consultation",
      );
      if (eligibleAppointments.length < 58) {
        throw new Error("More completed appointments are required before prescriptions can be created.");
      }
      const prescriptionInputs = [];
      for (let index = 0; index < 58; index += 1) {
        const appointment = eligibleAppointments[index]!;
        const patient = activePatients.find((candidate) => String(candidate._id) === String(appointment.patientId));
        const medicine = medicines[index % medicines.length]!;
        const prescriptionIssuedAt = new Date(`${appointment.date}T10:00:00+05:30`);
        prescriptionIssuedAt.setTime(prescriptionIssuedAt.getTime() + index * 60_000);
        const complaint = ([
          "Uneven skin tone and occasional dryness.",
          "Routine skin-care follow-up.",
          "Intermittent scalp flaking.",
          "Dryness after recent outdoor exposure.",
        ] as const)[index % 4];
        prescriptionInputs.push({
          patientId: patient!._id,
          appointmentId: appointment._id,
          prescriptionNo: formatPrescriptionNumber(appointment.date, prescriptionIssuedAt),
          complaints: complaint,
          findings: "Skin condition reviewed; follow-up plan discussed.",
          diagnosis: (["Acne vulgaris follow-up", "Mild seborrheic dermatitis", "Post-procedure review", "Dry skin follow-up"] as const)[index % 4],
          advice: ([
            "Use sun protection during daytime and return for review.",
            "Continue the agreed skin-care routine and attend the scheduled follow-up.",
            "Avoid new products until the next review.",
            "Return earlier if symptoms worsen.",
          ] as const)[index % 4],
          followUpDate: addDays(appointment.date, 14 + (index % 10)),
          items: [{
            medicineId: medicine._id,
            medicineName: medicine.name,
            dose: medicine.category === "tablet" ? "One tablet" : "Apply a thin layer",
            frequency: index % 2 === 0 ? "Once daily" : "Twice daily",
            timing: index % 2 === 0 ? "Evening" : "After consultation",
            duration: `${7 + (index % 3) * 7} days`,
            quantity: 1 + (index % 3),
            instructions: "Follow the clinician's directions.",
          }],
          version: 1,
          previousId: null,
          billingRevision: 0,
          createdLocalDate: appointment.date,
          ...(index === 0 ? {
            handwriting: [{ width: 3, points: [{ x: 1500, y: 4200, pressure: 450 }, { x: 2800, y: 3900, pressure: 520 }, { x: 4200, y: 4300, pressure: 500 }] }],
            handwritingPages: [[{ width: 3, points: [{ x: 1500, y: 4200, pressure: 450 }, { x: 2800, y: 3900, pressure: 520 }, { x: 4200, y: 4300, pressure: 500 }] }]],
          } : {}),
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
        "Acne maintenance review",
        "Daily sun-care plan",
        "Sensitive skin review",
        "Hair and scalp follow-up",
      ] as const;
      const existingTemplateNames = new Set(
        (await TemplateModel.find().select("name").session(session).lean())
          .map((template) => String(template.name).toLowerCase()),
      );
      const templateInputs = templateNames.map((name, index) => {
        const medicine = medicines[index % medicines.length]!;
        let uniqueName: string = name;
        let suffix = 1;
        while (existingTemplateNames.has(uniqueName.toLowerCase())) {
          suffix += 1;
          uniqueName = `${name} ${suffix}`;
        }
        existingTemplateNames.add(uniqueName.toLowerCase());
        return {
          name: uniqueName,
          diagnosis: (["Acne follow-up", "Scalp review", "Sun-care review", "Sensitivity review"] as const)[index % 4],
          advice: "Review the current skin-care routine at the next visit.",
          items: [{
            medicineId: medicine._id,
            medicineName: medicine.name,
            dose: medicine.category === "tablet" ? "One tablet" : "Apply a thin layer",
            frequency: "Once daily",
            timing: "As recorded",
            duration: "14 days",
            quantity: 1,
            instructions: "Follow the clinician's directions.",
          }],
          isDemo: true,
        };
      });
      await TemplateModel.create(templateInputs, { session, ordered: true });

      stage = "creating category-specific invoices and sales history";
      const billInputs = [];
      for (let index = 0; index < 96; index += 1) {
        const invoiceCategory = index % 3 === 0 ? "consultation" : index % 3 === 1 ? "procedure" : "medicine";
        const prescription = prescriptions[index % prescriptions.length]!;
        const patient = activePatients.find((candidate) => String(candidate._id) === String(prescription.patientId))!;
        const date = addDays(today, -((index * 5) % 100));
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
          priceIncludesGst?: boolean;
        }> = [];
        if (invoiceCategory === "medicine") {
          const medicineIndex = Math.floor(index / 3) % medicines.length;
          const batch = batchRecords.find((candidate) =>
            candidate.medicineIndex === medicineIndex &&
            candidate.document.expiry >= today &&
            candidate.document.quantity > 0,
          );
          if (!batch) throw new Error(`No usable stock batch was available for ${medicines[medicineIndex]!.name}.`);
          const medicine = medicines[medicineIndex]!;
          const catalog = extraMedicineCatalog[medicineIndex]!;
          const unitPricePaise = batch.mrpPaise;
          const gstPaise = catalog.gstPercent > 0
            ? unitPricePaise - Math.round(unitPricePaise * 100 / (100 + catalog.gstPercent))
            : 0;
          batch.document.quantity -= 1;
          lines.push({
            type: "medicine",
            medicineId: medicine._id,
            batchId: batch.document._id,
            name: medicine.name,
            quantity: 1,
            unitPricePaise,
            discountPaise: 0,
            gstPercent: catalog.gstPercent,
            gstPaise,
            totalPaise: unitPricePaise,
            priceIncludesGst: true,
          });
        } else {
          const serviceList = invoiceCategory === "consultation" ? consultationServices : procedureServices;
          const service = serviceList[Math.floor(index / 3) % serviceList.length]!;
          lines.push({
            type: "service",
            serviceId: service.id,
            name: service.name,
            quantity: 1,
            unitPricePaise: service.feePaise,
            discountPaise: 0,
            gstPercent: 0,
            gstPaise: 0,
            totalPaise: service.feePaise,
          });
        }
        const totalPaise = lines.reduce((total, line) => total + line.totalPaise, 0);
        const paymentRatio = invoiceCategory === "medicine"
          ? [1, 1, 0, 0.75, 1, 0.5][Math.floor(index / 3) % 6]!
          : [1, 0.55, 0, 0.85, 1, 0, 0.7, 1, 0.4, 1, 0.6, 0][index % 12]!;
        const paidPaise = Math.floor(totalPaise * paymentRatio);
        let invoiceNo = await nextInvoiceNumber(invoiceCategory, date, session);
        while (await BillModel.exists({ invoiceNo }).session(session)) {
          invoiceNo = await nextInvoiceNumber(invoiceCategory, date, session);
        }
        billInputs.push({
          invoiceNo,
          invoiceCategory,
          financialYear: financialYear(date),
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
          medicinesProvided: invoiceCategory === "medicine" && paidPaise > 0,
          medicinesProvidedAt: invoiceCategory === "medicine" && paidPaise > 0 ? new Date(`${date}T12:00:00+05:30`) : null,
          medicinesProvidedBy: invoiceCategory === "medicine" && paidPaise > 0 ? "Pharmacy desk" : "",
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

      stage = "creating sale returns";
      const saleReturnTargets = bills.filter((bill) =>
        bill.invoiceCategory === "medicine" &&
        bill.status === "Paid" &&
        (bill.lines as unknown as Array<{ type: string; batchId?: mongoose.Types.ObjectId | null; quantity: number }>)
          .some((line) => line.type === "medicine" && line.batchId && line.quantity > 0),
      ).slice(0, 2);
      if (saleReturnTargets.length < 2) throw new Error("Two paid medicine invoices are required before sale returns can be created.");
      for (const returnBill of saleReturnTargets) {
        const returnLine = (returnBill.lines as unknown as Array<{
          type: string;
          medicineId?: mongoose.Types.ObjectId | null;
          batchId?: mongoose.Types.ObjectId | null;
          quantity: number;
          totalPaise: number;
        }>).find((line) => line.type === "medicine" && line.batchId && line.quantity > 0)!;
        const returnBatch = batchRecords.find((record) => String(record.document._id) === String(returnLine.batchId));
        if (!returnBatch || !returnLine.medicineId) throw new Error("A sale return could not be matched to its original invoice.");
        const saleReturnAmount = purchaseReturnCredit(returnLine.totalPaise, returnLine.quantity, 0, 0, 1);
        returnBatch.document.quantity += 1;
        await returnBatch.document.save({ session });
        await ReturnModel.create(
          [{
            type: "sale",
            referenceId: returnBill._id,
            items: [{ batchId: returnBatch.document._id, quantity: 1, amountPaise: saleReturnAmount }],
            amountPaise: saleReturnAmount,
            reason: "Customer exchange after product review.",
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
            reason: "Customer exchange after product review.",
            isDemo: true,
          }],
          { session },
        );
        returnBill.duePaise = Math.max(0, returnBill.totalPaise - returnBill.paidPaise - saleReturnAmount);
        if (saleReturnAmount >= returnBill.totalPaise) returnBill.status = "Returned";
        else if (returnBill.duePaise === 0) returnBill.status = "Paid";
        else returnBill.status = returnBill.paidPaise > 0 ? "Partial" : "Due";
        await returnBill.save({ session });
      }

      stage = "saving extra inventory balances and seed marker";
      for (const batch of batchRecords) await batch.document.save({ session });
      await DemoSeedModel.create([{ key: expandedSeedKey, seededAt: new Date() }], { session });
      seeded = true;
    });

    if (seeded) {
      logger.info({
      patients: 79,
      appointments: 132,
      prescriptions: 58,
      templates: 12,
      medicines: 16,
      batches: 32,
      suppliers: 9,
      purchases: 9,
      invoices: 96,
      returns: 4,
      }, "Added development workflow records");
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
