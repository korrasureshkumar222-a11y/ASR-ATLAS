import mongoose from "mongoose";
import { ACCESS_VALUES } from "../utils/dataEnums.js";

const schema = new mongoose.Schema(
  {
    appId: { type: String, required: true, trim: true, unique: true },
    mandal: { type: String, required: true, trim: true },
    gp: { type: String, default: null, trim: true },
    name: { type: String, required: true, trim: true },
    location: { type: mongoose.Schema.Types.Mixed, default: null },
    access: { type: String, enum: ACCESS_VALUES, default: "unknown" },
    kmToRoad: { type: Number, default: null, min: 0 },
    within500m: { type: Boolean, default: null },
    doliStatus: { type: String, default: null },
    households: { type: Number, default: null, min: 0 },
    noLinkedWork: { type: Boolean, default: true },
    noRoadWork: { type: Boolean, default: true },
    sourceProperties: { type: mongoose.Schema.Types.Mixed, default: null },
    importHash: { type: String, default: null },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ location: "2dsphere" });
schema.index({ mandal: 1, gp: 1, name: 1 });

export const Habitation = mongoose.model("Habitation", schema);
