import mongoose from "mongoose";

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  type: { type: String, required: true, trim: true },
  text: { type: String, required: true, trim: true },
  link: { type: String, required: true, trim: true },
  readAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false });

schema.index({ userId: 1, readAt: 1, createdAt: -1 });
export const Notification = mongoose.model("Notification", schema);
