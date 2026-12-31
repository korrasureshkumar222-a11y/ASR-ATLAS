import mongoose from "mongoose";
import { REPORT_STATUSES } from "../utils/dataEnums.js";

const quantitySchema = new mongoose.Schema(
  {
    item: { type: String, required: true, trim: true },
    unit: { type: String, required: true, trim: true },
    value: { type: Number, required: true },
  },
  { _id: false },
);

const schema = new mongoose.Schema(
  {
    clientReportId: { type: String, required: true, trim: true },
    workAppId: { type: String, required: true, trim: true },
    status: { type: String, required: true, enum: REPORT_STATUSES, default: "SUBMITTED" },
    capturedAt: { type: Date, required: true },
    receivedAt: { type: Date, default: Date.now },
    engineer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    stage: { type: String, default: null, trim: true },
    quantities: { type: [quantitySchema], default: [] },
    progress: { type: Number, default: null, min: 0, max: 100 },
    expenditure: { type: Number, default: null, min: 0 },
    workDone: { type: String, default: null, trim: true },
    bottleneck: { type: String, default: null, trim: true },
    nextAction: { type: String, default: null, trim: true },
    noChangeReason: { type: String, default: null, trim: true },
    photos: { type: [mongoose.Schema.Types.ObjectId], ref: "Photo", default: [] },
    review: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ workAppId: 1, capturedAt: -1 });
schema.index({ engineer: 1, receivedAt: -1 });
schema.index({ engineer: 1, clientReportId: 1 }, { unique: true });

export const WeeklyReport = mongoose.model("WeeklyReport", schema);
