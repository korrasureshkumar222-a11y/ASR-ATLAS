import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    appId: { type: String, required: true, trim: true },
    field: { type: String, required: true, trim: true },
    oldValue: { type: mongoose.Schema.Types.Mixed, default: null },
    newValue: { type: mongoose.Schema.Types.Mixed, default: null },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    at: { type: Date, required: true, default: Date.now },
    reason: { type: String, required: true, trim: true },
    mandal: { type: String, default: null, trim: true },
    department: { type: String, default: null, trim: true },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ appId: 1, at: -1 });
schema.index({ mandal: 1, department: 1 });

export const Correction = mongoose.model("Correction", schema);
