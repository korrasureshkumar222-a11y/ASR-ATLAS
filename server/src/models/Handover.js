import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    workAppId: { type: String, required: true, trim: true },
    date: { type: Date, required: true },
    takenOverBy: { type: String, required: true, trim: true },
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: "Document", required: true },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ workAppId: 1 }, { unique: true });

export const Handover = mongoose.model("Handover", schema);
