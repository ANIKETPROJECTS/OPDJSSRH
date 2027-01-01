import { z } from "zod/v4";

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optionalText = z.string().trim().max(3000).optional().default("");
const patientTitle = z.enum(["Mr", "Mrs", "Miss", "Baby"]);

export const patientInput = z
  .object({
    name: z.string().trim().min(1).max(120),
    phone: z.string().trim().min(1).max(30),
    title: patientTitle.optional(),
    gender: z.enum(["Female", "Male", "Other"]).nullable().optional().default(null),
    age: z.number().int().min(0).max(120).nullable().optional().default(null),
    dob: dateString.nullable().optional(),
    address: z.string().trim().max(1000).optional().default(""),
    email: z.string().trim().max(254).optional().default(""),
    bloodGroup: z.string().trim().max(8).optional().default(""),
    allergies: z.array(z.string().trim().min(1).max(160)).max(100).optional().default([]),
    medicalHistory: optionalText,
    currentMedicines: optionalText,
    skinType: z.string().trim().max(120).optional().default(""),
    referralSource: z.string().trim().max(120).optional().default(""),
    notes: optionalText,
  });
export const patientCreateInput = patientInput.extend({ title: patientTitle });

export const appointmentInput = z.object({
  patientId: z.string().min(1),
  date: dateString,
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  type: z.enum(["New consultation", "Follow-up", "Procedure", "Laser session"]),
  serviceIds: z.array(z.string().min(1).max(100)).max(100).optional()
    .refine((ids) => ids === undefined || new Set(ids).size === ids.length, "Choose each clinic service only once."),
  note: z.string().trim().max(1000).optional().default(""),
  isWalkIn: z.boolean().optional().default(false),
  referralSource: z.string().trim().max(120).optional(),
  doctorName: z.string().trim().max(120).optional(),
  bookingKey: z.string().min(1).max(100).optional(),
  bookingPayment: z.object({
    mode: z.enum(["Cash", "UPI", "Card", "Credit", "Debit", "Bank transfer"]),
    discountPaise: z.number().int().min(0),
    totalPaise: z.number().int().min(0),
  }).optional(),
});

export const appointmentStatusInput = z.object({
  status: z.enum(["Booked", "Waiting", "In consultation", "Completed", "Cancelled", "No-show"]),
  reason: z.string().trim().max(500).optional().default(""),
});

export const prescriptionItemInput = z.object({
  medicineId: z.string().nullable().optional(),
  medicineName: z.string().trim().min(1).max(200),
  dose: z.string().trim().max(120).optional().default(""),
  frequency: z.string().trim().max(120).optional().default(""),
  timing: z.string().trim().max(120).optional().default(""),
  duration: z.string().trim().max(120).optional().default(""),
  quantity: z.number().int().min(1).max(10000),
  instructions: z.string().trim().max(500).optional().default(""),
  purchaseSource: z.enum(["clinic", "outside"]).optional().default("clinic"),
});

const handwritingStrokeInput = z.object({
  width: z.number().int().min(1).max(12),
  color: z.enum(["#152b30", "#1d4ed8", "#d14343", "#26805a", "#7655a0"]).optional(),
  points: z.array(z.object({
    x: z.number().int().min(0).max(10000),
    y: z.number().int().min(0).max(10000),
    pressure: z.number().int().min(0).max(1000),
  })).min(1).max(1500),
});

const handwritingPageInput = z.array(handwritingStrokeInput)
  .max(600)
  .refine((strokes) => strokes.reduce((sum, stroke) => sum + stroke.points.length, 0) <= 8000, "Handwriting exceeds the page limit.");

const treatmentScheduleInput = z.object({
  firstDate: dateString,
  durationDays: z.number().int().min(1).max(90),
  frequency: z.enum(["daily", "alternateDays", "selectedWeekdays"]),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
}).superRefine((schedule, context) => {
  if (schedule.frequency === "selectedWeekdays" && (!schedule.weekdays || schedule.weekdays.length === 0)) {
    context.addIssue({ code: "custom", path: ["weekdays"], message: "Choose at least one weekday." });
  }
  if (schedule.weekdays && new Set(schedule.weekdays).size !== schedule.weekdays.length) {
    context.addIssue({ code: "custom", path: ["weekdays"], message: "Choose each weekday only once." });
  }
});

export const prescriptionInput = z.object({
  patientId: z.string().min(1),
  appointmentId: z.string().nullable().optional(),
  complaints: optionalText,
  findings: optionalText,
  diagnosis: optionalText,
  advice: optionalText,
  followUpDate: dateString.nullable().optional(),
  treatmentSchedule: treatmentScheduleInput.optional(),
  serviceIds: z.array(z.string().min(1).max(100)).max(100).optional(),
  handwriting: z.array(handwritingStrokeInput).max(600).refine((strokes) => strokes.reduce((sum, stroke) => sum + stroke.points.length, 0) <= 8000, "Handwriting exceeds the page limit.").optional(),
  handwritingPages: z.array(handwritingPageInput).max(10).optional(),
  items: z.array(prescriptionItemInput).max(100).optional().default([]),
});

export const templateInput = z.object({
  name: z.string().trim().min(1).max(100),
  diagnosis: optionalText,
  advice: optionalText,
  items: z.array(prescriptionItemInput).max(100).default([]),
});

