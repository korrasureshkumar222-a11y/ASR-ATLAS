import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    workAppId: { type: String, required: true, trim: true },
    engineerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    from: { type: Date, required: true },
    to: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ workAppId: 1, engineerId: 1, from: 1 }, { unique: true });
schema.index({ engineerId: 1, to: 1 });

export const Assignment = mongoose.model("Assignment", schema);
