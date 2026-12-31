import mongoose from "mongoose";

const schema = new mongoose.Schema({
  key: { type: String, default: "global", unique: true },
  distance: { type: Number, required: true, min: 0, max: 1 },
  doli: { type: Number, required: true, min: 0, max: 1 },
  households: { type: Number, required: true, min: 0, max: 1 },
  facilities: { type: Number, required: true, min: 0, max: 1 },
}, { timestamps: true, versionKey: false });

export const PriorityWeight = mongoose.model("PriorityWeight", schema);
