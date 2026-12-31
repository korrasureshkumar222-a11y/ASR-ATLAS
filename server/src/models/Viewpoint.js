import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    workAppId: { type: String, required: true, trim: true },
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    location: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ location: "2dsphere" });
schema.index({ workAppId: 1, key: 1 }, { unique: true });

export const Viewpoint = mongoose.model("Viewpoint", schema);
