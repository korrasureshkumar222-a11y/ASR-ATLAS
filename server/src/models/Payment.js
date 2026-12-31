import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    billId: { type: mongoose.Schema.Types.ObjectId, ref: "Bill", required: true },
    amount: { type: Number, required: true, min: 1 },
    date: { type: Date, required: true },
    reference: { type: String, required: true, trim: true },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ billId: 1, date: 1, reference: 1 }, { unique: true });

export const Payment = mongoose.model("Payment", schema);
