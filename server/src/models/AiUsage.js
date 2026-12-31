import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    provider: { type: String, required: true, trim: true },
    model: { type: String, required: true, trim: true },
    calls: { type: Number, default: 0, min: 0 },
    failures: { type: Number, default: 0, min: 0 },
    estimatedCost: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ provider: 1, model: 1 }, { unique: true });

export const AiUsage = mongoose.model("AiUsage", schema);
