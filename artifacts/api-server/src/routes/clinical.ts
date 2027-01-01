import { Router, type IRouter, type Response } from "express";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import {
  AppointmentModel,
  PatientModel,
  PrescriptionModel,
  TemplateModel,
} from "../modules/clinical/models";
import { BillModel, ReturnModel } from "../modules/billing/models";
import { StockMovementModel } from "../modules/pharmacy/models";
import { ClinicSettingsModel } from "../modules/settings/models";
import { StaffAccountModel } from "../modules/accounts/models";
import { createBillInSession } from "../lib/bill-creation";
import { extendAppointmentDeletionGraph, extendInvoiceDeletionGraph } from "../lib/appointment-deletion.mjs";
import { planAppointmentInvoices } from "../lib/appointment-payment.mjs";
import {
  appointmentInput,
  appointmentStatusInput,
  patientCreateInput,
  patientInput,
  prescriptionInput,
  templateInput,
} from "../lib/clinical-validation";
import { addDays, clinicDate, nextPrescriptionNumber, nextSequence, serialize } from "../lib/clinic-utils";
import { requireAdmin, requireAdminOrReceptionist, requireDoctorOrAdmin, requirePrescriptionAuthoringAccess } from "../lib/auth";
import { treatmentSessionDates } from "../lib/treatment-sessions.mjs";
const router: IRouter = Router();
const appointmentStatuses = ["Booked", "Waiting", "In consultation", "Completed", "Cancelled", "No-show"];

function invalid(res: Response, message: string): void {
  res.status(400).json({ error: message });
}

function validId(id: string): boolean {
  return mongoose.isValidObjectId(id);
}

async function validateActiveServiceIds(serviceIds: string[]): Promise<string | null> {
  if (!serviceIds.length) return null;
  const settings = await ClinicSettingsModel.findOne({ key: "primary" }).select("services").lean();
  const services = settings?.services as Array<{ id: string; active: boolean }> | undefined;
  if (!services) return "Clinic service settings are not available.";
  return serviceIds.every((id) => services.some((service) => service.id === id && service.active))
    ? null
    : "Choose only active clinic services.";
}

function hasStructuredPrescriptionData(prescription: {
  complaints?: unknown;
  findings?: unknown;
  diagnosis?: unknown;
  advice?: unknown;
  serviceIds?: unknown[];
  items?: unknown[];
}): boolean {
  const textFields = [
    prescription.complaints,
    prescription.findings,
    prescription.diagnosis,
    prescription.advice,
  ];
  const hasText = textFields.some((value) => String(value ?? "").trim().length > 0);
  const hasServices = Array.isArray(prescription.serviceIds) && prescription.serviceIds.length > 0;
  const hasItems = Array.isArray(prescription.items) && prescription.items.length > 0;
  return hasText || hasServices || hasItems;
}

async function prescriptionIsBilled(id: mongoose.Types.ObjectId, billingRevision = 0): Promise<boolean> {
  if (billingRevision > 0) return true;
  return Boolean(await BillModel.exists({ prescriptionId: id }));
}

async function markAppointmentComplete(appointmentId?: string | null): Promise<void> {
  if (!appointmentId || !validId(appointmentId)) return;
  await AppointmentModel.updateOne(
    { _id: appointmentId, status: { $nin: ["Completed", "Cancelled", "No-show"] } },
    { $set: { status: "Completed" }, $push: { history: { action: "Status changed", status: "Completed", at: new Date() } } },
  );
}

function calculatedQuantity(item: { frequency: string; duration: string; quantity: number }): number {
  // The validated quantity may have been manually adjusted by the prescriber.
  if (Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 10000) return item.quantity;
  const weeks = item.duration.match(/(\d+)\s*weeks?/i);
  const months = item.duration.match(/(\d+)\s*months?/i);
  const rawDays = item.duration.match(/(\d+)/)?.[1];
  const days = weeks ? Number(weeks[1]) * 7 : months ? Number(months[1]) * 30 : Number(rawDays ?? 0);
  const schedule = item.frequency.match(/(\d+)\s*-\s*(\d+)\s*-\s*(\d+)/);
  const times = schedule
    ? Number(schedule[1]) + Number(schedule[2]) + Number(schedule[3])
    : /three|3 times/i.test(item.frequency)
      ? 3
      : /twice|2 times/i.test(item.frequency)
        ? 2
        : /once|daily|1 time/i.test(item.frequency)
          ? 1
          : 0;
  if (days <= 0 || times <= 0) return item.quantity;
  return Math.max(1, Math.min(10000, days * times));
}

async function getSlots(date: string) {
  const settings = await ClinicSettingsModel.findOne({ key: "primary" }).lean();
  if (!settings || settings.weeklyOff.includes(new Date(`${date}T12:00:00Z`).getUTCDay()) || settings.holidays.includes(date)) {
    return [];
  }
  const [openHour, openMinute] = settings.hours.open.split(":").map(Number);
  const [closeHour, closeMinute] = settings.hours.close.split(":").map(Number);
  if (!Number.isFinite(openHour) || !Number.isFinite(openMinute) || !Number.isFinite(closeHour) || !Number.isFinite(closeMinute)) {
    return [];
  }
  const start = openHour * 60 + openMinute;
  const close = closeHour * 60 + closeMinute;
  const slots: string[] = [];
  for (let minute = start; minute + settings.slotMinutes <= close; minute += settings.slotMinutes) {
    slots.push(`${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`);
  }
  const occupied = await AppointmentModel.find({
    date,
    status: { $ne: "Cancelled" },
    slot: { $in: slots },
  }).select("slot");
  const occupiedSet = new Set(occupied.map((appointment) => appointment.slot));
  return slots.map((slot) => ({ slot, available: !occupiedSet.has(slot) }));
}

async function isClinicClosed(date: string): Promise<boolean> {
  const settings = await ClinicSettingsModel.findOne({ key: "primary" }).lean();
  if (!settings) return false;
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return settings.weeklyOff.includes(weekday) || settings.holidays.includes(date);
}

async function validateAndReserveSlot(date: string, slot: string, ignoreId?: string) {
  const settings = await ClinicSettingsModel.findOne({ key: "primary" }).lean();
  const open = settings?.hours?.open;
  const close = settings?.hours?.close;
  if (open && close && (slot < open || slot >= close)) {
    return "This time is outside the clinic's configured hours.";
  }
  const existing = await AppointmentModel.findOne({
    date,
    slot,
    status: { $ne: "Cancelled" },
    ...(ignoreId ? { _id: { $ne: ignoreId } } : {}),
  }).select("_id");
  return existing ? "This appointment slot is already booked." : null;
}

