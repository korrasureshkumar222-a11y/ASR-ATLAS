import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    nameKey: { type: String, required: true, trim: true, unique: true },
  },
  { timestamps: true, versionKey: false },
);

export const Grant = mongoose.model("Grant", schema);
