import { AuditLog } from "../models/AuditLog.js";

export async function listAudit(query) {
  const conditions = [];
  if (query.userId) conditions.push({ by: query.userId });
  if (query.entity) conditions.push({ entity: query.entity });
  if (query.from || query.to) {
    const at = {};
    if (query.from) at.$gte = query.from;
    if (query.to) at.$lte = query.to;
    conditions.push({ at });
  }
  const filter = conditions.length ? { $and: conditions } : {};
  const rows = await AuditLog.find(filter).sort({ at: -1 }).limit(500).lean();
  return rows.map((row) => ({
    id: row._id.toString(), by: row.by?.toString() ?? null,
    entity: row.entity, entityId: row.entityId, action: row.action,
    changes: row.changes ?? null, at: row.at, mandal: row.mandal ?? null,
    department: row.department ?? null,
  }));
}