router.get("/patients", async (req, res): Promise<void> => {
  const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const includeArchived = req.query.includeArchived === "true";
  const filter: Record<string, unknown> = includeArchived ? {} : { archived: false };
  if (query) {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const phoneDigits = query.replace(/\D/g, "");
    const phoneSearch = phoneDigits.length >= 10 && phoneDigits.length <= 12 &&
      (phoneDigits.length === 10 || phoneDigits.startsWith("91"))
      ? phoneDigits.slice(-10).split("").join("\\D*")
      : escaped;
    filter.$or = [
      { patientId: new RegExp(escaped, "i") },
      { name: new RegExp(escaped, "i") },
      { title: new RegExp(escaped, "i") },
      { phone: new RegExp(phoneSearch, "i") },
    ];
  }
  const gender = typeof req.query.gender === "string" ? req.query.gender : "";
  if (["Female", "Male", "Other"].includes(gender)) filter.gender = gender;
  const dates: Record<string, Date> = {};
  for (const [key, operator] of [["registeredFrom", "$gte"], ["registeredTo", "$lt"]] as const) {
    const raw = req.query[key];
    if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const date = new Date(`${raw}T00:00:00+05:30`);
      if (!Number.isNaN(date.getTime())) {
        if (key === "registeredTo") date.setUTCDate(date.getUTCDate() + 1);
        dates[operator] = date;
      }
    }
  }
  if (Object.keys(dates).length) filter.createdAt = dates;
  const patients = await PatientModel.find(filter).sort({ createdAt: -1 }).lean();
  res.json({ items: serialize(patients), total: patients.length });
});

router.post("/patients", async (req, res): Promise<void> => {
  const parsed = patientCreateInput.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, parsed.error.issues[0]?.message ?? "Review the patient details.");
    return;
  }
  const duplicatePhoneWarning = await PatientModel.exists({
    phone: parsed.data.phone,
    archived: false,
  });
  const sequence = await nextSequence("patient");
  const patient = await PatientModel.create({
    ...parsed.data,
    patientId: `SV-${String(sequence).padStart(4, "0")}`,
  });
  res.status(201).json({
    patient: serialize(patient.toObject()),
    duplicatePhoneWarning: Boolean(duplicatePhoneWarning),
  });
});

router.get("/patients/:id/history", async (req, res): Promise<void> => {
  const id = req.params.id;
  if (!validId(id)) {
    invalid(res, "Patient not found.");
    return;
  }
  if (req.admin?.profile === "doctor" && !await AppointmentModel.exists({ patientId: id })) {
    res.status(404).json({ error: "Patient record not found for this appointment workspace." });
    return;
  }
  const patient = await PatientModel.findById(id).select("_id");
  if (!patient) {
    res.status(404).json({ error: "Patient not found." });
    return;
  }
  const [appointments, prescriptions, bills] = await Promise.all([
    AppointmentModel.find({ patientId: id }).lean(),
    req.admin?.role === "admin" || (req.admin?.profile === "doctor" && req.admin.modules.includes("prescriptions"))
      ? PrescriptionModel.find({ patientId: id }).select("-handwriting -handwritingPages").lean()
      : Promise.resolve([]),
    req.admin?.profile !== "doctor" || req.admin.modules.includes("billing")
      ? BillModel.find({ patientId: id }).lean()
      : Promise.resolve([]),
  ]);
  const returns = await ReturnModel.find({ type: "sale", referenceId: { $in: bills.map((bill) => bill._id) } }).lean();
  const entries = [
    ...appointments.map((entry) => ({ kind: "appointment", date: entry.date, createdAt: entry.createdAt, data: entry })),
    ...prescriptions.map((entry) => ({ kind: "prescription", date: entry.createdLocalDate, createdAt: entry.createdAt, data: entry })),
    ...bills.map((entry) => {
      const billReturns = returns.filter((item) => String(item.referenceId) === String(entry._id));
      const returnedPaise = billReturns.reduce((total, item) => total + item.amountPaise, 0);
      return { kind: "bill", date: entry.date, createdAt: entry.createdAt, data: { ...entry, returns: billReturns, returnedPaise, refundDuePaise: entry.status === "Cancelled" ? entry.paidPaise : Math.max(0, entry.paidPaise - Math.max(0, entry.totalPaise - returnedPaise)) } };
    }),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.getTime() - a.createdAt.getTime());
  res.json({ items: serialize(entries), total: entries.length });
});

router.get("/patients/:id", async (req, res): Promise<void> => {
  if (!validId(req.params.id)) {
    res.status(404).json({ error: "Patient not found." });
    return;
  }
  if (req.admin?.profile === "doctor" && !await AppointmentModel.exists({ patientId: req.params.id })) {
    res.status(404).json({ error: "Patient record not found for this appointment workspace." });
    return;
  }
  const patient = await PatientModel.findById(req.params.id).lean();
  if (!patient) {
    res.status(404).json({ error: "Patient not found." });
    return;
  }
  res.json(serialize(patient));
});

router.put("/patients/:id", async (req, res): Promise<void> => {
  const parsed = patientInput.safeParse(req.body);
  if (!validId(req.params.id) || !parsed.success) {
    invalid(res, parsed.success ? "Patient not found." : parsed.error.issues[0]?.message ?? "Review the patient details.");
    return;
  }
  const patient = await PatientModel.findByIdAndUpdate(
    req.params.id,
    { $set: parsed.data },
    { returnDocument: "after", runValidators: true },
  ).lean();
  if (!patient) {
    res.status(404).json({ error: "Patient not found." });
    return;
  }
  res.json(serialize(patient));
});

router.delete("/patients/:id", async (req, res): Promise<void> => {
  if (!validId(req.params.id)) {
    res.status(404).json({ error: "Patient not found." });
    return;
  }
  const session = await mongoose.startSession();
  try {
    let found = false;
    let hasInvoices = false;
    await session.withTransaction(async () => {
      const patient = await PatientModel.findById(req.params.id).session(session);
      if (!patient) return;
      found = true;
      const bills = await BillModel.find({ patientId: patient._id }).select("_id").session(session).lean();
      if (bills.length > 0) {
        hasInvoices = true;
        return;
      }
      const billIds = bills.map((bill) => bill._id);
      await ReturnModel.deleteMany({ type: "sale", referenceId: { $in: billIds } }, { session });
      // Keep inventory movements for stock reconciliation without retaining a link to deleted bills.
      await StockMovementModel.updateMany({ referenceId: { $in: billIds } }, { $set: { referenceId: null, reason: "" } }, { session });
      await BillModel.deleteMany({ patientId: patient._id }, { session });
      await PrescriptionModel.deleteMany({ patientId: patient._id }, { session });
      await AppointmentModel.deleteMany({ patientId: patient._id }, { session });
      await PatientModel.deleteOne({ _id: patient._id }, { session });
    });
    if (hasInvoices) {
      res.status(409).json({ error: "This patient has issued invoices and cannot be deleted. Archive the patient instead." });
      return;
    }
    if (!found) {
      res.status(404).json({ error: "Patient not found." });
      return;
    }
    res.json({ success: true, message: "Patient and linked history permanently deleted." });
  } finally {
    await session.endSession();
  }
});

