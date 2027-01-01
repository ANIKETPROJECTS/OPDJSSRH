import mongoose, { Schema } from "mongoose";
import { paymentSchema } from "../shared/payment-schema";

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

const prescriptionPurchaseAdjustmentSchema = new Schema(
  {
    medicineId: { type: Schema.Types.ObjectId, ref: "Medicine", required: true },
    medicineName: { type: String, required: true },
    batchId: { type: Schema.Types.ObjectId, ref: "Batch", required: true },
    quantity: { type: Number, required: true, min: 1 },
    amountPaise: { type: Number, required: true, min: 0 },
    choice: { type: String, enum: ["outside", "clinic"], required: true },
    reason: { type: String, required: true },
    adjustedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const billEditHistorySchema = new Schema(
  {
    reason: { type: String, required: true },
    editedAt: { type: Date, required: true },
    editedBy: { type: String, default: "" },
    previousValues: { type: Schema.Types.Mixed, required: true },
  },
  { _id: false },
);

const billSchema = new Schema(
  {
    invoiceNo: { type: String, required: true, unique: true },
    previousInvoiceNo: { type: String, default: "" },
    invoiceCategory: { type: String, enum: ["consultation", "procedure", "medicine", "other", "mixed"], default: "mixed" },
    financialYear: { type: String, required: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient", default: null, index: true },
    walkInName: { type: String, default: "" },
    prescriptionId: { type: Schema.Types.ObjectId, ref: "Prescription", default: null },
    appointmentId: { type: Schema.Types.ObjectId, ref: "Appointment", default: null, index: true },
    pharmacyResale: { type: Boolean, required: true, default: false, index: true },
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
    status: { type: String, enum: ["Paid", "Partial", "Due", "Cancelled", "Returned", "Adjusted"], required: true },
    medicinesProvided: { type: Boolean, default: false },
    medicinesProvidedAt: { type: Date, default: null },
    medicinesProvidedBy: { type: String, default: "" },
    stockDeducted: { type: Boolean, default: true },
    originalIssuedLines: { type: [billLineSchema], default: [] },
    originalIssuedTotalPaise: { type: Number, default: null },
    prescriptionPurchaseAdjustments: { type: [prescriptionPurchaseAdjustmentSchema], default: [] },
    editHistory: { type: [billEditHistorySchema], default: [] },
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

export const BillModel = mongoose.models.Bill ?? mongoose.model("Bill", billSchema);
export const ReturnModel = mongoose.models.Return ?? mongoose.model("Return", returnSchema);
