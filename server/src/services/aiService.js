import { AiComparison } from "../models/AiComparison.js";
import { AiJob } from "../models/AiJob.js";
import { AiUsage } from "../models/AiUsage.js";
import { Photo } from "../models/Photo.js";
import { WeeklyReport } from "../models/WeeklyReport.js";
import { Work } from "../models/Work.js";
import { env } from "../config/env.js";
import { objectStorage } from "../config/objectStorage.js";
import { AppError } from "../utils/AppError.js";
import { scopeFilter } from "../utils/scopeFilter.js";
import { ProviderError, providerOrder } from "./aiProviderService.js";

const COST = { gemini: env.GEMINI_COST_PER_CALL, cloudflare: env.CLOUDFLARE_COST_PER_CALL, xai: env.XAI_COST_PER_CALL };

function toId(value) { return value ? value.toString() : null; }

function serializeAi(ai) {
  return {
    id: toId(ai._id), photoId: toId(ai.photoId), status: ai.status,
    result: ai.result ?? null, component: ai.component ?? null,
    visibleEvidence: ai.visibleEvidence ?? [], region: ai.region ?? null,
    notVisible: ai.notVisible ?? [], uncertainty: ai.uncertainty ?? null,
    reason: ai.reason ?? null, quantityMismatch: ai.quantityMismatch ?? null,
    gapDays: ai.gapDays ?? null, previousPhotoId: toId(ai.previousPhotoId),
    provider: ai.provider ?? null, model: ai.model ?? null, version: ai.version ?? null,
    comparedAt: ai.comparedAt ?? null,
    decision: ai.decision ? {
      by: toId(ai.decision.by), at: ai.decision.at, agree: ai.decision.agree,
      note: ai.decision.note ?? null,
    } : null,
  };
}

async function findScopedPhoto(id, user) {
  const photo = await Photo.findById(id).lean();
  if (!photo) throw new AppError(404, "NOT_FOUND", "Photo not found");
  const report = await WeeklyReport.findOne({ photos: photo._id }).select("workAppId").lean();
  if (!report) throw new AppError(404, "NOT_FOUND", "Photo not found");
  const work = await Work.findOne({ appId: report.workAppId, ...scopeFilter(user, "work") }).lean();
  if (!work) throw new AppError(404, "NOT_FOUND", "Photo not found");
  return { photo, report, work };
}

export async function getPhotoAi(id, user) {
  await findScopedPhoto(id, user);
  const ai = await AiComparison.findOne({ photoId: id }).lean();
  if (!ai) throw new AppError(404, "NOT_FOUND", "AI comparison not found");
  return serializeAi(ai);
}

export async function retryPhotoAi(id, user) {
  await findScopedPhoto(id, user);
  const ai = await AiComparison.findOne({ photoId: id });
  if (!ai) throw new AppError(404, "NOT_FOUND", "AI comparison not found");
  if (ai.status === "BASELINE") throw new AppError(409, "CONFLICT", "Baseline has no AI call");
  ai.status = "PENDING";
  ai.lastError = null;
  await ai.save();
  await AiJob.findOneAndUpdate(
    { photoId: id },
    { $set: { status: "PENDING", attempts: 0, nextRunAt: new Date(), lockedAt: null, lastError: null } },
    { upsert: true, new: true },
  );
  return { status: "PENDING" };
}

export async function decidePhotoAi(id, input, user) {
  await findScopedPhoto(id, user);
  const ai = await AiComparison.findOne({ photoId: id });
  if (!ai) throw new AppError(404, "NOT_FOUND", "AI comparison not found");
  ai.decision = { by: user._id, at: new Date(), agree: input.agree, note: input.note };
  await ai.save();
  return serializeAi(ai);
}

export async function getAiUsage(user) {
  if (user.role !== "ADMIN") throw new AppError(403, "FORBIDDEN", "You do not have permission");
  return AiUsage.find().sort({ provider: 1, model: 1 }).lean();
}

