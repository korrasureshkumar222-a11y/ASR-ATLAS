import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, default: null, trim: true },
    registrationNo: { type: String, default: null, trim: true },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ name: 1 });

export const Contractor = mongoose.model("Contractor", schema);
