import mongoose from "mongoose";

const schema = new mongoose.Schema({
  status: { type: String, enum: ["PENDING", "DONE", "FAILED"], default: "PENDING" },
  path: { type: String, default: null, trim: true },
  counts: { type: mongoose.Schema.Types.Mixed, default: {} },
  error: { type: String, default: null, trim: true },
}, { timestamps: true, versionKey: false });

schema.index({ createdAt: -1 });
export const Backup = mongoose.model("Backup", schema);
