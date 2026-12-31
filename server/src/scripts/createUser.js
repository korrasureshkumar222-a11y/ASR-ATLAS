import { z } from "zod";
import { connectDatabase } from "../config/database.js";
import { User } from "../models/User.js";
import { hashPassword, serializeUser } from "../services/authService.js";
import { MANDALS } from "../utils/mandals.js";
import { ROLES } from "../utils/roles.js";

const inputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  username: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9._-]+$/),
  role: z.enum(ROLES),
  mandals: z.array(z.enum(MANDALS)),
  department: z.string().trim().min(1).max(120).nullable(),
  phone: z.string().trim().min(1).max(32).nullable(),
  password: z.string().min(12).max(128),
});

const input = inputSchema.parse({
  name: process.env.CREATE_USER_NAME,
  username: process.env.CREATE_USER_USERNAME,
  role: process.env.CREATE_USER_ROLE,
  mandals: (process.env.CREATE_USER_MANDALS ?? "").split(",").filter(Boolean),
  department: process.env.CREATE_USER_DEPARTMENT || null,
  phone: process.env.CREATE_USER_PHONE || null,
  password: process.env.CREATE_USER_PASSWORD,
});

try {
  await connectDatabase();
  const user = await User.create({
    name: input.name,
    username: input.username,
    role: input.role,
    mandals: input.mandals,
    department: input.department,
    phone: input.phone,
    passwordHash: await hashPassword(input.password),
  });
  process.stdout.write(`${JSON.stringify(serializeUser(user))}\n`);
} finally {
  const mongoose = await import("mongoose");
  await mongoose.default.disconnect();
}
