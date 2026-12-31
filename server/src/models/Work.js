import mongoose from "mongoose";
import { ASSET_TYPES, WORK_STATUSES } from "../utils/dataEnums.js";

const schema = new mongoose.Schema(
  {
    appId: { type: String, required: true, trim: true, unique: true },
    assetType: { type: String, required: true, enum: ASSET_TYPES },
    name: { type: String, default: null, trim: true },
    type: { type: String, default: null, trim: true },
    sourceId: { type: String, default: null, trim: true },
    mandal: { type: String, default: null, trim: true },
    gp: { type: String, default: null, trim: true },
    habitation: { type: String, default: null, trim: true },
    habitationAppId: { type: String, default: null, trim: true },
    linkedHabitations: { type: [String], default: [] },
    department: { type: String, default: null, trim: true },
    status: { type: String, required: true, enum: WORK_STATUSES },
    completionPriorStatus: { type: String, enum: WORK_STATUSES, default: null },
    grant: { type: String, default: null, trim: true },
    estimateCost: { type: Number, default: null, min: 0 },
    expenditure: { type: Number, default: null, min: 0 },
    needsCheck: { type: Boolean, default: false },
    progress: { type: Number, default: null, min: 0, max: 100 },
    lastReportAt: { type: Date, default: null },
    sourceStatus: { type: String, default: null, trim: true },
    fieldNotes: { type: String, default: null },
    location: { type: mongoose.Schema.Types.Mixed, default: null },
    lengthKm: { type: Number, default: null, min: 0 },
    duplicateLine: { type: Boolean, default: false },
    sanction: { type: mongoose.Schema.Types.Mixed, default: null },
    agreement: { type: mongoose.Schema.Types.ObjectId, ref: "Agreement", default: null },
    contractor: { type: mongoose.Schema.Types.ObjectId, ref: "Contractor", default: null },
    officers: { type: [mongoose.Schema.Types.Mixed], default: [] },
    targetDate: { type: Date, default: null },
    extensionDate: { type: Date, default: null },
    bills: { type: [mongoose.Schema.Types.ObjectId], ref: "Bill", default: [] },
    uncertifiedClaims: { type: [mongoose.Schema.Types.Mixed], default: [] },
    bottleneck: { type: String, default: null },
    actions: { type: [mongoose.Schema.Types.ObjectId], ref: "Action", default: [] },
    handover: { type: mongoose.Schema.Types.Mixed, default: null },
    importHash: { type: String, default: null },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ location: "2dsphere" });
schema.index({ mandal: 1, department: 1, status: 1 });
schema.index({ assetType: 1, status: 1 });

export const Work = mongoose.model("Work", schema);
