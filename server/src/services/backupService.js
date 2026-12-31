import { spawn } from "node:child_process";
import { env } from "../config/env.js";
import { Backup } from "../models/Backup.js";

export async function startBackup() {
  const backup = await Backup.create({ status: "PENDING" });
  if (env.NODE_ENV !== "test") {
    const child = spawn(process.execPath, ["src/scripts/backup.js", "--backup-id", backup.id], {
      cwd: process.cwd(),
      env: process.env,
      detached: true,
      stdio: "ignore",
    });
    child.unref();
  }
  return { backupId: backup.id, status: "PENDING" };
}

export async function listBackups() {
  const rows = await Backup.find().sort({ createdAt: -1 }).limit(100).lean();
  return rows.map((row) => ({
    id: row._id.toString(), at: row.createdAt, status: row.status,
    counts: row.counts ?? {},
  }));
}
