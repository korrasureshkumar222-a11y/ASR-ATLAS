import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    workAppId: { type: String, required: true, trim: true },
    bottleneck: { type: String, required: true, trim: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    dueDate: { type: Date, required: true },
    note: { type: String, required: true, trim: true },
    status: { type: String, enum: ["OPEN", "CLOSED"], default: "OPEN" },
    closedAt: { type: Date, default: null },
    closureNote: { type: String, default: null, trim: true },
    proof: { type: mongoose.Schema.Types.ObjectId, ref: "Document", default: null },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ workAppId:  1, status: 1, dueDate: 1 });
schema.index({ ownerId: 1, status: 1 });

export const Action = mongoose.model("Action", schema);
