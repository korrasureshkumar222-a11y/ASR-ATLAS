import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    mandal: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    nameKey: { type: String, required: true, trim: true },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ mandal: 1, nameKey: 1 }, { unique: true });

export const GramPanchayat = mongoose.model("GramPanchayat", schema);
