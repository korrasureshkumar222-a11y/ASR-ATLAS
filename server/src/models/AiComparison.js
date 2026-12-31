import mongoose from "mongoose";
import { AI_RESULTS, AI_STATUSES } from "../utils/dataEnums.js";

const decisionSchema = new mongoose.Schema(
  {
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    at: { type: Date, default: null },
    agree: { type: Boolean, default: null },
    note: { type: String, default: null, trim: true },
  },
  { _id: false },
);

const schema = new mongoose.Schema(
  {
    photoId: { type: mongoose.Schema.Types.ObjectId, ref: "Photo", required: true },
    provider: { type: String, default: null, trim: true },
    status: { type: String, required: true, enum: AI_STATUSES },
    result: { type: String, enum: [...AI_RESULTS, null], default: null },
    component: { type: String, default: null, trim: true },
    visibleEvidence: { type: [String], default: [] },
    region: { type: mongoose.Schema.Types.Mixed, default: null },
    notVisible: { type: [String], default: [] },
    uncertainty: { type: String, default: null, trim: true },
    reason: { type: String, default: null, trim: true },
    quantityMismatch: { type: mongoose.Schema.Types.Mixed, default: null },
    gapDays: { type: Number, default: null, min: 0 },
    previousPhotoId: { type: mongoose.Schema.Types.ObjectId, ref: "Photo", default: null },
    model: { type: String, default: null, trim: true },
    version: { type: String, default: null, trim: true },
    comparedAt: { type: Date, default: null },
    decision: { type: decisionSchema, default: null },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ photoId: 1 }, { unique: true });
schema.index({ photoId: 1, comparedAt: -1 });

export const AiComparison = mongoose.model("AiComparison", schema);
