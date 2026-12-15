import { Schema } from "mongoose";

export const paymentSchema = new Schema(
  {
    mode: { type: String, enum: ["Cash", "UPI", "Card", "Credit", "Debit", "Bank transfer"], required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    paidAt: { type: Date, default: Date.now },
  },
  { _id: false },
);