router.patch("/patients/:id/archive", async (req, res): Promise<void> => {
  if (!validId(req.params.id)) {
    res.status(404).json({ error: "Patient not found." });
    return;
  }
  const patient = await PatientModel.findByIdAndUpdate(
    req.params.id,
    { $set: { archived: true } },
    { returnDocument: "after" },
  ).select("_id");
  if (!patient) {
    res.status(404).json({ error: "Patient not found." });
    return;
  }
  res.json({ success: true, message: "Patient archived. Their history remains available." });
});

router.get("/appointments/options", async (_req, res): Promise<void> => {
  const [sources, doctors] = await Promise.all([
    AppointmentModel.distinct("referralSource", { referralSource: { $nin: ["", null] } }),
    StaffAccountModel.find({ profile: "doctor", active: true }).select("displayName").lean(),
  ]);
  const referralSources = [...new Set(["Doctor", "Friend", "Google", ...sources.map(String).filter(Boolean)])];
  const doctorNames = [...new Set(["Megha Patil", ...doctors.map((doctor) => doctor.displayName).filter(Boolean)])];
  res.json({ referralSources, doctors: doctorNames });
});

router.get("/appointments/slots", async (req, res): Promise<void> => {
  const date = typeof req.query.date === "string" ? req.query.date : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    invalid(res, "Choose a valid appointment date.");
    return;
  }
  const slots = await getSlots(date);
  res.json({ items: slots, total: slots.length });
});

router.get("/appointments", async (req, res): Promise<void> => {
  const from = typeof req.query.from === "string" ? req.query.from : clinicDate();
  const to = typeof req.query.to === "string" ? req.query.to : from;
  const status = typeof req.query.status === "string" ? req.query.status : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    invalid(res, "Choose a valid date range.");
    return;
  }
  const filter: Record<string, unknown> = { date: { $gte: from, $lte: to } };
  if (appointmentStatuses.includes(status)) filter.status = status;
  const appointments = await AppointmentModel.find(filter)
    .populate("patientId", "patientId title name dob phone allergies archived")
    .sort({ date: 1, slot: 1, createdAt: 1 })
    .limit(1000)
    .lean();
  const hidePrescribed = req.query.hidePrescribed === "true";
  const prescribedAppointmentIds = hidePrescribed && appointments.length
    ? new Set((await PrescriptionModel.distinct("appointmentId", {
      appointmentId: { $in: appointments.map((appointment) => appointment._id) },
    })).map(String))
    : new Set<string>();
  // Treatment-course sessions stay on the schedule until their own appointment
  // receives a prescription; the shared course prescription alone does not hide them.
  const visibleAppointments = hidePrescribed
    ? appointments.filter((appointment) => !prescribedAppointmentIds.has(String(appointment._id)))
    : appointments;
  res.json({ items: serialize(visibleAppointments), total: visibleAppointments.length });
});

router.post("/appointments", async (req, res): Promise<void> => {
  const parsed = appointmentInput.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, parsed.error.issues[0]?.message ?? "Review the appointment details.");
    return;
  }
  if (!parsed.data.bookingKey || !parsed.data.bookingPayment || !parsed.data.serviceIds?.length) {
    invalid(res, "Select services and record full payment before booking.");
    return;
  }
  if (!parsed.data.doctorName || (parsed.data.doctorName !== "Megha Patil" &&
    !await StaffAccountModel.exists({ profile: "doctor", active: true, displayName: parsed.data.doctorName }))) {
    invalid(res, "Choose an available doctor.");
    return;
  }
  const prior = await AppointmentModel.findOne({ bookingKey: parsed.data.bookingKey }).lean();
  if (prior) {
    if (String(prior.patientId) !== parsed.data.patientId) {
      res.status(409).json({ error: "This booking request has already been used." });
      return;
    }
    res.status(201).json(serialize(prior));
    return;
  }
  const serviceError = await validateActiveServiceIds(parsed.data.serviceIds ?? []);
  if (serviceError) {
    invalid(res, serviceError);
    return;
  }
  const patient = await PatientModel.findById(parsed.data.patientId).select("_id archived");
  if (!patient || patient.archived) {
    res.status(404).json({ error: "Choose an active patient." });
    return;
  }
  if (await isClinicClosed(parsed.data.date)) {
    res.status(409).json({ error: "The clinic is closed on this date." });
    return;
  }
  const isWalkIn = parsed.data.isWalkIn || !parsed.data.slot;
  if (!isWalkIn) {
    const conflict = await validateAndReserveSlot(parsed.data.date, parsed.data.slot!);
    if (conflict) {
      res.status(409).json({ error: conflict });
      return;
    }
  }
  const session = await mongoose.startSession();
  try {
    let result: unknown;
    await session.withTransaction(async () => {
      const settings = await ClinicSettingsModel.findOne({ key: "primary" }).session(session).lean();
      const services = (settings?.services ?? []) as Array<{ id: string; category: string; feePaise: number; active: boolean }>;
      const chosen = parsed.data.serviceIds!.map((id) => services.find((service) => service.id === id && service.active));
      if (chosen.some((service) => !service)) throw Object.assign(new Error("A selected service is no longer available."), { statusCode: 400 });
      const selected = chosen.filter((service): service is NonNullable<typeof service> => Boolean(service));
      const gross = selected.reduce((sum, service) => sum + service.feePaise, 0);
      const payment = parsed.data.bookingPayment!;
      if (payment.discountPaise > gross || payment.totalPaise !== gross - payment.discountPaise) {
        throw Object.assign(new Error("Service prices or the discount changed. Review the total and try again."), { statusCode: 400 });
      }
      const token = isWalkIn ? `W-${String(await nextSequence(`walkin:${parsed.data.date}`, session)).padStart(3, "0")}` : "";
      const [appointment] = await AppointmentModel.create([{
        ...parsed.data,
        slot: isWalkIn ? null : parsed.data.slot,
        scheduledSlot: isWalkIn ? null : parsed.data.slot,
        history: [{ action: "Booked", status: "Booked", date: parsed.data.date, slot: isWalkIn ? null : parsed.data.slot, at: new Date() }],
        token,
        isWalkIn,
      }], { session });
      const invoicePlan = planAppointmentInvoices(selected, payment.discountPaise);
      for (const group of invoicePlan) {
        const bill = await createBillInSession({
          patientId: parsed.data.patientId, walkInName: "", prescriptionId: null,
          discountPaise: group.discountPaise,
          lines: group.services.map((service) => ({ type: "service" as const, serviceId: service.id, quantity: 1, discountPaise: 0 })),
          payments: group.totalPaise > 0 ? [{ mode: payment.mode, amountPaise: group.totalPaise }] : [],
        }, session, group.category);
        await BillModel.updateOne({ _id: bill._id }, { $set: { appointmentId: appointment._id } }, { session });
      }
      result = serialize(appointment.toObject());
    });
    res.status(201).json(result);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      const duplicate = await AppointmentModel.findOne({ bookingKey: parsed.data.bookingKey, patientId: parsed.data.patientId }).lean();
      if (duplicate) { res.status(201).json(serialize(duplicate)); return; }
      res.status(409).json({ error: "This appointment slot was just booked. Choose another time." });
      return;
    }
    throw error;
  } finally {
    await session.endSession();
  }
});

