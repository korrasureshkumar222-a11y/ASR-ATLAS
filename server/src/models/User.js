import mongoose from "mongoose";
import { ROLES } from "../utils/roles.js";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 80 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, required: true, enum: ROLES },
    mandals: { type: [String], required: true, default: [] },
    department: { type: String, default: null, trim: true, maxlength: 120 },
    phone: { type: String, default: null, trim: true, maxlength: 32 },
    active: { type: Boolean, default: true },
    passwordVersion: { type: Number, default: 0, select: false },
  },
  { timestamps: true, versionKey: false },
);

userSchema.set("toJSON", {
  transform(_document, result) {
    return {
      id: result._id.toString(),
      name: result.name,
      username: result.username,
      role: result.role,
      mandals: result.mandals,
      department: result.department,
    };
  },
});

export const User = mongoose.model("User", userSchema);
