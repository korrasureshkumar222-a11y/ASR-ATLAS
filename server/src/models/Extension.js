import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    workAppId: { type: String, required: true, trim: true },
    newDate: { type: Date, required: true },
    approvedBy: { type: String, required: true, trim: true },
    orderRef: { type: String, required: true, trim: true },
    reason: { type: String, required: true, trim: true },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ workAppId: 1, newDate: 1, orderRef: 1 }, { unique: true });

export const Extension = mongoose.model("Extension", schema);
