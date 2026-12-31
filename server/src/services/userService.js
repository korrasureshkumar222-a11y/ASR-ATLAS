import { User } from "../models/User.js";
import { hashPassword, serializeUser } from "./authService.js";

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function listUsers(filters, scope) {
  const query = { ...scope };
  if (filters.role) {
    query.role = filters.role;
  }
  if (filters.q) {
    query.$or = [
      { name: { $regex: escapeRegex(filters.q), $options: "i" } },
      { username: { $regex: escapeRegex(filters.q), $options: "i" } },
    ];
  }

  const users = await User.find(query).sort({ username: 1 });
  return users.map(serializeUser);
}

export async function createUser(input) {
  const user = await User.create({
    name: input.name,
    username: input.username,
    passwordHash: await hashPassword(input.password),
    role: input.role,
    mandals: input.mandals,
    department: input.department,
    phone: input.phone,
  });
  return serializeUser(user);
}

export async function updateUser(id, input, scope) {
  const user = await User.findOne({ _id: id, ...scope }).select("+passwordVersion");
  if (!user) {
    return null;
  }

  for (const field of ["name", "role", "mandals", "department", "phone", "active"]) {
    if (input[field] !== undefined) {
      user[field] = input[field];
    }
  }
  if (input.password !== undefined) {
    user.passwordHash = await hashPassword(input.password);
    user.passwordVersion += 1;
  }

  await user.save();
  return serializeUser(user);
}
