import mongoose from "mongoose";
import { REVIEW_DECISIONS } from "../utils/dataEnums.js";

const schema = new mongoose.Schema(
  {
    reportId: { type: mongoose.Schema.Types.ObjectId, ref: "WeeklyReport", required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    at: { type: Date, required: true },
    decision: { type: String, required: true, enum: REVIEW_DECISIONS },
    reason: { type: String, default: null, trim: true },
    deadline: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ reportId: 1, at: -1 });

export const ReviewDecision = mongoose.model("ReviewDecision", schema);
