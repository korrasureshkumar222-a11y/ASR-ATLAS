import PDFDocument from "pdfkit";
import { Action } from "../models/Action.js";
import { Habitation } from "../models/Habitation.js";
import { Photo } from "../models/Photo.js";
import { PriorityWeight } from "../models/PriorityWeight.js";
import { Viewpoint } from "../models/Viewpoint.js";
import { WeeklyReport } from "../models/WeeklyReport.js";
import { Work } from "../models/Work.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import { scopeFilter } from "../utils/scopeFilter.js";

const DEFAULT_WEIGHTS = { distance: 0.25, doli: 0.25, households: 0.25, facilities: 0.25 };

function scopedHabitationFilter(user, mandal) {
  const filter = scopeFilter(user, "habitation");
  if (mandal) filter.mandal = mandal;
  return filter;
}

function normalize(value, max) {
  if (value == null || max <= 0) return 0;
  return Math.min(1, Math.max(0, value / max));
}

function facilityScore(habitation) {
  if (habitation.noRoadWork && habitation.noLinkedWork) return 1;
  if (habitation.noRoadWork || habitation.noLinkedWork) return 0.5;
  return 0;
}

function doliScore(habitation) {
  const value = habitation.doliStatus?.toLowerCase().trim();
  if (!value || value === "no" || value === "none" || value === "not available") return 1;
  return 0;
}

function reasons(habitation, scores) {
  const result = [];
  if (scores.distance >= 0.5) result.push("Far from a road");
  if (scores.doli >= 0.5) result.push("Doli status missing or no");
  if (scores.households >= 0.5) result.push("Large household count");
  if (scores.facilities >= 0.5) result.push("No road or linked work");
  return result;
}

export async function listPriorities(query, user) {
  const filter = scopedHabitationFilter(user, query.mandal);
  const rows = await Habitation.find(filter).lean();
  const maxDistance = Math.max(0, ...rows.map((row) => row.kmToRoad ?? 0));
  const maxHouseholds = Math.max(0, ...rows.map((row) => row.households ?? 0));
  const weights = await PriorityWeight.findOne({ key: "global" }).lean() ?? DEFAULT_WEIGHTS;
  return rows.map((row) => {
    const scores = {
      distance: normalize(row.kmToRoad, maxDistance),
      doli: doliScore(row),
      households: normalize(row.households, maxHouseholds),
      facilities: facilityScore(row),
    };
    const score = Math.round(100 * (
      scores.distance * weights.distance
      + scores.doli * weights.doli
      + scores.households * weights.households
      + scores.facilities * weights.facilities
    ));
    return { appId: row.appId, score, reasons: reasons(row, scores) };
  }).sort((a, b) => b.score - a.score);
}

export async function putPriorityWeights(input) {
  await PriorityWeight.findOneAndUpdate(
    { key: "global" },
    { $set: input },
    { upsert: true, returnDocument: "after" },
  );
  return input;
}

function escalationLevel(days) {
  if (days >= 30) return { level: "EE", threshold: 30 };
  if (days >= 14) return { level: "DEE", threshold: 14 };
  if (days >= 7) return { level: "AE", threshold: 7 };
  return null;
}

export async function listEscalations(user) {
  const scope = scopeFilter(user, "work");
  const works = await Work.find(scope).select("appId").lean();
  const workIds = works.map((work) => work.appId);
  const actions = await Action.find({
    workAppId: { $in: workIds },
    status: "OPEN",
    dueDate: { $lt: new Date(Date.now() - 7 * 86400000) },
  }).lean();
  const now = Date.now();
  return actions.map((action) => {
    const days = Math.floor((now - action.dueDate.getTime()) / 86400000);
    const escalation = escalationLevel(days);
    if (!escalation) return null;
    return {
      actionId: action._id.toString(),
      level: escalation.level,
      since: new Date(action.dueDate.getTime() + escalation.threshold * 86400000),
    };
  }).filter(Boolean).sort((a, b) => b.since - a.since);
}

export async function runEscalationJob() {
  const { User } = await import("../models/User.js");
  const users = await User.find({
    role: { $in: ["ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER"] },
  }).lean();
  for (const user of users) {
    await listEscalations(user);
  }
}

export async function mandalPdf(mandal, user) {
  const scope = scopeFilter(user, "work");
  const works = await Work.find({ ...scope, mandal }).lean();
  const workIds = works.map((work) => work.appId);
  const [reports, actions] = await Promise.all([
    WeeklyReport.find({ workAppId: { $in: workIds }, status: "RETURNED" }).lean(),
    Action.find({ workAppId: { $in: workIds }, status: "OPEN" }).lean(),
  ]);
  const statuses = {};
  for (const work of works) statuses[work.status] = (statuses[work.status] ?? 0) + 1;
  const overdue = actions.filter((action) => action.dueDate < new Date()).length;
  const chunks = [];
  const doc = new PDFDocument({ size: "A4", margin: 36 });
  doc.on("data", (chunk) => chunks.push(chunk));
  const done = new Promise((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));
  doc.fontSize(18).text(`ASR Atlas - ${mandal} summary`, { align: "center" });
  doc.moveDown();
  doc.fontSize(11).text(`Total works: ${works.length}`);
  doc.text(`Returned reports: ${reports.length}`);
  doc.text(`Overdue actions: ${overdue}`);
  doc.moveDown().text("Work status totals");
  for (const [status, count] of Object.entries(statuses)) doc.text(`${status}: ${count}`);
  doc.moveDown().text("Generated: " + new Date().toISOString());
  doc.end();
  return done;
}

