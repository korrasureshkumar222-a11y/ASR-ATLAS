import mongoose from "mongoose";
import { connectDatabase } from "../config/database.js";
import { getReconciliation } from "../services/reconciliationService.js";

try {
  await connectDatabase();
  const result = await getReconciliation({ role: "ADMIN" });
  console.table(result.rows);
  process.stdout.write(`allMatch=${result.allMatch}\n`);

  if (!result.allMatch) {
    for (const row of result.rows.filter((item) => !item.match)) {
      process.stderr.write(
        `${row.mandal} ${row.metric}: expected ${row.expected}, found ${row.actual}, difference ${row.actual - row.expected}\n`,
      );
    }
    process.stderr.write("Acceptance totals were not altered; inspect import errors and data-quality issues.\n");
    process.exitCode = 1;
  }
} finally {
  await mongoose.disconnect();
}
