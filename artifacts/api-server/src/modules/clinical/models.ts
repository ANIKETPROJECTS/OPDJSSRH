import mongoose, { Schema } from "mongoose";

const patientSchema = new Schema(
  {
    patientId: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    title: { type: String, enum: ["Mr", "Mrs", "Miss", "Baby", null], default: null },
    phone: { type: String, required: true, trim: true, index: true },
    gender: { type: String, enum: ["Female", "Male", "Other", null], default: null },
    age: { type: Number, min: 0, max: 120, default: null },
    dob: { type: String, default: null },
    address: { type: String, default: "" },
    email: { type: String, default: "" },
    bloodGroup: { type: String, default: "" },
    allergies: { type: [String], default: [] },
    medicalHistory: { type: String, default: "" },
    currentMedicines: { type: String, default: "" },
    skinType: { type: String, default: "" },
    referralSource: { type: String, default: "" },
    notes: { type: String, default: "" },
    archived: { type: Boolean, default: false },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);
patientSchema.index({ name: "text", phone: "text", patientId: "text" });

const appointmentSchema = new Schema(
  {
    patientId: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
    treatmentPrescriptionId: { type: Schema.Types.ObjectId, ref: "Prescription", default: null, index: true },
    treatmentPlanId: { type: String, default: "" },
    sessionNumber: { type: Number, default: null },
    sessionCount: { type: Number, default: null },
    date: { type: String, required: true, index: true },
    slot: { type: String, default: null },
    scheduledSlot: { type: String, default: null },
    history: {
      type: [new Schema({
        action: { type: String, required: true },
        status: { type: String, required: true },
        date: { type: String, default: "" },
        slot: { type: String, default: null },
        reason: { type: String, default: "" },
        at: { type: Date, default: Date.now },
      }, { _id: false })],
      default: [],
    },
    token: { type: String, default: "" },
    type: {
      type: String,
      enum: ["New consultation", "Follow-up", "Procedure", "Laser session"],
      required: true,
    },
    serviceIds: { type: [String], default: [] },
    referralSource: { type: String, trim: true, default: "" },
    doctorName: { type: String, trim: true, default: "" },
    bookingKey: { type: String },
    status: {
      type: String,
      enum: ["Booked", "Waiting", "In consultation", "Completed", "Cancelled", "No-show"],
      required: true,
      default: "Booked",
    },
    note: { type: String, default: "" },
    cancelReason: { type: String, default: "" },
    isWalkIn: { type: Boolean, default: false },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);
appointmentSchema.index(
  { date: 1, slot: 1 },
  { unique: true, partialFilterExpression: { slot: { $type: "string" } } },
);
appointmentSchema.index({ bookingKey: 1 }, { unique: true, partialFilterExpression: { bookingKey: { $type: "string" } } });

const prescriptionItemSchema = new Schema(
  {
    medicineId: { type: Schema.Types.ObjectId, ref: "Medicine", default: null },
    medicineName: { type: String, required: true },
    dose: { type: String, default: "" },
    frequency: { type: String, default: "" },
    timing: { type: String, default: "" },
    duration: { type: String, default: "" },
    quantity: { type: Number, min: 1, default: undefined },
    instructions: { type: String, default: "" },
    purchaseSource: { type: String, enum: ["clinic", "outside"], default: undefined },
  },
  { _id: false },
);

const treatmentScheduleSchema = new Schema(
  {
    planId: { type: String, required: true },
    firstDate: { type: String, required: true },
    durationDays: { type: Number, required: true, min: 1, max: 90 },
    frequency: { type: String, enum: ["daily", "alternateDays", "selectedWeekdays"], required: true },
    weekdays: { type: [Number], default: undefined },
    slot: { type: String, required: true },
    sessionCount: { type: Number, required: true, min: 1, max: 90 },
  },
  { _id: false },
);

const prescriptionSchema = new Schema(
  {
    prescriptionNo: { type: String, default: "" },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
    appointmentId: { type: Schema.Types.ObjectId, ref: "Appointment", default: null },
    complaints: { type: String, default: "" },
    findings: { type: String, default: "" },
    diagnosis: { type: String, default: "" },
    handwriting: { type: [Schema.Types.Mixed], default: [] },
    handwritingPages: { type: [[Schema.Types.Mixed]], default: [] },
    advice: { type: String, default: "" },
    followUpDate: { type: String, default: null, index: true },
    treatmentSchedule: { type: treatmentScheduleSchema, default: null },
    serviceIds: { type: [String], default: [] },
    items: { type: [prescriptionItemSchema], default: [] },
    version: { type: Number, required: true, default: 1 },
    previousId: { type: Schema.Types.ObjectId, ref: "Prescription", default: null },
    billingRevision: { type: Number, default: 0 },
    createdLocalDate: { type: String, required: true },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);

const templateSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    diagnosis: { type: String, default: "" },
    items: { type: [prescriptionItemSchema], default: [] },
    advice: { type: String, default: "" },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const PatientModel = mongoose.models.Patient ?? mongoose.model("Patient", patientSchema);
export const AppointmentModel =
  mongoose.models.Appointment ?? mongoose.model("Appointment", appointmentSchema);
export const PrescriptionModel =
  mongoose.models.Prescription ?? mongoose.model("Prescription", prescriptionSchema);
export const TemplateModel = mongoose.models.Template ?? mongoose.model("Template", templateSchema);