router.put("/appointments/:id", async (req, res): Promise<void> => {
  const parsed = appointmentInput.safeParse(req.body);
  if (!validId(req.params.id) || !parsed.success) {
    invalid(res, parsed.success ? "Appointment not found." : parsed.error.issues[0]?.message ?? "Review the appointment details.");
    return;
  }
  const existing = await AppointmentModel.findById(req.params.id);
  if (!existing) {
    res.status(404).json({ error: "Appointment not found." });
    return;
  }
  const existingServiceIds = new Set(existing.serviceIds ?? []);
  if (await BillModel.exists({ appointmentId: existing._id }) &&
    (String(existing.patientId) !== parsed.data.patientId ||
      JSON.stringify([...existingServiceIds].sort()) !== JSON.stringify([...(parsed.data.serviceIds ?? [])].sort()))) {
    res.status(409).json({ error: "Paid appointment services cannot be changed while rescheduling." });
    return;
  }
  const newlySelectedServiceIds = (parsed.data.serviceIds ?? []).filter((id) => !existingServiceIds.has(id));
  const serviceError = await validateActiveServiceIds(newlySelectedServiceIds);
  if (serviceError) {
    invalid(res, serviceError);
    return;
  }
  if (existing.treatmentPrescriptionId && String(existing.patientId) !== parsed.data.patientId) {
    res.status(409).json({ error: "A treatment session must stay with the patient whose prescription created it." });
    return;
  }
  if (existing.status === "Cancelled" || existing.status === "Completed") {
    res.status(409).json({ error: "Completed or cancelled appointments cannot be rescheduled." });
    return;
  }
  const patient = await PatientModel.findById(parsed.data.patientId).select("_id archived");
  if (!patient || patient.archived) {
    res.status(404).json({ error: "Choose an active patient." });
    return;
  }
  if (await isClinicClosed(parsed.data.date)) {
    res.status(409).json({ error: "The clinic is closed on this date." });
    return;
  }
  const isWalkIn = parsed.data.isWalkIn || !parsed.data.slot;
  if (!isWalkIn) {
    const conflict = await validateAndReserveSlot(parsed.data.date, parsed.data.slot!, req.params.id);
    if (conflict) {
      res.status(409).json({ error: conflict });
      return;
    }
  }
  if (!existing.history.length) {
    existing.history.push({ action: "Schedule before rescheduling", status: existing.status, date: existing.date, slot: existing.slot, at: new Date() });
  }
  existing.patientId = new mongoose.Types.ObjectId(parsed.data.patientId);
  existing.date = parsed.data.date;
  existing.slot = isWalkIn ? null : parsed.data.slot!;
  existing.scheduledSlot = isWalkIn ? null : parsed.data.slot!;
  existing.type = parsed.data.type;
  if (parsed.data.referralSource !== undefined) existing.referralSource = parsed.data.referralSource;
  if (parsed.data.doctorName !== undefined) existing.doctorName = parsed.data.doctorName;
  if (parsed.data.serviceIds !== undefined) existing.serviceIds = parsed.data.serviceIds;
  existing.note = parsed.data.note;
  existing.isWalkIn = isWalkIn;
  existing.history.push({ action: "Rescheduled", status: existing.status, date: parsed.data.date, slot: isWalkIn ? null : parsed.data.slot, at: new Date() });
  existing.token = isWalkIn
    ? `W-${String(await nextSequence(`walkin:${parsed.data.date}`)).padStart(3, "0")}`
    : "";
  await existing.save();
  res.json(serialize(existing.toObject()));
});

