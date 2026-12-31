import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    photoId: { type: mongoose.Schema.Types.ObjectId, ref: "Photo", required: true },
    status: { type: String, enum: ["PENDING", "RUNNING", "DONE"], default: "PENDING" },
    attempts: { type: Number, default: 0, min: 0 },
    nextRunAt: { type: Date, default: Date.now },
    lockedAt: { type: Date, default: null },
    lastError: { type: String, default: null, trim: true },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ status: 1, nextRunAt: 1 });
schema.index({ photoId: 1 }, { unique: true });

export const AiJob = mongoose.model("AiJob", schema);
