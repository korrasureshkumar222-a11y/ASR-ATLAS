import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { AppError } from "../utils/AppError.js";
import { scopeFilter } from "../utils/scopeFilter.js";

const BCRYPT_WORK_FACTOR = 12;

export function serializeUser(user) {
  return {
    id: user.id ?? user._id.toString(),
    name: user.name,
    username: user.username,
    role: user.role,
    mandals: user.mandals,
    department: user.department,
  };
}

export async function authenticate(username, password) {
  const user = await User.findOne({ username: username.toLowerCase() })
    .select("+passwordHash +passwordVersion");
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new AppError(401, "UNAUTHENTICATED", "Invalid username or password");
  }

  return {
    user,
    token: jwt.sign(
      { passwordVersion: user.passwordVersion },
      env.JWT_SECRET,
      { subject: user.id, issuer: "asr-atlas", expiresIn: "8h" },
    ),
  };
}

export async function changePassword(user, currentPassword, newPassword) {
  const storedUser = await User.findOne({
    _id: user.id,
    ...scopeFilter(user, "user"),
  }).select("+passwordHash +passwordVersion");
  if (!storedUser || !(await bcrypt.compare(currentPassword, storedUser.passwordHash))) {
    throw new AppError(401, "UNAUTHENTICATED", "Current password is incorrect");
  }

  if (currentPassword === newPassword) {
    throw new AppError(400, "VALIDATION_ERROR", "New password must differ from current password");
  }

  storedUser.passwordHash = await bcrypt.hash(newPassword, BCRYPT_WORK_FACTOR);
  storedUser.passwordVersion += 1;
  await storedUser.save();
}

export async function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_WORK_FACTOR);
}
