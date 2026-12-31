import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    workAppId: { type: String, required: true, trim: true },
    habitationAppId: { type: String, required: true, trim: true },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ workAppId: 1, habitationAppId: 1 }, { unique: true });
schema.index({ habitationAppId: 1 });

export const WorkHabitation = mongoose.model("WorkHabitation", schema);
