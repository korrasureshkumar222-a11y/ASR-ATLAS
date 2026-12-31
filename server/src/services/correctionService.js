import { Correction } from "../models/Correction.js";
import { scopeFilter } from "../utils/scopeFilter.js";

export async function listCorrections({ appId }, user) {
  const query = { ...scopeFilter(user) };
  if (appId) {
    query.appId = appId;
  }
  return Correction.find(query).sort({ at: -1 }).lean();
}

export function serializeCorrection(correction) {
  return {
    field: correction.field,
    oldValue: correction.oldValue,
    newValue: correction.newValue,
    by: correction.by.toString(),
    at: correction.at,
    reason: correction.reason,
  };
}