export const medicineInput = z.object({
  name: z.string().trim().min(1).max(200),
  genericName: z.string().trim().max(200).optional().default(""),
  manufacturer: z.string().trim().max(200).optional().default(""),
  category: z.string().trim().min(1).max(80),
  unit: z.string().trim().min(1).max(40),
  packSize: z.number().int().min(1).max(100000),
  hsn: z.string().trim().max(20).optional().default(""),
  gstPercent: z.number().min(0).max(100).optional().default(0),
  schedule: z.enum(["none", "H", "H1"]).optional().default("none"),
  rack: z.string().trim().max(80).optional().default(""),
  reorderLevel: z.number().int().min(0).optional().default(0),
  active: z.boolean().optional().default(true),
});

export const supplierInput = z.object({
  name: z.string().trim().min(1).max(160),
  contactPerson: z.string().trim().max(120).optional().default(""),
  phone: z.string().trim().max(30).optional().default(""),
  contactPersons: z.array(z.string().trim().max(120)).max(20).optional().default([]),
  phoneNumbers: z.array(z.string().trim().max(30)).max(20).optional().default([]),
  gstin: z.string().trim().max(20).optional().default(""),
  drugLicence: z.string().trim().max(50).optional().default(""),
  fssaiLicence: z.string().trim().max(50).optional().default(""),
  email: z.string().trim().max(160).email().or(z.literal("")).optional().default(""),
  address: z.string().trim().max(1000).optional().default(""),
});

export const paymentLineInput = z.object({
  mode: z.enum(["Cash", "UPI", "Card", "Credit", "Debit", "Bank transfer"]),
  amountPaise: z.number().int().positive(),
  paidAt: dateString.optional(),
});

const purchaseItemInput = z.object({
  medicineId: z.string().optional().default(""),
  medicineName: z.string().trim().max(200).optional().default(""),
  category: z.string().trim().min(1).max(80).optional(),
  hsn: z.string().trim().max(20).optional().default(""),
  packSize: z.string().trim().max(80).optional().default(""),
  unitsPerPack: z.number().int().min(1).max(100000).optional().default(1),
  batchNo: z.string().trim().max(80).optional().default(""),
  expiry: dateString,
  quantity: z.number().int().positive(),
  freeQuantity: z.number().int().min(0).optional().default(0),
  purchaseRatePaise: z.number().int().min(0),
  mrpPaise: z.number().int().min(0),
  ptrPaise: z.number().int().min(0).nullable().optional().default(null),
  ptsPaise: z.number().int().min(0).nullable().optional().default(null),
  sellingPricePaise: z.number().int().min(0),
  discountPaise: z.number().int().min(0).optional().default(0),
  discountPercent: z.number().min(0).max(100).optional().default(0),
  gstPercent: z.number().min(0).max(100).optional().default(0),
  cgstPercent: z.number().min(0).max(100).optional().default(0),
  sgstPercent: z.number().min(0).max(100).optional().default(0),
  igstPercent: z.number().min(0).max(100).optional().default(0),
  cgstPaise: z.number().int().min(0).optional(),
  sgstPaise: z.number().int().min(0).optional(),
}).superRefine((item, context) => {
  if (item.cgstPercent + item.sgstPercent + item.igstPercent > 100) {
    context.addIssue({code: z.ZodIssueCode.custom, message: "Combined GST percentages cannot exceed 100."});
  }
});

export const purchaseInput = z.object({
  supplierId: z.string().optional().default(""),
  newSupplier: supplierInput.optional(),
  invoiceExtractionId: z.string().optional(),
  invoiceNo: z.string().trim().min(1).max(80),
  grnNo: z.string().trim().max(40).optional().default(""),
  date: dateString,
  dueDate: dateString.nullable().optional().default(null),
  items: z.array(purchaseItemInput).min(1).max(200),
  discountPaise: z.number().int().min(0).optional().default(0),
  otherTaxPaise: z.number().int().min(0).max(100_000_000).optional().default(0),
  roundOffPaise: z.number().int().min(-100_000_000).max(100_000_000).optional().default(0),
  payments: z.array(paymentLineInput).optional().default([]),
});

export const paymentInput = z.object({
  payments: z.array(paymentLineInput).min(1).max(3),
});

export const returnInput = z.object({
  items: z.array(z.object({
    batchId: z.string().min(1),
    quantity: z.number().int().positive(),
  })).min(1).max(100),
  reason: z.string().trim().min(1).max(500),
});

export const stockAdjustmentInput = z.object({
  batchId: z.string().min(1),
  quantityChange: z.number().int().refine((value) => value !== 0, "Adjustment cannot be zero."),
  reason: z.string().trim().min(1).max(500),
});

export const billLineInput = z.object({
  type: z.enum(["medicine", "service"]),
  medicineId: z.string().nullable().optional(),
  serviceId: z.string().nullable().optional(),
  batchId: z.string().nullable().optional(),
  quantity: z.number().int().positive().max(10000),
  unitPricePaise: z.number().int().min(0).optional(),
  discountPaise: z.number().int().min(0).optional().default(0),
});

export const billInput = z.object({
  patientId: z.string().nullable().optional(),
  walkInName: z.string().trim().max(120).optional().default(""),
  prescriptionId: z.string().nullable().optional(),
  discountPaise: z.number().int().min(0).optional().default(0),
  lines: z.array(billLineInput).min(1).max(200),
  payments: z.array(paymentLineInput).optional().default([]),
});

export const reasonInput = z.object({
  reason: z.string().trim().min(1).max(500),
});

export const csvImportInput = z.object({
  csv: z.string().min(1).max(2_000_000),
});

