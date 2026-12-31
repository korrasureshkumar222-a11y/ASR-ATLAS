import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    workAppId: { type: String, required: true, trim: true },
    storageKey: { type: String, required: true, trim: true, unique: true },
    kind: { type: String, required: true, enum: ["handover", "action-proof"] },
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    contentType: { type: String, required: true, enum: ["application/pdf", "image/jpeg", "image/png"] },
    size: { type: Number, required: true, min: 1 },
    sha256: { type: String, required: true, match: /^[a-f\d]{64}$/ },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ workAppId: 1, createdAt: -1 });

export const Document = mongoose.model("Document", schema);
