import { connectDatabase } from "../config/database.js";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { hashPassword, serializeUser } from "../services/authService.js";

const TEST_USERS = [
  ["ADMIN", "ADMIN"],
  ["DISTRICT_OFFICER", "DISTRICT_OFFICER"],
  ["EE", "EE"],
  ["DEE", "DEE"],
  ["REVIEWER", "REVIEWER"],
  ["ENGINEER", "ENGINEER"],
];

function assertTestDatabase(uri) {
  const name = new URL(uri).pathname.replace(/^\/+/, "").split("/")[0];
  if (!name.toLowerCase().endsWith("_test")) {
    throw new Error("TEST_MONGODB_URI must use a database name ending in _test");
  }
}

assertTestDatabase(env.TEST_MONGODB_URI);

try {
  await connectDatabase(env.TEST_MONGODB_URI);
  for (const [role, passwordSuffix] of TEST_USERS) {
    const password = process.env[`TEST_PASSWORD_${passwordSuffix}`];
    if (!password || password.length < 12) {
      throw new Error(`TEST_PASSWORD_${passwordSuffix} must contain at least 12 characters`);
    }

    const user = await User.findOneAndUpdate(
      { username: `test_${role.toLowerCase()}` },
      {
        $set: {
          name: `TEST ${role}`,
          role,
          mandals: ["Paderu"],
          department: role === "ADMIN" || role === "DISTRICT_OFFICER" ? null : "TEST Department",
          phone: null,
          active: true,
          passwordHash: await hashPassword(password),
        },
        $setOnInsert: { passwordVersion: 0 },
      },
      { upsert: true, new: true, runValidators: true },
    );
    process.stdout.write(`${JSON.stringify(serializeUser(user))}\n`);
  }
} finally {
  const mongoose = await import("mongoose");
  await mongoose.default.disconnect();
}
