import mongoose, { Schema } from "mongoose";

const adminSchema = new Schema(
  {
    singleton: { type: String, required: true, unique: true, default: "primary" },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    sessionVersion: { type: Number, required: true, default: 0 },
    failedAttempts: { type: Number, required: true, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true },
);

const receptionistAccountSchema = new Schema(
  {
    singleton: { type: String, required: true, unique: true, default: "tanya" },
    displayName: { type: String, required: true, default: "Madhuri Receptionist" },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    displayIdentifier: { type: String, required: true, default: "madhuri@gmail.com" },
    passwordHash: { type: String, required: true },
    passwordSecretSyncVersion: { type: Number, required: true, default: 0 },
    sessionVersion: { type: Number, required: true, default: 0 },
    failedAttempts: { type: Number, required: true, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true },
);

const serviceSchema = new Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, enum: ["consultation", "procedure", "other"], default: "other" },
    feePaise: { type: Number, required: true, min: 0 },
    gstPercent: { type: Number, required: true, min: 0, max: 100 },
    active: { type: Boolean, required: true, default: true },
  },
  { _id: false },
);

const settingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: "primary" },
    clinic: {
      name: { type: String, required: true, default: "SkinVeda Skin, Hair and Laser Clinic" },
      address: { type: String, default: "" },
      phone: { type: String, default: "" },
      gstin: { type: String, default: "" },
      drugLicenceNumber: { type: String, default: "" },
    },
    doctor: {
      name: { type: String, default: "" },
      qualification: { type: String, default: "" },
      registrationNumber: { type: String, default: "" },
    },
    hours: {
      open: { type: String, default: "" },
      close: { type: String, default: "" },
    },
    slotMinutes: { type: Number, required: true, default: 15, min: 5, max: 240 },
    weeklyOff: { type: [Number], required: true, default: [] },
    holidays: { type: [String], required: true, default: [] },
    services: { type: [serviceSchema], required: true, default: [] },
    printPreferences: {
      prescriptionPaper: { type: String, enum: ["A4", "A5"], required: true, default: "A4" },
    },
  },
  { timestamps: true, minimize: false },
);

