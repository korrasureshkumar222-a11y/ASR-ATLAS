import mongoose from "mongoose";
import { AuditLog } from "../models/AuditLog.js";

export async function withTransaction(operation) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await operation(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

export async function appendAudit(session, user, entry) {
  const [record] = await AuditLog.create([{
    by: user._id,
    entity: entry.entity,
    entityId: entry.entityId,
    action: entry.action,
    changes: entry.changes,
    at: new Date(),
    mandal: entry.mandal ?? null,
    department: entry.department ?? null,
  }], { session });
  return record;
}
