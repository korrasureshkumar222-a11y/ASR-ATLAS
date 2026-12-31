import { Bill } from "../models/Bill.js";
import { Payment } from "../models/Payment.js";
import { WeeklyReport } from "../models/WeeklyReport.js";
import { Work } from "../models/Work.js";
import { scopeFilter } from "../utils/scopeFilter.js";
import { AppError } from "../utils/AppError.js";

const QUEUES = {
  missing_reports: { label: "Missing reports", filter: "status=IN_PROGRESS,HALTED,NOT_GROUNDED" },
  delayed: { label: "Delayed reports", filter: "lastReportAt<14days" },
  stalled: { label: "Stalled works", filter: "lastReportAt<30days" },
  unpaid_certified: { label: "Unpaid certified bills", filter: "netPassed>payments" },
  returned: { label: "Returned reports", filter: "status=RETURNED" },
  awaiting_handover: { label: "Awaiting handover", filter: "status=COMPLETED_HANDOVER_PENDING" },
};

function parseFilters(input) {
  if (!input) return {};
  try {
    const value = JSON.parse(input);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new AppError(400, "VALIDATION_ERROR", "filters must be a JSON object");
  }
}

function extraFilter(filters) {
  const result = {};
  if (filters.mandal) result.mandal = filters.mandal;
  if (filters.department) result.department = filters.department;
  if (filters.status) result.status = filters.status;
  if (filters.q) result.$or = [
    { appId: { $regex: filters.q, $options: "i" } },
    { name: { $regex: filters.q, $options: "i" } },
  ];
  return result;
}

function scopedQuery(scope, extra, conditions) {
  const parts = [scope, extra, ...conditions].filter((part) => Object.keys(part).length);
  return parts.length === 1 ? parts[0] : { $and: parts };
}

async function queueQuery(key, user, filters = {}) {
  const scope = scopeFilter(user, "work");
  const extra = extraFilter(filters);
  const now = new Date();
  if (key === "missing_reports") {
    const start = new Date(now);
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    const reports = await WeeklyReport.find({ capturedAt: { $gte: start } }).select("workAppId").lean();
    const reported = new Set(reports.map((item) => item.workAppId));
    return scopedQuery(scope, extra, [
      { status: { $in: ["IN_PROGRESS", "HALTED", "NOT_GROUNDED"] } },
      { appId: { $nin: [...reported] } },
    ]);
  }
  if (key === "delayed") {
    return scopedQuery(scope, extra, [
      { status: { $in: ["IN_PROGRESS", "HALTED", "NOT_GROUNDED"] } },
      { $or: [{ lastReportAt: null }, { lastReportAt: { $lt: new Date(now - 14 * 86400000) } }] },
    ]);
  }
  if (key === "stalled") {
    return scopedQuery(scope, extra, [
      { status: { $in: ["IN_PROGRESS", "HALTED"] } },
      { $or: [{ lastReportAt: null }, { lastReportAt: { $lt: new Date(now - 30 * 86400000) } }] },
    ]);
  }
  if (key === "awaiting_handover") {
    return scopedQuery(scope, extra, [{ status: "COMPLETED_HANDOVER_PENDING" }]);
  }
  if (key === "returned") {
    return {
      status: "RETURNED",
      workAppId: { $in: await scopedIds(user, extra) },
    };
  }
  if (key === "unpaid_certified") {
    const bills = await Bill.find({}).select("_id workAppId netPassed").lean();
    const payments = await Payment.aggregate([
      { $group: { _id: "$billId", total: { $sum: "$amount" } } },
    ]);
    const paid = new Map(payments.map((item) => [item._id.toString(), item.total]));
    const ids = bills.filter((bill) => bill.netPassed > (paid.get(bill._id.toString()) ?? 0))
      .map((bill) => bill.workAppId);
    return scopedQuery(scope, extra, [{ appId: { $in: ids } }]);
  }
  throw new AppError(400, "VALIDATION_ERROR", "Unknown queue key");
}

async function scopedIds(user, extra = {}) {
  const works = await Work.find(scopedQuery(scopeFilter(user, "work"), extra, []))
    .select("appId").lean();
  return works.map((item) => item.appId);
}

async function recordsFor(key, user, filters) {
  const query = await queueQuery(key, user, filters);
  if (key === "returned") {
    return WeeklyReport.find(query).sort({ capturedAt: -1 }).lean();
  }
  if (key === "unpaid_certified") {
    return Work.find(query).sort({ appId: 1 }).lean();
  }
  return Work.find(query).sort({ appId: 1 }).lean();
}

export async function queueSummary(user) {
  return Promise.all(Object.entries(QUEUES).map(async ([key, value]) => ({
    key, label: value.label,
    count: (await recordsFor(key, user, {})).length,
    filter: value.filter,
  })));
}

export async function queueRecords(key, input, user) {
  const filters = parseFilters(input.filters);
  const records = await recordsFor(key, user, filters);
  const page = input.page ?? 1;
  const limit = 50;
  return {
    data: records.slice((page - 1) * limit, page * limit),
    meta: { page, limit, total: records.length },
  };
}

export async function queueCsv(key, user) {
  const records = await recordsFor(key, user, {});
  const fields = ["appId", "workAppId", "name", "mandal", "status", "progress", "capturedAt"];
  const escape = (value) => {
    let text = value == null ? "" : String(value);
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return [
    fields.join(","),
    ...records.map((record) => fields.map((field) => escape(record[field])).join(",")),
  ].join("\n");
}
