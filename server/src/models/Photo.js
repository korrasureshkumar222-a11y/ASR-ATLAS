import mongoose from "mongoose";
import { PHOTO_FLAGS } from "../utils/dataEnums.js";

const gpsSchema = new mongoose.Schema(
  {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    accuracyM: { type: Number, required: true, min: 0 },
    location: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { _id: false },
);

const schema = new mongoose.Schema(
  {
    workAppId: { type: String, default: null, trim: true },
    clientPhotoId: { type: String, required: true, trim: true },
    sha256: { type: String, required: true, lowercase: true, match: /^[a-f\d]{64}$/ },
    perceptualHash: { type: String, default: null, match: /^[a-f\d]{16}$/ },
    viewpoint: { type: String, required: true, trim: true },
    capturedAt: { type: Date, required: true },
    gps: { type: gpsSchema, required: true },
    distanceM: { type: Number, default: null, min: 0 },
    flags: { type: [String], enum: PHOTO_FLAGS, default: [] },
    storageKey: { type: String, required: true, trim: true },
    ai: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ sha256: 1 }, { unique: true });
schema.index({ "gps.location": "2dsphere" });
schema.index({ viewpoint: 1, capturedAt: -1 });
schema.index({ workAppId: 1, viewpoint: 1, capturedAt: -1 });

export const Photo = mongoose.model("Photo", schema);