const patientSchema = new Schema(
  {
    patientId: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true, index: true },
    gender: { type: String, enum: ["Female", "Male", "Other", null], default: null },
    age: { type: Number, min: 0, max: 125, default: null },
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
    date: { type: String, required: true, index: true },
    slot: { type: String, default: null },
    scheduledSlot: { type: String, default: null },
    history: { type: [new Schema({
      action: { type: String, required: true },
      status: { type: String, required: true },
      date: { type: String, default: "" },
      slot: { type: String, default: null },
      reason: { type: String, default: "" },
      at: { type: Date, default: Date.now },
    }, { _id: false })], default: [] },
    token: { type: String, required: true },
    type: {
      type: String,
      enum: ["New consultation", "Follow-up", "Procedure", "Laser session"],
      required: true,
    },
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

const prescriptionItemSchema = new Schema(
  {
    medicineId: { type: Schema.Types.ObjectId, ref: "Medicine", default: null },
    medicineName: { type: String, required: true },
    dose: { type: String, default: "" },
    frequency: { type: String, default: "" },
    timing: { type: String, default: "" },
    duration: { type: String, default: "" },
    quantity: { type: Number, required: true, min: 1 },
    instructions: { type: String, default: "" },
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
    vitals: { type: Schema.Types.Mixed, default: {} },
    procedures: { type: String, default: "" },
    investigations: { type: String, default: "" },
    handwriting: { type: [Schema.Types.Mixed], default: [] },
    handwritingPages: { type: [[Schema.Types.Mixed]], default: [] },
    advice: { type: String, default: "" },
    followUpDate: { type: String, default: null, index: true },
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

const medicineSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    genericName: { type: String, default: "" },
    manufacturer: { type: String, default: "" },
    category: { type: String, required: true, trim: true, maxlength: 80 },
    unit: { type: String, required: true },
    packSize: { type: Number, required: true, min: 1 },
    hsn: { type: String, default: "" },
    gstPercent: { type: Number, min: 0, max: 100, default: 0 },
    schedule: { type: String, enum: ["none", "H", "H1"], default: "none" },
    rack: { type: String, default: "" },
    reorderLevel: { type: Number, min: 0, default: 0 },
    active: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);
medicineSchema.index({ name: "text", genericName: "text" });

const batchSchema = new Schema(
  {
    medicineId: { type: Schema.Types.ObjectId, ref: "Medicine", required: true, index: true },
    batchNo: { type: String, required: true },
    expiry: { type: String, required: true, index: true },
    quantity: { type: Number, required: true, min: 0 },
    purchaseRatePaise: { type: Number, required: true, min: 0 },
    mrpPaise: { type: Number, required: true, min: 0 },
    sellingPricePaise: { type: Number, required: true, min: 0 },
    ptrPaise: { type: Number, min: 0, default: null },
    ptsPaise: { type: Number, min: 0, default: null },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);
batchSchema.index({ medicineId: 1, batchNo: 1 }, { unique: true });

const supplierSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    contactPerson: { type: String, default: "" },
    phone: { type: String, default: "" },
    contactPersons: { type: [String], default: [] },
    phoneNumbers: { type: [String], default: [] },
    gstin: { type: String, default: "" },
    drugLicence: { type: String, default: "" },
    address: { type: String, default: "" },
    email: { type: String, default: "" },
    fssaiLicence: { type: String, default: "" },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);

const paymentSchema = new Schema(
  {
    mode: { type: String, enum: ["Cash", "UPI", "Card", "Credit", "Debit", "Bank transfer"], required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    paidAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const purchaseLineSchema = new Schema(
  {
    medicineId: { type: Schema.Types.ObjectId, ref: "Medicine", required: true },
    medicineName: { type: String, default: "" },
    category: { type: String, trim: true, maxlength: 80, default: "" },
    batchNo: { type: String, required: true },
    expiry: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    freeQuantity: { type: Number, min: 0, default: 0 },
    hsn: { type: String, default: "" },
    packSize: { type: String, default: "" },
    purchaseRatePaise: { type: Number, required: true, min: 0 },
    mrpPaise: { type: Number, required: true, min: 0 },
    ptrPaise: { type: Number, min: 0, default: null },
    ptsPaise: { type: Number, min: 0, default: null },
    sellingPricePaise: { type: Number, required: true, min: 0 },
    discountPaise: { type: Number, min: 0, default: 0 },
    discountPercent: { type: Number, min: 0, max: 100, default: 0 },
    gstPercent: { type: Number, min: 0, max: 100, default: 0 },
    cgstPercent: { type: Number, min: 0, max: 100, default: 0 },
    sgstPercent: { type: Number, min: 0, max: 100, default: 0 },
    igstPercent: { type: Number, min: 0, max: 100, default: 0 },
    cgstPaise: { type: Number, min: 0, default: 0 },
    sgstPaise: { type: Number, min: 0, default: 0 },
    igstPaise: { type: Number, min: 0, default: 0 },
    totalPaise: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const purchaseSchema = new Schema(
  {
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", required: true, index: true },
    invoiceNo: { type: String, required: true },
    date: { type: String, required: true, index: true },
    dueDate: { type: String, default: null },
    items: { type: [purchaseLineSchema], required: true },
    subtotalPaise: { type: Number, required: true, min: 0 },
    discountPaise: { type: Number, required: true, min: 0 },
    gstPaise: { type: Number, required: true, min: 0 },
    otherTaxPaise: { type: Number, min: 0, default: 0 },
    roundOffPaise: { type: Number, default: 0 },
    totalPaise: { type: Number, required: true, min: 0 },
    payments: { type: [paymentSchema], default: [] },
    status: { type: String, enum: ["Paid", "Partial", "Unpaid"], required: true },
    invoiceExtractionId: { type: Schema.Types.ObjectId, default: null },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);
purchaseSchema.index({ supplierId: 1, invoiceNo: 1 }, { unique: true });

const billLineSchema = new Schema(
  {
    type: { type: String, enum: ["medicine", "service"], required: true },
    medicineId: { type: Schema.Types.ObjectId, ref: "Medicine", default: null },
    batchId: { type: Schema.Types.ObjectId, ref: "Batch", default: null },
    serviceId: { type: String, default: "" },
    name: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPricePaise: { type: Number, required: true, min: 0 },
    discountPaise: { type: Number, required: true, min: 0 },
    gstPercent: { type: Number, required: true, min: 0, max: 100 },
    gstPaise: { type: Number, required: true, min: 0 },
    totalPaise: { type: Number, required: true, min: 0 },
    priceIncludesGst: { type: Boolean, default: false },
  },
  { _id: false },
);

const billSchema = new Schema(
  {
    invoiceNo: { type: String, required: true, unique: true },
    invoiceCategory: { type: String, enum: ["consultation", "procedure", "medicine", "other", "mixed"], default: "mixed" },
    financialYear: { type: String, required: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient", default: null, index: true },
    walkInName: { type: String, default: "" },
    prescriptionId: { type: Schema.Types.ObjectId, ref: "Prescription", default: null },
    splitFromInvoiceNo: { type: String, default: "" },
    replacedByInvoiceNos: { type: [String], default: [] },
    date: { type: String, required: true, index: true },
    lines: { type: [billLineSchema], required: true },
    discountPaise: { type: Number, required: true, min: 0 },
    gstPaise: { type: Number, required: true, min: 0 },
    totalPaise: { type: Number, required: true, min: 0 },
    payments: { type: [paymentSchema], default: [] },
    paidPaise: { type: Number, required: true, min: 0 },
    duePaise: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ["Paid", "Partial", "Due", "Cancelled", "Returned"], required: true },
    medicinesProvided: { type: Boolean, default: false },
    medicinesProvidedAt: { type: Date, default: null },
    medicinesProvidedBy: { type: String, default: "" },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, default: "" },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);

const returnSchema = new Schema(
  {
    type: { type: String, enum: ["sale", "purchase"], required: true },
    referenceId: { type: Schema.Types.ObjectId, required: true, index: true },
    items: {
      type: [
        new Schema(
          {
            batchId: { type: Schema.Types.ObjectId, ref: "Batch", required: true },
            quantity: { type: Number, required: true, min: 1 },
            amountPaise: { type: Number, required: true, min: 0 },
          },
          { _id: false },
        ),
      ],
      required: true,
    },
    amountPaise: { type: Number, required: true, min: 0 },
    reason: { type: String, required: true },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);

const stockMovementSchema = new Schema(
  {
    medicineId: { type: Schema.Types.ObjectId, ref: "Medicine", required: true, index: true },
    batchId: { type: Schema.Types.ObjectId, ref: "Batch", required: true, index: true },
    type: {
      type: String,
      enum: ["purchase", "sale", "sale_return", "purchase_return", "adjustment"],
      required: true,
    },
    quantityChange: { type: Number, required: true },
    referenceId: { type: Schema.Types.ObjectId, default: null },
    reason: { type: String, default: "" },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);
stockMovementSchema.index({ medicineId:  1, createdAt: -1 });

const counterSchema = new Schema(
  { key: { type: String, required: true, unique: true }, sequence: { type: Number, default: 0 } },
  { timestamps: true },
);
const demoSeedSchema = new Schema(
  { key: { type: String, required: true, unique: true }, seededAt: { type: Date, required: true } },
  { timestamps: true },
);

export const AdminModel =
  mongoose.models.Admin ?? mongoose.model("Admin", adminSchema);
export const ReceptionistAccountModel =
  mongoose.models.ReceptionistAccount ??
  mongoose.model("ReceptionistAccount", receptionistAccountSchema);
export const ClinicSettingsModel =
  mongoose.models.ClinicSettings ??
  mongoose.model("ClinicSettings", settingsSchema);
export const PatientModel = mongoose.models.Patient ?? mongoose.model("Patient", patientSchema);
export const AppointmentModel =
  mongoose.models.Appointment ?? mongoose.model("Appointment", appointmentSchema);
export const PrescriptionModel =
  mongoose.models.Prescription ?? mongoose.model("Prescription", prescriptionSchema);
export const TemplateModel = mongoose.models.Template ?? mongoose.model("Template", templateSchema);
export const MedicineModel = mongoose.models.Medicine ?? mongoose.model("Medicine", medicineSchema);
export const BatchModel = mongoose.models.Batch ?? mongoose.model("Batch", batchSchema);
export const SupplierModel = mongoose.models.Supplier ?? mongoose.model("Supplier", supplierSchema);
export const PurchaseModel = mongoose.models.Purchase ?? mongoose.model("Purchase", purchaseSchema);
const invoiceExtractionSchema = new Schema({
  fileId: { type: Schema.Types.ObjectId, required: true },
  mimeType: { type: String, required: true },
  fileName: { type: String, required: true },
  data: { type: Schema.Types.Mixed, default: null },
  purchaseId: { type: Schema.Types.ObjectId, default: null },
}, { timestamps: true });
export const InvoiceExtractionModel = mongoose.models.InvoiceExtraction ?? mongoose.model("InvoiceExtraction", invoiceExtractionSchema);
export const BillModel = mongoose.models.Bill ?? mongoose.model("Bill", billSchema);
export const ReturnModel = mongoose.models.Return ?? mongoose.model("Return", returnSchema);
export const StockMovementModel =
  mongoose.models.StockMovement ?? mongoose.model("StockMovement", stockMovementSchema);
export const CounterModel = mongoose.models.Counter ?? mongoose.model("Counter", counterSchema);
export const DemoSeedModel = mongoose.models.DemoSeed ?? mongoose.model("DemoSeed", demoSeedSchema);
