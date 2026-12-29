import mongoose, { Schema } from "mongoose";
import { paymentSchema } from "../shared/payment-schema";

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
    packSize: { type: Number, min: 1, default: 1 },
    packMrpPaise: { type: Number, min: 0, default: null },
    packRatePaise: { type: Number, min: 0, default: null },
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", default: null },
    grnNo: { type: String, default: "" },
    supplierInvoiceNo: { type: String, default: "" },
    receivedDate: { type: String, default: "" },
    barcode: { type: String, default: "" },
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
    unitsPerPack: { type: Number, min: 1, default: 1 },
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
    grnNo: { type: String, default: "" },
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

const invoiceExtractionSchema = new Schema({
  fileId: { type: Schema.Types.ObjectId, required: true },
  mimeType: { type: String, required: true },
  fileName: { type: String, required: true },
  data: { type: Schema.Types.Mixed, default: null },
  purchaseId: { type: Schema.Types.ObjectId, default: null },
}, { timestamps: true });

const phoneInvoiceUploadSessionSchema = new Schema({
  tokenHash: { type: String, required: true, unique: true },
  ownerId: { type: Schema.Types.ObjectId, required: true },
  ownerRole: { type: String, enum: ["admin", "receptionist", "staff"], required: true },
  status: { type: String, enum: ["waiting", "processing", "ready", "failed"], required: true, default: "waiting" },
  expiresAt: { type: Date, required: true },
  extractionId: { type: Schema.Types.ObjectId, default: null },
  error: { type: String, default: null },
}, { timestamps: true });
phoneInvoiceUploadSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const stockMovementSchema = new Schema(
  {
    medicineId: { type: Schema.Types.ObjectId, ref: "Medicine", required: true, index: true },
    batchId: { type: Schema.Types.ObjectId, ref: "Batch", required: true, index: true },
    type: {
      type: String,
      enum: ["purchase", "sale", "sale_return", "purchase_return", "adjustment", "opening"],
      required: true,
    },
    quantityChange: { type: Number, required: true },
    referenceId: { type: Schema.Types.ObjectId, default: null },
    reason: { type: String, default: "" },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);
stockMovementSchema.index({ medicineId: 1, createdAt: -1 });

export const MedicineModel =
  mongoose.models.Medicine ?? mongoose.model("Medicine", medicineSchema);
export const BatchModel = mongoose.models.Batch ?? mongoose.model("Batch", batchSchema);
export const SupplierModel = mongoose.models.Supplier ?? mongoose.model("Supplier", supplierSchema);
export const PurchaseModel = mongoose.models.Purchase ?? mongoose.model("Purchase", purchaseSchema);
export const InvoiceExtractionModel =
  mongoose.models.InvoiceExtraction ?? mongoose.model("InvoiceExtraction", invoiceExtractionSchema);
export const PhoneInvoiceUploadSessionModel =
  mongoose.models.PhoneInvoiceUploadSession ??
  mongoose.model("PhoneInvoiceUploadSession", phoneInvoiceUploadSessionSchema);
export const StockMovementModel =
  mongoose.models.StockMovement ?? mongoose.model("StockMovement", stockMovementSchema);
