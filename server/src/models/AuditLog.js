import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    entity: { type: String, required: true, trim: true },
    entityId: { type: String, required: true, trim: true },
    action: { type: String, required: true, trim: true },
    changes: { type: mongoose.Schema.Types.Mixed, default: null },
    at: { type: Date, required: true, default: Date.now },
    mandal: { type: String, default: null, trim: true },
    department: { type: String, default: null, trim: true },
  },
  { timestamps: false, versionKey: false },
);

schema.index({ entity: 1, entityId: 1, at: -1 });
schema.index({ by: 1, at: -1 });

export const AuditLog = mongoose.model("AuditLog", schema);
