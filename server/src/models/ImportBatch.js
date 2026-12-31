import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    release: { type: String, required: true, trim: true },
    cutoffDate: { type: Date, required: true },
    counts: { type: mongoose.Schema.Types.Mixed, default: {} },
    errors: { type: [String], default: [] },
    at: { type: Date, required: true, default: Date.now },
    status: { type: String, enum: ["RUNNING", "COMPLETED", "FAILED"], default: "RUNNING" },
  },
  { timestamps: true, versionKey: false, suppressReservedKeysWarning: true },
);

schema.index({ at: -1 });

export const ImportBatch = mongoose.model("ImportBatch", schema);
