import mongoose from "mongoose";
import { ASSET_TYPES } from "../utils/dataEnums.js";

const schema = new mongoose.Schema(
  {
    appId: { type: String, required: true, trim: true, unique: true },
    assetType: { type: String, required: true, enum: ASSET_TYPES },
    sourceId: { type: String, default: null, trim: true },
    name: { type: String, default: null, trim: true },
    type: { type: String, default: null, trim: true },
    mandal: { type: String, default: null, trim: true },
    gp: { type: String, default: null, trim: true },
    habitation: { type: String, default: null, trim: true },
    habitationAppId: { type: String, default: null, trim: true },
    department: { type: String, default: null, trim: true },
    sourceStatus: { type: String, default: null, trim: true },
    location: { type: mongoose.Schema.Types.Mixed, default: null },
    lengthKm: { type: Number, default: null, min: 0 },
    duplicateLine: { type: Boolean, default: false },
    fieldNotes: { type: String, default: null },
    sourceProperties: { type: mongoose.Schema.Types.Mixed, default: null },
    importHash: { type: String, default: null },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ location: "2dsphere" });
schema.index({ mandal: 1, gp: 1, assetType: 1 });

export const Asset = mongoose.model("Asset", schema);
