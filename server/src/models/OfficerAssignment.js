import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    workAppId: { type: String, required: true, trim: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    name: { type: String, required: true, trim: true },
    designation: { type: String, required: true, trim: true },
    phone: { type: String, default: null, trim: true },
    from: { type: Date, required: true },
    to: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ workAppId: 1, from: 1 });

export const OfficerAssignment = mongoose.model("OfficerAssignment", schema);
