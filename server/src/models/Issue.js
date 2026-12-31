import mongoose from "mongoose";
import { ISSUE_TYPES } from "../utils/dataEnums.js";

const schema = new mongoose.Schema(
  {
    type: { type: String, required: true, enum: ISSUE_TYPES },
    appId: { type: String, default: null, trim: true },
    detail: { type: String, required: true, trim: true },
    suggestion: { type: String, default: null, trim: true },
    status: { type: String, required: true, enum: ["OPEN", "RESOLVED"], default: "OPEN" },
    mandal: { type: String, default: null, trim: true },
    department: { type: String, default: null, trim: true },
    sourceKey: { type: String, default: null, trim: true },
    suggestionHabitationAppId: { type: String, default: null, trim: true },
    resolutionAction: { type: String, enum: ["CONFIRM", "REJECT", null], default: null },
    habitationAppId: { type: String, default: null, trim: true },
    note: { type: String, default: null, trim: true },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ sourceKey: 1 }, { unique: true, sparse: true });
schema.index({ type: 1, status: 1, mandal: 1, department: 1 });
schema.index({ appId: 1 });

export const Issue = mongoose.model("Issue", schema);