router.delete("/appointments/:id", requireAdminOrReceptionist, async (req, res): Promise<void> => {
  const appointmentId = Array.isArray(req.params.id) ? req.params.id[0] ?? "" : req.params.id;
  if (!validId(appointmentId)) {
    res.status(404).json({ error: "Appointment not found." });
    return;
  }

  const session = await mongoose.startSession();
  try {
    let outcome: "deleted" | "missing" = "missing";
    let deletedCounts = { appointments: 0, prescriptions: 0, bills: 0 };
    await session.withTransaction(async () => {
      outcome = "missing";
      deletedCounts = { appointments: 0, prescriptions: 0, bills: 0 };
      const appointment = await AppointmentModel.findById(appointmentId)
        .select("_id treatmentPrescriptionId treatmentPlanId")
        .session(session)
        .lean();
      if (!appointment) return;

      const appointmentIds = new Set<string>([String(appointment._id)]);
      const prescriptionIds = new Set<string>();
      const treatmentPlanIds = new Set<string>();
      if (appointment.treatmentPrescriptionId) prescriptionIds.add(String(appointment.treatmentPrescriptionId));
      if (appointment.treatmentPlanId) treatmentPlanIds.add(String(appointment.treatmentPlanId));

      // A treatment prescription can own many appointment sessions. Resolve the
      // complete course and prescription-version chain before deleting anything.
      let treatmentLinksResolved = false;
      for (let pass = 0; pass < 100; pass += 1) {
        const knownAppointmentIds = [...appointmentIds];
        const knownPrescriptionIds = [...prescriptionIds];
        const knownPlanIds = [...treatmentPlanIds];

        const prescriptionConditions: Record<string, unknown>[] = [
          { appointmentId: { $in: knownAppointmentIds } },
        ];
        if (knownPrescriptionIds.length) {
          prescriptionConditions.push(
            { _id: { $in: knownPrescriptionIds } },
            { previousId: { $in: knownPrescriptionIds } },
          );
        }
        const prescriptions = await PrescriptionModel.find({ $or: prescriptionConditions })
          .select("_id appointmentId previousId treatmentSchedule")
          .session(session)
          .lean();

        const appointmentConditions: Record<string, unknown>[] = [];
        if (knownPrescriptionIds.length || prescriptions.length) {
          appointmentConditions.push({ treatmentPrescriptionId: { $in: [...prescriptionIds] } });
        }
        if (knownPlanIds.length || prescriptions.some((prescription) => prescription.treatmentSchedule?.planId)) {
          appointmentConditions.push({ treatmentPlanId: { $in: [...treatmentPlanIds] } });
        }
        let courseAppointments: Array<Record<string, unknown>> = [];
        if (appointmentConditions.length) {
          courseAppointments = await AppointmentModel.find({ $or: appointmentConditions })
            .select("_id treatmentPrescriptionId treatmentPlanId")
            .session(session)
            .lean();
        }

        const changed = extendAppointmentDeletionGraph(
          { appointmentIds, prescriptionIds, treatmentPlanIds },
          { appointments: courseAppointments, prescriptions },
        );
        if (appointmentIds.size > 1000 || prescriptionIds.size > 1000) {
          throw Object.assign(new Error("This appointment has too many linked records for a safe deletion. No records were changed."), { statusCode: 409 });
        }
        if (!changed) {
          treatmentLinksResolved = true;
          break;
        }
      }
      if (!treatmentLinksResolved) {
        throw Object.assign(new Error("The linked treatment records could not be fully verified. No records were changed."), { statusCode: 409 });
      }

      const appointmentObjectIds = [...appointmentIds].map((id) => new mongoose.Types.ObjectId(id));
      const prescriptionObjectIds = [...prescriptionIds].map((id) => new mongoose.Types.ObjectId(id));
      const linkedBills = await BillModel.find({
        $or: [
          { appointmentId: { $in: appointmentObjectIds } },
          { prescriptionId: { $in: prescriptionObjectIds } },
        ],
      })
        .select("_id invoiceNo splitFromInvoiceNo replacedByInvoiceNos")
        .session(session)
        .lean();
      const billIds = new Set<string>(linkedBills.map((bill) => String(bill._id)));
      const invoiceNumbers = new Set<string>();
      extendInvoiceDeletionGraph({ billIds, invoiceNumbers }, linkedBills);

      // Include split, replacement, and replaced invoices even when those rows
      // no longer carry the original appointment or prescription foreign key.
      let invoiceLinksResolved = invoiceNumbers.size === 0;
      for (let pass = 0; invoiceNumbers.size && pass < 100; pass += 1) {
        const relatedBills = await BillModel.find({
          $or: [
            { invoiceNo: { $in: [...invoiceNumbers] } },
            { splitFromInvoiceNo: { $in: [...invoiceNumbers] } },
            { replacedByInvoiceNos: { $in: [...invoiceNumbers] } },
          ],
        })
          .select("_id invoiceNo splitFromInvoiceNo replacedByInvoiceNos")
          .session(session)
          .lean();
        const changed = extendInvoiceDeletionGraph({ billIds, invoiceNumbers }, relatedBills);
        if (billIds.size > 1000 || invoiceNumbers.size > 1000) {
          throw Object.assign(new Error("This appointment has too many linked invoices for a safe deletion. No records were changed."), { statusCode: 409 });
        }
        if (!changed) {
          invoiceLinksResolved = true;
          break;
        }
      }
      if (!invoiceLinksResolved) {
        throw Object.assign(new Error("The linked invoice records could not be fully verified. No records were changed."), { statusCode: 409 });
      }

      const billObjectIds = [...billIds].map((id) => new mongoose.Types.ObjectId(id));
      if (billObjectIds.length) {
        await ReturnModel.deleteMany(
          { type: "sale", referenceId: { $in: billObjectIds } },
          { session },
        );
        // Keep the inventory ledger and current batch quantities intact, but
        // remove its links and invoice-specific text before deleting invoices.
        await StockMovementModel.updateMany(
          { referenceId: { $in: billObjectIds }, type: { $in: ["sale", "sale_return", "adjustment"] } },
          {
            $set: {
              referenceId: null,
              reason: "Historical movement retained for stock reconciliation after appointment deletion.",
            },
          },
          { session },
        );
      }

      const appointmentDeletion = await AppointmentModel.deleteMany(
        { _id: { $in: appointmentObjectIds } },
        { session },
      );
      const prescriptionDeletion = prescriptionObjectIds.length
        ? await PrescriptionModel.deleteMany({ _id: { $in: prescriptionObjectIds } }, { session })
        : { deletedCount: 0 };
      const billDeletion = billObjectIds.length
        ? await BillModel.deleteMany({ _id: { $in: billObjectIds } }, { session })
        : { deletedCount: 0 };
      deletedCounts = {
        appointments: appointmentDeletion.deletedCount,
        prescriptions: prescriptionDeletion.deletedCount,
        bills: billDeletion.deletedCount,
      };
      outcome = appointmentDeletion.deletedCount ? "deleted" : "missing";
    });

    if (outcome === "missing") {
      res.status(404).json({ error: "Appointment not found." });
      return;
    }
    const countLabel = (count: number, singular: string) => `${count} ${singular}${count === 1 ? "" : "s"}`;
    const deletedSummary = [
      countLabel(deletedCounts.appointments, "appointment"),
      ...(deletedCounts.prescriptions ? [countLabel(deletedCounts.prescriptions, "prescription")] : []),
      countLabel(deletedCounts.bills, "invoice"),
    ].join(", ");
    res.json({
      success: true,
      message: `Permanently deleted ${deletedSummary}, including related payment and return records.`,
    });
  } finally {
    await session.endSession();
  }
});

router.patch("/appointments/:id/status", async (req, res): Promise<void> => {
  const parsed = appointmentStatusInput.safeParse(req.body);
  if (!validId(req.params.id) || !parsed.success) {
    invalid(res, parsed.success ? "Appointment not found." : parsed.error.issues[0]?.message ?? "Choose a valid status.");
    return;
  }
  if (parsed.data.status === "Cancelled" && !parsed.data.reason) {
    invalid(res, "Enter a cancellation reason.");
    return;
  }
  const current = await AppointmentModel.findById(req.params.id).lean();
  if (current && current.status === "Cancelled" && parsed.data.status !== "Cancelled") {
    res.status(409).json({ error: "A cancelled appointment cannot be reopened. Book a new appointment instead." });
    return;
  }
  const appointment = current && await AppointmentModel.findOneAndUpdate(
    { _id: current._id, status: current.status },
    {
      $set: {
        status: parsed.data.status,
        cancelReason: parsed.data.status === "Cancelled" ? parsed.data.reason : "",
        ...(parsed.data.status === "Cancelled" ? { scheduledSlot: current.slot ?? current.scheduledSlot, slot: null } : {}),
      },
      $push: { history: { action: "Status changed", status: parsed.data.status, date: current.date, slot: current.slot ?? current.scheduledSlot, reason: parsed.data.reason, at: new Date() } },
    },
    { returnDocument: "after", runValidators: true },
  ).lean();
  if (!appointment) {
    res.status(404).json({ error: "Appointment not found." });
    return;
  }
  res.json(serialize(appointment));
});