function defaultViewpoints(work) {
  if (work.assetType === "road") return ["start", "chainage_landmark", "end"];
  if (work.assetType === "structure") return ["front", "left", "back", "right"];
  return ["start", "end"];
}

export async function photoCoverage(appId, user) {
  const work = await Work.findOne({
    $and: [{ appId }, scopeFilter(user, "work")],
  }).lean();
  if (!work) throw new AppError(404, "NOT_FOUND", "Work not found");
  const [custom, photos] = await Promise.all([
    Viewpoint.find({ workAppId: appId }).select("key").lean(),
    Photo.find({ workAppId: appId }).select("viewpoint").lean(),
  ]);
  const expected = [...new Set([...defaultViewpoints(work), ...custom.map((item) => item.key)])];
  const doneSet = new Set(photos.map((item) => item.viewpoint));
  return {
    done: expected.filter((key) => doneSet.has(key)),
    missing: expected.filter((key) => !doneSet.has(key)),
  };
}

async function geminiText(prompt, inlineData = null) {
  if (!env.AI_GEMINI_APPROVED || !env.GEMINI_API_KEY || !env.GEMINI_MODEL) {
    throw new AppError(409, "AI_NOT_APPROVED", "District approval is required for Gemini");
  }
  const parts = [{ text: prompt }];
  if (inlineData) parts.push({
    inline_data: { mime_type: inlineData.mimeType, data: inlineData.buffer.toString("base64") },
  });
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent`,
    {
      method: "POST",
      headers: { "x-goog-api-key": env.GEMINI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: { responseMimeType: "text/plain" },
      }),
    },
  );
  const text = await response.text();
  if (!response.ok) throw new AppError(502, "AI_PROVIDER_ERROR", "Gemini request failed");
  const parsed = JSON.parse(text);
  const answer = parsed.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("");
  if (!answer) throw new AppError(502, "AI_PROVIDER_ERROR", "Gemini returned no text");
  return answer;
}

export async function transcribeVoice(file, lang) {
  if (lang !== "te") throw new AppError(400, "VALIDATION_ERROR", "Only Telugu is supported");
  const text = await geminiText(
    "Transcribe this Telugu audio exactly. Return only the transcript text.",
    { mimeType: file.mimetype, buffer: file.buffer },
  );
  return { text };
}

async function predefinedRecords(question, user) {
  const scope = scopeFilter(user, "work");
  const normalized = question.toLowerCase();
  if (normalized.includes("returned")) {
    const reports = await WeeklyReport.find({ status: "RETURNED" }).sort({ capturedAt: -1 }).limit(20).lean();
    const works = await Work.find({ ...scope, appId: { $in: reports.map((row) => row.workAppId) } }).lean();
    return { intent: "returned reports", records: works, answer: `${works.length} returned-report works found.` };
  }
  if (normalized.includes("overdue") || normalized.includes("action")) {
    const works = await Work.find(scope).select("appId").lean();
    const actions = await Action.find({
      workAppId: { $in: works.map((work) => work.appId) },
      status: "OPEN", dueDate: { $lt: new Date() },
    }).limit(20).lean();
    const records = await Work.find({ appId: { $in: actions.map((action) => action.workAppId) } }).lean();
    return { intent: "overdue actions", records, answer: `${records.length} works have overdue actions.` };
  }
  if (normalized.includes("missing report")) {
    const works = await Work.find({ ...scope, status: { $in: ["IN_PROGRESS", "HALTED", "NOT_GROUNDED"] } })
      .limit(20).lean();
    return { intent: "missing reports", records: works, answer: `${works.length} ongoing works were listed.` };
  }
  const works = await Work.find(scope).sort({ appId: 1 }).limit(20).lean();
  return { intent: "works", records: works, answer: `${works.length} scoped works found.` };
}

export async function assistantQuery(input, user) {
  const result = await predefinedRecords(input.question, user);
  const records = result.records.map((record) => ({
    appId: record.appId,
    link: `/works/${record.appId}`,
  }));
  let answer = result.answer;
  if (env.AI_GEMINI_APPROVED && env.GEMINI_API_KEY && env.GEMINI_MODEL) {
    const prompt = `Answer the user question only from these scoped records. Never invent. Question: ${input.question}\nRecords: ${JSON.stringify(result.records)}`;
    answer = await geminiText(prompt);
  }
  return { answer, records };
}