export async function enqueueAiForReport(reportId) {
  const report = await WeeklyReport.findById(reportId).lean();
  if (!report) return;
  for (const photoId of report.photos) {
    const existing = await AiComparison.findOne({ photoId }).lean();
    if (existing) continue;
    const current = await Photo.findById(photoId).lean();
    if (!current) continue;
    const previous = await Photo.findOne({
      workAppId: report.workAppId, viewpoint: current.viewpoint,
      capturedAt: { $lt: current.capturedAt }, _id: { $ne: current._id },
    }).sort({ capturedAt: -1 }).lean();
    const gapDays = previous ? Math.round((current.capturedAt - previous.capturedAt) / 86_400_000) : null;
    let ai;
    try {
      ai = await AiComparison.create({
        photoId: current._id,
        status: previous ? "PENDING" : "BASELINE",
        previousPhotoId: previous?._id ?? null,
        gapDays,
      });
    } catch (error) {
      if (error?.code !== 11000) throw error;
      ai = await AiComparison.findOne({ photoId: current._id });
    }
    if (!ai) continue;
    if (previous) {
      try {
        await AiJob.findOneAndUpdate(
          { photoId: current._id },
          { $setOnInsert: { status: "PENDING", attempts: 0, nextRunAt: new Date() } },
          { upsert: true },
        );
      } catch (error) {
        if (error?.code !== 11000) throw error;
      }
    } else {
      await AiComparison.updateOne(
        { _id: ai._id },
        { $set: { comparedAt: new Date(), version: "baseline" } },
      );
    }
  }
}

export function scheduleRetry(job, error) {
  job.status = "PENDING";
  job.attempts += 1;
  job.nextRunAt = new Date(Date.now() + env.AI_BACKOFF_BASE_MS * (2 ** Math.min(job.attempts - 1, 8)));
  job.lockedAt = null;
  job.lastError = error.message;
  return job;
}

export async function runProviderFallback(previous, current, providers = providerOrder(), onCall = async () => {}) {
  let invalid;
  for (const provider of providers) {
    await onCall(provider, false);
    try {
      return { result: await provider.compare(previous, current), provider };
    } catch (error) {
      await onCall(provider, true);
      if (error instanceof ProviderError && error.category === "invalid_response") {
        invalid = error;
        break;
      }
      if (error instanceof ProviderError && ["timeout", "rate_limit", "server_error"].includes(error.category)) continue;
      throw error;
    }
  }
  if (invalid) throw invalid;
  throw new ProviderError("server_error", "All providers failed");
}

export async function processAiJob(job, providers = providerOrder()) {
  const ai = await AiComparison.findOne({ photoId: job.photoId });
  if (!ai || ai.status === "BASELINE") {
    job.status = "DONE"; await job.save(); return;
  }
  const current = await Photo.findById(job.photoId).lean();
  const previous = ai.previousPhotoId ? await Photo.findById(ai.previousPhotoId).lean() : null;
  if (!current || !previous) {
    ai.status = "BASELINE"; ai.comparedAt = new Date(); ai.version = "baseline"; await ai.save();
    job.status = "DONE"; await job.save(); return;
  }
  const [prevBuffer, currBuffer] = await Promise.all([
    objectStorage.getPrivateObject(previous.storageKey),
    objectStorage.getPrivateObject(current.storageKey),
  ]);
  try {
    const recordUsage = async (provider, failure) => {
      await AiUsage.findOneAndUpdate(
        { provider: provider.provider, model: provider.model },
        {
          $inc: failure ? { failures: 1 } : { calls: 1 },
          $setOnInsert: { estimatedCost: COST[provider.provider] },
        },
        { upsert: true },
      );
    };
    const { result, provider } = await runProviderFallback(
      prevBuffer,
      currBuffer,
      providers,
      recordUsage,
    );
    ai.status = "DONE"; ai.result = result.result; ai.component = result.component;
    ai.visibleEvidence = result.visible_evidence; ai.region = result.region;
    ai.notVisible = result.not_visible; ai.uncertainty = result.uncertainty;
    ai.reason = result.reason; ai.quantityMismatch = result.quantity_mismatch;
    ai.provider = provider.provider; ai.model = provider.model; ai.version = "1";
    ai.comparedAt = new Date(); await ai.save();
    job.status = "DONE"; await job.save();
  } catch (error) {
    scheduleRetry(job, error); await job.save();
    ai.status = "PENDING"; ai.lastError = error.message; await ai.save();
  }
}

export async function processNextAiJob() {
  const job = await AiJob.findOneAndUpdate(
    { status: "PENDING", nextRunAt: { $lte: new Date() } },
    { $set: { status: "RUNNING", lockedAt: new Date() } },
    { sort: { nextRunAt: 1 }, new: true },
  );
  if (!job) return;
  await processAiJob(job);
}

export function startAiWorker() {
  void processNextAiJob();
  return setInterval(() => void processNextAiJob(), env.AI_WORKER_INTERVAL_MS);
}