router.get("/followups", async (req, res): Promise<void> => {
  const today = clinicDate();
  const from = typeof req.query.from === "string" ? req.query.from : today;
  const to = typeof req.query.to === "string" ? req.query.to : addDays(today, 30);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    invalid(res, "Choose a valid follow-up date range.");
    return;
  }
  const followups = await PrescriptionModel.find({
    followUpDate: { $gte: from, $lte: to },
  })
    .select("patientId followUpDate isDemo")
    .populate("patientId", "patientId title name phone isDemo")
    .sort({ followUpDate: 1 })
    .lean();
  res.json({ items: serialize(followups), total: followups.length });
});

router.get("/prescriptions", async (req, res): Promise<void> => {
  const patientId = typeof req.query.patientId === "string" ? req.query.patientId : "";
  const filter = {
    ...(patientId && validId(patientId) ? { patientId } : {}),
    ...(req.query.handwritingOnly === "true" ? {
      $or: [
        { "handwriting.0": { $exists: true } },
        { "handwritingPages.0": { $exists: true } },
      ],
    } : {}),
  };
  const prescriptions = await PrescriptionModel.find(filter)
    .select("-handwriting -handwritingPages")
    .populate("patientId", "patientId title name phone allergies")
    .sort({ createdAt: -1 })
    .limit(500)
    .lean();
  const ids = prescriptions.map((prescription) => prescription._id);
  const handwrittenRows = ids.length
    ? await PrescriptionModel.find({
      _id: { $in: ids },
      $or: [
        { "handwriting.0": { $exists: true } },
        { "handwritingPages.0": { $exists: true } },
      ],
    }).select("_id").lean()
    : [];
  const handwrittenSet = new Set(handwrittenRows.map((prescription) => String(prescription._id)));
  const visiblePrescriptions = prescriptions.filter((prescription) =>
    hasStructuredPrescriptionData(prescription) || handwrittenSet.has(String(prescription._id)),
  );
  const visibleIds = visiblePrescriptions.map((prescription) => prescription._id);
  const billedIds = visibleIds.length ? await BillModel.distinct("prescriptionId", { prescriptionId: { $in: visibleIds } }) : [];
  const billedSet = new Set(billedIds.map(String));
  const items = visiblePrescriptions.map((prescription) => ({
    ...prescription,
    hasHandwriting: handwrittenSet.has(String(prescription._id)),
    isHandwrittenOnly: handwrittenSet.has(String(prescription._id)) && !hasStructuredPrescriptionData(prescription),
    isBilled: prescription.billingRevision > 0 || billedSet.has(String(prescription._id)),
  }));
  res.json({ items: serialize(items), total: items.length });
});

router.post("/prescriptions", requirePrescriptionAuthoringAccess, async (req, res): Promise<void> => {
  const parsed = prescriptionInput.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, parsed.error.issues[0]?.message ?? "Review the prescription.");
    return;
  }
  const patient = await PatientModel.findById(parsed.data.patientId).select("_id archived");
  if (!patient || patient.archived) {
    res.status(404).json({ error: "Choose an active patient." });
    return;
  }
  const serviceError = await validateActiveServiceIds(parsed.data.serviceIds ?? []);
  if (serviceError) {
    invalid(res, serviceError);
    return;
  }
  if (parsed.data.appointmentId) {
    if (!validId(parsed.data.appointmentId)) {
      invalid(res, "Choose a valid appointment.");
      return;
    }
    const appointment = await AppointmentModel.findById(parsed.data.appointmentId).select("patientId status");
    if (!appointment || String(appointment.patientId) !== parsed.data.patientId || ["Cancelled", "No-show"].includes(appointment.status)) {
      invalid(res, "The appointment does not belong to this patient or is no longer active.");
      return;
    }
  }
  const treatmentSchedule = parsed.data.treatmentSchedule;
  let sessionDates: string[] = [];
  let treatmentServiceNames: string[] = [];
  let treatmentPlanId = "";
  if (treatmentSchedule) {
    if (req.admin?.role !== "admin" && !req.admin?.modules.includes("appointments")) {
      res.status(403).json({ error: "Appointment access is required to book treatment sessions." });
      return;
    }
    try {
      sessionDates = treatmentSessionDates(treatmentSchedule);
    } catch (error) {
      invalid(res, error instanceof Error ? error.message : "Review the treatment session schedule.");
      return;
    }
    if (treatmentSchedule.firstDate < clinicDate()) {
      invalid(res, "The first treatment session cannot be in the past.");
      return;
    }
    const clinicSettings = await ClinicSettingsModel.findOne({ key: "primary" }).select("services weeklyOff holidays hours").lean();
    if (!clinicSettings) {
      res.status(503).json({ error: "Clinic settings are not available for treatment scheduling." });
      return;
    }
    const selectedServices = (clinicSettings.services as Array<{ id: string; name: string; category?: string; active: boolean }>)
      .filter((service) => parsed.data.serviceIds?.includes(service.id) && service.active);
    const treatmentServices = selectedServices.filter((service) => service.category !== "consultation");
    if (treatmentServices.length === 0) {
      invalid(res, "Select at least one procedure before scheduling treatment sessions.");
      return;
    }
    treatmentServiceNames = treatmentServices.map((service) => service.name);
    const [open, close] = [clinicSettings.hours?.open, clinicSettings.hours?.close];
    if (open && close && (treatmentSchedule.slot < open || treatmentSchedule.slot >= close)) {
      res.status(409).json({ error: "The treatment time is outside the clinic's configured hours." });
      return;
    }
    const closedDates = sessionDates.filter((date) => {
      const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
      return clinicSettings.weeklyOff.includes(weekday) || clinicSettings.holidays.includes(date);
    });
    if (closedDates.length) {
      res.status(409).json({ error: `The clinic is closed on: ${closedDates.join(", ")}. Change the course dates before saving.` });
      return;
    }
    const conflicts = await AppointmentModel.find({
      date: { $in: sessionDates },
      slot: treatmentSchedule.slot,
      status: { $ne: "Cancelled" },
    }).select("date").lean();
    if (conflicts.length) {
      const conflictDates = [...new Set(conflicts.map((appointment) => appointment.date))];
      res.status(409).json({ error: `That time is already booked on: ${conflictDates.join(", ")}. Choose another time before saving.` });
      return;
    }
    treatmentPlanId = randomUUID();
  }
  const prescriptionData = {
    ...parsed.data,
    handwriting: parsed.data.handwritingPages
      ? parsed.data.handwritingPages[0] ?? []
      : parsed.data.handwriting ?? [],
    handwritingPages: parsed.data.handwritingPages
      ?? (parsed.data.handwriting?.length ? [parsed.data.handwriting] : []),
    items: parsed.data.items.map((item) => ({ ...item, quantity: calculatedQuantity(item) })),
  };
  const createdAt = new Date();
  const createdLocalDate = clinicDate(createdAt);
  const prescriptionNo = await nextPrescriptionNumber(createdLocalDate, createdAt);
  let prescription: Record<string, unknown> = {};
  let treatmentAppointments: Array<Record<string, unknown>> = [];
  if (treatmentSchedule) {
    const databaseSession = await mongoose.startSession();
    try {
      await databaseSession.withTransaction(async () => {
        const scheduleForStorage = {
          planId: treatmentPlanId,
          ...treatmentSchedule,
          sessionCount: sessionDates.length,
        };
        const [createdPrescription] = await PrescriptionModel.create([{
          ...prescriptionData,
          treatmentSchedule: scheduleForStorage,
          prescriptionNo,
          createdLocalDate,
          createdAt,
          version: 1,
        }], { session: databaseSession });
        if (!createdPrescription) throw new Error("Prescription could not be created.");
        prescription = createdPrescription.toObject();
        const appointmentDrafts = sessionDates.map((date, index) => ({
          patientId: parsed.data.patientId,
          treatmentPrescriptionId: createdPrescription._id,
          treatmentPlanId,
          sessionNumber: index + 1,
          sessionCount: sessionDates.length,
          date,
          slot: treatmentSchedule.slot,
          scheduledSlot: treatmentSchedule.slot,
          type: "Procedure" as const,
          status: "Booked" as const,
          note: `Treatment session ${index + 1} of ${sessionDates.length}: ${treatmentServiceNames.slice(0, 5).join(", ")}${treatmentServiceNames.length > 5 ? ` +${treatmentServiceNames.length - 5} more` : ""}`,
          token: "",
          isWalkIn: false,
          history: [{ action: "Treatment session booked", status: "Booked", date, slot: treatmentSchedule.slot, at: createdAt }],
          isDemo: false,
        }));
        const createdAppointments = await AppointmentModel.create(appointmentDrafts, { session: databaseSession, ordered: true });
        treatmentAppointments = createdAppointments.map((appointment) => appointment.toObject());
      });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === 11000) {
        res.status(409).json({ error: "A treatment session time was booked at the same time. Choose another time and retry; no sessions were saved." });
        return;
      }
      throw error;
    } finally {
      await databaseSession.endSession();
    }
  } else {
    const [createdPrescription] = await PrescriptionModel.create([{
      ...prescriptionData,
      prescriptionNo,
      createdLocalDate,
      createdAt,
      version: 1,
    }]);
    if (!createdPrescription) throw new Error("Prescription could not be created.");
    prescription = createdPrescription.toObject();
  }
  await markAppointmentComplete(parsed.data.appointmentId);
  res.status(201).json(serialize({
    ...prescription,
    treatmentAppointments,
  }));
});

