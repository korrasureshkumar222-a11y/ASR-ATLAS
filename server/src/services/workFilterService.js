import mongoose from "mongoose";
import { Agreement } from "../models/Agreement.js";
import { OfficerAssignment } from "../models/OfficerAssignment.js";
import { Work } from "../models/Work.js";
import { scopeFilter } from "../utils/scopeFilter.js";

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function dateRangeForYear(year) {
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year + 1, 0, 1));
  return { $gte: start, $lt: end };
}

export async function buildWorkFilter(query, user) {
  const conditions = [scopeFilter(user, "work")];
  const exactFields = [
    ["mandal", "mandal"],
    ["gp", "gp"],
    ["department", "department"],
    ["assetType", "assetType"],
    ["workType", "type"],
    ["grant", "grant"],
    ["status", "status"],
  ];
  for (const [inputField, modelField] of exactFields) {
    if (query[inputField]) {
      conditions.push({ [modelField]: query[inputField] });
    }
  }
  if (query.q) {
    const text = { $regex: escapeRegex(query.q), $options: "i" };
    conditions.push({
      $or: [
        { appId: text },
        { name: text },
        { sourceId: text },
        { mandal: text },
        { gp: text },
        { habitation: text },
      ],
    });
  }
  if (query.contractorId) {
    const contractorId = new mongoose.Types.ObjectId(query.contractorId);
    const agreements = await Agreement.find({ contractorId }).select("_id").lean();
    conditions.push({
      $or: [
        { contractor: contractorId },
        { agreement: { $in: agreements.map((agreement) => agreement._id) } },
      ],
    });
  }
  if (query.officerId) {
    const officerId = new mongoose.Types.ObjectId(query.officerId);
    const assignments = await OfficerAssignment.find({
      userId: officerId,
      workAppId: { $in: await scopedWorkIds(conditions) },
    }).select("workAppId").lean();
    conditions.push({
      $or: [
        { "officers.userId": officerId },
        { appId: { $in: assignments.map((assignment) => assignment.workAppId) } },
      ],
    });
  }
  if (query.year) {
    const yearRange = dateRangeForYear(query.year);
    const agreements = await Agreement.find({ date: yearRange }).select("_id").lean();
    conditions.push({
      $or: [
        { "sanction.date": yearRange },
        { agreement: { $in: agreements.map((agreement) => agreement._id) } },
      ],
    });
  }
  return conditions.length === 1 ? conditions[0] : { $and: conditions };
}

async function scopedWorkIds(conditions) {
  const rows = await Work.find(conditions.length === 1 ? conditions[0] : { $and: conditions })
    .select("appId")
    .lean();
  return rows.map((row) => row.appId);
}
