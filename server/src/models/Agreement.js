import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    workAppId: { type: String, required: true, trim: true },
    number: { type: String, required: true, trim: true },
    value: { type: Number, required: true, min: 0 },
    date: { type: Date, required: true },
    contractorId: { type: mongoose.Schema.Types.ObjectId, ref: "Contractor", default: null },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ workAppId: 1, number: 1 }, { unique: true });

export const Agreement = mongoose.model("Agreement", schema);