router.get("/prescriptions/:id", async (req, res): Promise<void> => {
  if (!validId(req.params.id)) {
    res.status(404).json({ error: "Prescription not found." });
    return;
  }
  const prescription = await PrescriptionModel.findById(req.params.id)
    .populate("patientId", "patientId title name phone allergies")
    .lean();
  if (!prescription) {
    res.status(404).json({ error: "Prescription not found." });
    return;
  }
  res.json(serialize({
    ...prescription,
    isHandwrittenOnly: !hasStructuredPrescriptionData(prescription),
    isBilled: await prescriptionIsBilled(prescription._id, prescription.billingRevision),
  }));
});

router.put("/prescriptions/:id", async (req, res): Promise<void> => {
  const prescriptionId = Array.isArray(req.params.id) ? req.params.id[0] ?? "" : req.params.id;
  const parsed = prescriptionInput.safeParse(req.body);
  if (!validId(prescriptionId) || !parsed.success) {
    invalid(res, parsed.success ? "Prescription not found." : parsed.error.issues[0]?.message ?? "Review the prescription.");
    return;
  }
  const existing = await PrescriptionModel.findById(prescriptionId);
  if (!existing) {
    res.status(404).json({ error: "Prescription not found." });
    return;
  }
  if (await prescriptionIsBilled(existing._id, existing.billingRevision)) {
    res.status(409).json({ error: "This prescription has been billed and can no longer be edited." });
    return;
  }
  if (parsed.data.appointmentId) {
    const appointment = validId(parsed.data.appointmentId)
      ? await AppointmentModel.findById(parsed.data.appointmentId).select("patientId status")
      : null;
    if (!appointment || String(appointment.patientId) !== parsed.data.patientId || ["Cancelled", "No-show"].includes(appointment.status)) {
      invalid(res, "The appointment does not belong to this patient or is no longer active.");
      return;
    }
  }
  const patient = await PatientModel.findById(parsed.data.patientId).select("_id archived");
  if (!patient || patient.archived) {
    res.status(404).json({ error: "Choose an active patient." });
    return;
  }
  if (parsed.data.serviceIds) {
    const serviceError = await validateActiveServiceIds(parsed.data.serviceIds);
    if (serviceError) {
      invalid(res, serviceError);
      return;
    }
  }
  const prescriptionData = {
    ...parsed.data,
    handwriting: parsed.data.handwritingPages
      ? parsed.data.handwritingPages[0] ?? []
      : parsed.data.handwriting ?? existing.handwriting ?? [],
    handwritingPages: parsed.data.handwritingPages
      ?? existing.handwritingPages
      ?? (existing.handwriting.length ? [existing.handwriting] : []),
    serviceIds: parsed.data.serviceIds ?? existing.serviceIds ?? [],
    items: parsed.data.items.map((item) => ({ ...item, quantity: calculatedQuantity(item) })),
  };
  const sameDay = existing.createdLocalDate === clinicDate();
  if (sameDay || req.admin?.profile === "receptionist" || req.admin?.role === "receptionist") {
    existing.set(prescriptionData);
    await existing.save();
    await markAppointmentComplete(parsed.data.appointmentId);
    res.json(serialize(existing.toObject()));
    return;
  }
  const versionCreatedAt = new Date();
  const versionLocalDate = clinicDate(versionCreatedAt);
  const version = await PrescriptionModel.create({
    ...prescriptionData,
    ...(existing.treatmentSchedule ? { treatmentSchedule: existing.treatmentSchedule } : {}),
    prescriptionNo: existing.prescriptionNo || await nextPrescriptionNumber(versionLocalDate, versionCreatedAt),
    createdLocalDate: versionLocalDate,
    createdAt: versionCreatedAt,
    version: existing.version + 1,
    previousId: existing._id,
    isDemo: existing.isDemo,
  });
  await markAppointmentComplete(parsed.data.appointmentId);
  res.json(serialize(version.toObject()));
});

