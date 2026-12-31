import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    mandal: { type: String, required: true, trim: true },
    gp: { type: String, required: true, trim: true },
    location: { type: mongoose.Schema.Types.Mixed, required: true },
    note: { type: String, required: true, trim: true },
    proposedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ["PENDING", "APPROVED", "REJECTED"], default: "PENDING" },
    decisionReason: { type: String, default: null, trim: true },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    decidedAt: { type: Date, default: null },
    habitationAppId: { type: String, default: null, trim: true },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ location: "2dsphere" });

export const HabitationProposal = mongoose.model("HabitationProposal", schema);
