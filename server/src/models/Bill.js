import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    workAppId: { type: String, required: true, trim: true },
    billNo: { type: String, required: true, trim: true },
    netPassed: { type: Number, required: true, min: 0 },
    desk: { type: String, required: true, trim: true },
    date: { type: Date, required: true },
    history: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ workAppId: 1, billNo: 1 }, { unique: true });

export const Bill = mongoose.model("Bill", schema);