router.delete("/prescriptions/:id", requireAdmin, async (req, res): Promise<void> => {
  const prescriptionId = Array.isArray(req.params.id) ? req.params.id[0] ?? "" : req.params.id;
  if (!validId(prescriptionId)) {
    res.status(404).json({ error: "Prescription not found." });
    return;
  }

  const session = await mongoose.startSession();
  try {
    let outcome: "deleted" | "missing" | "billed" = "missing";
    await session.withTransaction(async () => {
      outcome = "missing";
      const prescription = await PrescriptionModel.findById(prescriptionId).session(session);
      if (!prescription) return;
      if (prescription.billingRevision > 0 || await BillModel.exists({ prescriptionId: prescription._id }).session(session)) {
        outcome = "billed";
        return;
      }
      const deletion = await PrescriptionModel.deleteOne({ _id: prescription._id }, { session });
      outcome = deletion.deletedCount ? "deleted" : "missing";
    });

    if (outcome === "missing") {
      res.status(404).json({ error: "Prescription not found." });
      return;
    }
    if (outcome === "billed") {
      res.status(409).json({ error: "This prescription has invoice history and cannot be deleted." });
      return;
    }
    res.json({ success: true, message: "Unbilled prescription permanently deleted." });
  } finally {
    await session.endSession();
  }
});

router.put("/prescriptions/:id/handwriting", requireDoctorOrAdmin, async (req, res): Promise<void> => {
  const prescriptionId = Array.isArray(req.params.id) ? req.params.id[0] ?? "" : req.params.id;
  if (!validId(prescriptionId) || !Array.isArray(req.body?.handwriting)) {
    invalid(res, "Choose a prescription and provide handwriting.");
    return;
  }
  const parsed = prescriptionInput.shape.handwriting.safeParse(req.body.handwriting);
  if (!parsed.success || !parsed.data) {
    invalid(res, parsed.success ? "Provide handwriting." : parsed.error.issues[0]?.message ?? "Review the handwriting.");
    return;
  }
  const parsedPages = req.body.handwritingPages === undefined
    ? undefined
    : prescriptionInput.shape.handwritingPages.safeParse(req.body.handwritingPages);
  if (parsedPages && !parsedPages.success) {
    invalid(res, parsedPages.error.issues[0]?.message ?? "Review the handwriting pages.");
    return;
  }
  const pages = parsedPages?.success
    ? parsedPages.data ?? []
    : parsed.data.length ? [parsed.data] : [];
  const firstPage = pages[0] ?? [];
  const parsedServiceIds = req.body.serviceIds === undefined
    ? undefined
    : prescriptionInput.shape.serviceIds.safeParse(req.body.serviceIds);
  if (parsedServiceIds && !parsedServiceIds.success) {
    invalid(res, parsedServiceIds.error.issues[0]?.message ?? "Review the selected clinic services.");
    return;
  }
  if (parsedServiceIds?.success) {
    const serviceError = await validateActiveServiceIds(parsedServiceIds.data ?? []);
    if (serviceError) {
      invalid(res, serviceError);
      return;
    }
  }
  const existing = await PrescriptionModel.findById(prescriptionId);
  if (!existing) {
    res.status(404).json({ error: "Prescription not found." });
    return;
  }
  if (await prescriptionIsBilled(existing._id, existing.billingRevision)) {
    res.status(409).json({ error: "This prescription has been billed and can no longer be edited." });
    return;
  }
  if (existing.createdLocalDate === clinicDate()) {
    existing.set({
      handwriting: firstPage,
      handwritingPages: pages,
      ...(parsedServiceIds?.success ? { serviceIds: parsedServiceIds.data ?? [] } : {}),
    });
    await existing.save();
    res.json(serialize(existing.toObject()));
    return;
  }
  const copy = existing.toObject();
  const { _id: originalId, createdAt: _created, updatedAt: _updated, __v: _revision, billingRevision: _billingRevision, ...clinicalData } = copy;
  const versionCreatedAt = new Date();
  const versionLocalDate = clinicDate(versionCreatedAt);
  const version = await PrescriptionModel.create({
    ...clinicalData,
    prescriptionNo: existing.prescriptionNo || await nextPrescriptionNumber(versionLocalDate, versionCreatedAt),
    handwriting: firstPage,
    handwritingPages: pages,
    ...(parsedServiceIds?.success ? { serviceIds: parsedServiceIds.data ?? [] } : {}),
    createdLocalDate: versionLocalDate,
    createdAt: versionCreatedAt,
    version: existing.version + 1,
    previousId: originalId,
  });
  res.json(serialize(version.toObject()));
});

router.delete("/prescriptions/:id/handwriting", requireDoctorOrAdmin, async (req, res): Promise<void> => {
  const prescriptionId = Array.isArray(req.params.id) ? req.params.id[0] ?? "" : req.params.id;
  if (!validId(prescriptionId)) {
    res.status(404).json({ error: "Prescription not found." });
    return;
  }
  const prescription = await PrescriptionModel.findById(prescriptionId);
  if (!prescription) {
    res.status(404).json({ error: "Prescription not found." });
    return;
  }
  if (await prescriptionIsBilled(prescription._id, prescription.billingRevision)) {
    res.status(409).json({ error: "This prescription has been billed and can no longer be edited." });
    return;
  }
  prescription.set({ handwriting: [], handwritingPages: [] });
  await prescription.save();
  res.json({ success: true, message: "Saved handwriting removed. Prescription details were kept." });
});

router.get("/templates", async (_req, res): Promise<void> => {
  const templates = await TemplateModel.find().sort({ name: 1 }).lean();
  res.json({ items: serialize(templates), total: templates.length });
});

router.post("/templates", async (req, res): Promise<void> => {
  const parsed = templateInput.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, parsed.error.issues[0]?.message ?? "Review the template.");
    return;
  }
  const template = await TemplateModel.create(parsed.data);
  res.status(201).json(serialize(template.toObject()));
});

router.put("/templates/:id", async (req, res): Promise<void> => {
  const parsed = templateInput.safeParse(req.body);
  if (!validId(req.params.id) || !parsed.success) {
    invalid(res, parsed.success ? "Template not found." : parsed.error.issues[0]?.message ?? "Review the template.");
    return;
  }
  const template = await TemplateModel.findByIdAndUpdate(
    req.params.id,
    { $set: parsed.data },
    { returnDocument: "after", runValidators: true },
  ).lean();
  if (!template) {
    res.status(404).json({ error: "Template not found." });
    return;
  }
  res.json(serialize(template));
});

router.delete("/templates/:id", async (req, res): Promise<void> => {
  if (!validId(req.params.id)) {
    res.status(404).json({ error: "Template not found." });
    return;
  }
  const template = await TemplateModel.findByIdAndDelete(req.params.id).select("_id");
  if (!template) {
    res.status(404).json({ error: "Template not found." });
    return;
  }
  res.json({ success: true, message: "Prescription template deleted." });
});

export default router;
