import { connectDatabase } from "../config/database.js";
import { runImport, serializeImportBatch } from "../services/importService.js";
import { importRequestSchema } from "../utils/importSchemas.js";

function parseArguments(argumentsList) {
  const values = {};
  for (const argument of argumentsList) {
    const match = argument.match(/^--([A-Za-z][A-Za-z0-9]*)=(.*)$/);
    if (!match || Object.hasOwn(values, match[1])) {
      throw new Error("Use unique --release=... and --cutoffDate=... arguments");
    }
    values[match[1]] = match[2];
  }
  return importRequestSchema.parse(values);
}

const input = parseArguments(process.argv.slice(2));

try {
  await connectDatabase();
  const batch = await runImport(input);
  process.stdout.write(`${JSON.stringify(serializeImportBatch(batch))}\n`);
} finally {
  const mongoose = await import("mongoose");
  await mongoose.default.disconnect();
}
