import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    workAppId: { type: String, required: true, trim: true },
    stretch: { type: String, required: true, trim: true },
    location: { type: mongoose.Schema.Types.Mixed, default: null },
    passability: { type: String, required: true, trim: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    deadline: { type: Date, default: null },
    note: { type: String, default: null, trim: true },
    status: { type: String, enum: ["OPEN", "REPAIRED"], default: "OPEN" },
    verifiedRepair: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ location: "2dsphere" });
schema.index({ workAppId: 1, status: 1 });

export const DamageRecord = mongoose.model("DamageRecord", schema);
