import { randomUUID } from "node:crypto";
import { Assignment } from "../models/Assignment.js";
import { Handover } from "../models/Handover.js";
import { Photo } from "../models/Photo.js";
import { ReviewDecision } from "../models/ReviewDecision.js";
import { User } from "../models/User.js";
import { Viewpoint } from "../models/Viewpoint.js";
import { WeeklyReport } from "../models/WeeklyReport.js";
import { Work } from "../models/Work.js";
import { appendAudit, withTransaction } from "../utils/transactions.js";
import { FIELD_CONFIG } from "../config/fieldConfig.js";
import { objectStorage } from "../config/objectStorage.js";
import { logger } from "../config/logger.js";
import { AppError } from "../utils/AppError.js";
import { completionStatus } from "../utils/workStatus.js";
import { buildWorkFilter } from "./workFilterService.js";
import {
  analyzeImage,
  distanceFromWork,
  hammingDistance,
  isoWeekStart,
} from "./photoAnalysisService.js";

const WORK_FIELDS = [
  "appId", "assetType", "name", "type", "sourceId", "mandal", "gp", "habitation",
  "department", "status", "grant", "estimateCost", "needsCheck", "progress", "lastReportAt",
];

function toId(value) {
  return value ? value.toString() : null;
}

function serializeWork(work) {
  return Object.fromEntries(WORK_FIELDS.map((field) => [field, work[field] ?? null]));
}

function serializeViewpoint(viewpoint) {
  return {
    id: viewpoint.id ?? toId(viewpoint._id),
    key: viewpoint.key,
    label: viewpoint.label,
    location: viewpoint.location ?? null,
  };
}

function serializePhoto(photo, url = null) {
  return {
    id: toId(photo._id),
    clientPhotoId: photo.clientPhotoId,
    viewpoint: photo.viewpoint,
    capturedAt: photo.capturedAt,
    gps: {
      lat: photo.gps.lat,
      lng: photo.gps.lng,
      accuracyM: photo.gps.accuracyM,
    },
    distanceM: photo.distanceM ?? null,
    flags: photo.flags ?? [],
    url,
    ai: photo.ai ?? null,
  };
}

async function serializeReports(reports) {
  const engineerIds = [...new Set(reports.map((report) => report.engineer.toString()))];
  const photoIds = [...new Set(reports.flatMap((report) => report.photos.map(String)))];
  const [engineers, photoRows] = await Promise.all([
    engineerIds.length ? User.find({ _id: { $in: engineerIds } }).select("name").lean() : [],
    photoIds.length ? Photo.find({ _id: { $in: photoIds } }).lean() : [],
  ]);
  const engineerById = new Map(engineers.map((engineer) => [engineer._id.toString(), engineer]));
  const photoById = new Map(photoRows.map((photo) => [photo._id.toString(), photo]));
  return Promise.all(reports.map(async (report) => {
    const photos = await Promise.all(report.photos.map(async (id) => {
      const photo = photoById.get(id.toString());
      if (!photo) return null;
      const url = await objectStorage.signPrivateObjectUrl(
        photo.storageKey,
        FIELD_CONFIG.signedUrlSeconds,
      );
      return serializePhoto(photo, url);
    }));
    const engineer = engineerById.get(report.engineer.toString());
    const review = report.review ?? null;
    return {
      id: toId(report._id),
      clientReportId: report.clientReportId,
      workAppId: report.workAppId,
      status: report.status,
      capturedAt: report.capturedAt,
      receivedAt: report.receivedAt,
      engineer: engineer ? { id: toId(report.engineer), name: engineer.name } : null,
      stage: report.stage ?? null,
      quantities: report.quantities ?? [],
      progress: report.progress ?? null,
      expenditure: report.expenditure ?? null,
      workDone: report.workDone ?? null,
      bottleneck: report.bottleneck ?? null,
      nextAction: report.nextAction ?? null,
      noChangeReason: report.noChangeReason ?? null,
      photos: photos.filter(Boolean),
      review: review ? {
        by: toId(review.by),
        at: review.at,
        decision: review.decision,
        reason: review.reason ?? null,
        deadline: review.deadline ?? null,
      } : null,
    };
  }));
}

async function serializeReport(report) {
  const [serialized] = await serializeReports([report]);
  return serialized;
}

function defaultViewpoints(work) {
  if (work.assetType === "road") {
    return [
      { key: "start", label: "Start" },
      { key: "chainage_landmark", label: "Chainage / landmark" },
      { key: "end", label: "End" },
    ];
  }
  const type = (work.type ?? "").toLowerCase();
  if (type.includes("bridge")) {
    return [
      { key: "approach_a", label: "Approach 1" },
      { key: "approach_b", label: "Approach 2" },
      { key: "side", label: "Side" },
      { key: "underneath", label: "Underneath" },
    ];
  }
  if (type.includes("tank")) {
    return [
      { key: "front", label: "Front" },
      { key: "side", label: "Side" },
      { key: "pipe", label: "Pipe" },
    ];
  }
  return [
    { key: "front", label: "Front" },
    { key: "left", label: "Left" },
    { key: "back", label: "Back" },
    { key: "right", label: "Right" },
  ];
}

async function viewpointsForWork(work) {
  const stored = await Viewpoint.find({ workAppId: work.appId }).sort({ createdAt: 1, _id: 1 }).lean();
  const merged = new Map(defaultViewpoints(work).map((viewpoint) => [
    viewpoint.key,
    { ...viewpoint, id: `default-${viewpoint.key}`, location: null },
  ]));
  for (const viewpoint of stored) {
    merged.set(viewpoint.key, viewpoint);
  }
  return [...merged.values()].map(serializeViewpoint);
}

async function findScopedWork(appId, user, session = null) {
  const scope = await buildWorkFilter({}, user);
  let query = Work.findOne({ $and: [scope, { appId }] });
  if (session) query = query.session(session);
  const work = await query;
  if (!work) throw new AppError(404, "NOT_FOUND", "Work not found");
  return work;
}

async function findScopedReport(id, user, session = null) {
  let query = WeeklyReport.findById(id);
  if (session) query = query.session(session);
  const report = await query;
  if (!report) throw new AppError(404, "NOT_FOUND", "Report not found");
  const work = await findScopedWork(report.workAppId, user, session);
  return { report, work };
}

async function findScopedAssignment(id, user, session = null) {
  let query = Assignment.findById(id);
  if (session) query = query.session(session);
  const assignment = await query;
  if (!assignment) throw new AppError(404, "NOT_FOUND", "Assignment not found");
  const work = await findScopedWork(assignment.workAppId, user, session);
  return { assignment, work };
}

async function requireEngineer(id, session = null) {
  let query = User.findOne({ _id: id, role: "ENGINEER", active: true }).select("name role");
  if (session) query = query.session(session);
  const engineer = await query;
  if (!engineer) throw new AppError(404, "NOT_FOUND", "Active engineer not found");
  return engineer;
}

function serializeAssignment(assignment, engineer) {
  return {
    id: toId(assignment._id),
    workAppId: assignment.workAppId,
    engineerId: toId(assignment.engineerId),
    engineer: engineer ? { id: toId(engineer._id), name: engineer.name } : null,
    from: assignment.from,
    to: assignment.to ?? null,
  };
}

export async function createAssignment(input, user) {
  return withTransaction(async (session) => {
    const work = await findScopedWork(input.workAppId, user, session);
    const engineer = await requireEngineer(input.engineerId, session);
    const overlapping = await Assignment.exists({
      workAppId: work.appId,
      engineerId: engineer._id,
      $or: [{ to: null }, { to: { $gte: input.from } }],
    }).session(session);
    if (overlapping) {
      throw new AppError(409, "CONFLICT", "Engineer already has an overlapping assignment to this work");
    }
    const [assignment] = await Assignment.create([{
      workAppId: work.appId,
      engineerId: engineer._id,
      from: input.from,
    }], { session });
    await appendAudit(session, user, {
      entity: "Assignment",
      entityId: assignment._id.toString(),
      action: "ASSIGNMENT_CREATED",
      changes: { workAppId: work.appId, engineerId: engineer._id.toString(), from: input.from },
      mandal: work.mandal,
      department: work.department,
    });
    return serializeAssignment(assignment, engineer);
  });
}

export async function listAssignments(query, user) {
  const workFilter = await buildWorkFilter({}, user);
  const workAppIds = await Work.find(workFilter).distinct("appId");
  if (query.workAppId && !workAppIds.includes(query.workAppId)) {
    throw new AppError(404, "NOT_FOUND", "Work not found");
  }
  const filter = { workAppId: { $in: workAppIds } };
  if (query.workAppId) filter.workAppId = query.workAppId;
  if (query.engineerId) filter.engineerId = query.engineerId;
  const assignments = await Assignment.find(filter).sort({ from: -1, _id: -1 }).lean();
  const engineers = assignments.length
    ? await User.find({ _id: { $in: assignments.map((item) => item.engineerId) } })
      .select("name")
      .lean()
    : [];
  const engineerById = new Map(engineers.map((engineer) => [engineer._id.toString(), engineer]));
  return assignments.map((assignment) => serializeAssignment(
    assignment,
    engineerById.get(assignment.engineerId.toString()),
  ));
}

export async function endAssignment(id, input, user) {
  return withTransaction(async (session) => {
    const { assignment, work } = await findScopedAssignment(id, user, session);
    if (assignment.to) {
      throw new AppError(409, "CONFLICT", "Assignment has already ended");
    }
    if (input.to < assignment.from) {
      throw new AppError(400, "VALIDATION_ERROR", "Assignment end must not precede its start");
    }
    const engineer = await User.findById(assignment.engineerId).select("name");
    if (!engineer) throw new AppError(404, "NOT_FOUND", "Engineer not found");
    assignment.to = input.to;
    await assignment.save({ session });
    await appendAudit(session, user, {
      entity: "Assignment",
      entityId: assignment._id.toString(),
      action: "ASSIGNMENT_ENDED",
      changes: { workAppId: work.appId, to: input.to },
      mandal: work.mandal,
      department: work.department,
    });
    return serializeAssignment(assignment, engineer);
  });
}

export async function getWorkViewpoints(appId, user) {
  const work = await findScopedWork(appId, user);
  return viewpointsForWork(work);
}

export async function createWorkViewpoint(appId, input, user) {
  return withTransaction(async (session) => {
    const work = await findScopedWork(appId, user, session);
    const [viewpoint] = await Viewpoint.create([{
      workAppId: work.appId,
      key: input.key,
      label: input.label,
      location: input.location ?? null,
    }], { session });
    await appendAudit(session, user, {
      entity: "Viewpoint",
      entityId: viewpoint._id.toString(),
      action: "VIEWPOINT_CREATED",
      changes: { workAppId: work.appId, key: viewpoint.key, label: viewpoint.label },
      mandal: work.mandal,
      department: work.department,
    });
    return serializeViewpoint(viewpoint);
  });
}

function isoWeekEnd(date) {
  const end = isoWeekStart(date);
  end.setUTCDate(end.getUTCDate() + 7);
  return end;
}

async function previousPhotosByViewpoint(work, viewpoints, weekStart) {
  const previousReports = await WeeklyReport.find({
    workAppId: work.appId,
    status: "ACCEPTED",
    capturedAt: { $lt: weekStart },
  }).select("photos capturedAt").sort({ capturedAt: -1, _id: -1 }).lean();
  const photoIds = previousReports.flatMap((report) => report.photos);
  if (!photoIds.length) return new Map();
  const photos = await Photo.find({ _id: { $in: photoIds } }).lean();
  const photoById = new Map(photos.map((photo) => [photo._id.toString(), photo]));
  const previous = new Map();
  for (const report of previousReports) {
    for (const id of report.photos) {
      const photo = photoById.get(id.toString());
      if (photo && !previous.has(photo.viewpoint)) {
        previous.set(photo.viewpoint, photo);
      }
    }
  }
  const keys = new Set(viewpoints.map((viewpoint) => viewpoint.key));
  return new Map([...previous].filter(([key]) => keys.has(key)));
}

export async function listFieldAssignments(user) {
  const workFilter = await buildWorkFilter({}, user);
  const works = await Work.find({
    $and: [workFilter, { status: { $in: ["IN_PROGRESS", "HALTED"] } }],
  }).sort({ mandal: 1, name: 1, appId: 1 }).lean();
  const now = new Date();
  const weekStart = isoWeekStart(now);
  const weekEnd = isoWeekEnd(now);
  const acceptedThisWeek = new Set(await WeeklyReport.distinct("workAppId", {
    workAppId: { $in: works.map((work) => work.appId) },
    status: "ACCEPTED",
    capturedAt: { $gte: weekStart, $lt: weekEnd },
  }));
  return Promise.all(works.map(async (work) => {
    const viewpoints = await viewpointsForWork(work);
    const previousPhotos = await previousPhotosByViewpoint(work, viewpoints, weekStart);
    const rows = await Promise.all(viewpoints.map(async (viewpoint) => {
      const photo = previousPhotos.get(viewpoint.key);
      if (!photo) return { key: viewpoint.key, label: viewpoint.label, previousPhoto: null };
      const url = await objectStorage.signPrivateObjectUrl(
        photo.storageKey,
        FIELD_CONFIG.signedUrlSeconds,
      );
      return {
        key: viewpoint.key,
        label: viewpoint.label,
        previousPhoto: serializePhoto(photo, url),
      };
    }));
    return {
      work: serializeWork(work),
      location: work.location ?? null,
      viewpoints: rows,
      dueThisWeek: !acceptedThisWeek.has(work.appId),
    };
  }));
}

async function requireAssignmentAt(workAppId, engineerId, capturedAt) {
  const assignment = await Assignment.findOne({
    workAppId,
    engineerId,
    from: { $lte: capturedAt },
    $or: [{ to: null }, { to: { $gte: capturedAt } }],
  }).lean();
  if (!assignment) throw new AppError(404, "NOT_FOUND", "Assigned work not found");
}

async function rejectDuplicateSha(analyses) {
  const hashes = analyses.map((analysis) => analysis.sha256);
  if (new Set(hashes).size !== hashes.length) {
    throw new AppError(409, "DUPLICATE_PHOTO", "The same image cannot be submitted twice");
  }
  if (await Photo.exists({ sha256: { $in: hashes } })) {
    throw new AppError(409, "DUPLICATE_PHOTO", "This photo has already been used in another report");
  }
}

async function classifyNearDuplicates(workAppId, input, analyses) {
  for (let index = 0; index < analyses.length; index += 1) {
    for (let previous = 0; previous < index; previous += 1) {
      if (
        hammingDistance(analyses[index].perceptualHash, analyses[previous].perceptualHash)
        <= FIELD_CONFIG.perceptualHashDistance
      ) {
        throw new AppError(
          409,
          "CONFLICT",
          "These photos are near-duplicates from the same visit; capture another side",
        );
      }
    }
  }

  const flags = analyses.map(() => []);
  await Promise.all(input.photos.map(async (photo, index) => {
    const weekStart = isoWeekStart(photo.capturedAt);
    const previousPhotos = await Photo.find({
      workAppId,
      viewpoint: photo.viewpoint,
      capturedAt: { $lt: weekStart },
      perceptualHash: { $ne: null },
    }).select("perceptualHash").lean();
    if (previousPhotos.some((previous) => (
      hammingDistance(analyses[index].perceptualHash, previous.perceptualHash)
      <= FIELD_CONFIG.perceptualHashDistance
    ))) {
      flags[index].push("NEAR_DUPLICATE");
    }
  }));
  return flags;
}

async function removeUploadedObjects(keys) {
  await Promise.all(keys.map(async (key) => {
    try {
      await objectStorage.deletePrivateObject(key);
    } catch (error) {
      logger.error({
        code: "OBJECT_STORAGE_CLEANUP_FAILED",
        errorType: error?.name ?? "Error",
      }, "Could not remove an unreferenced private field photo");
    }
  }));
}

function isDuplicateKey(error, field) {
  return error?.code === 11000 && (
    error.keyPattern?.[field] === 1
    || error.message?.includes(field)
  );
}

export async function submitFieldReport(input, files, user) {
  const existing = await WeeklyReport.findOne({
    clientReportId: input.clientReportId,
    engineer: user._id,
  });
  if (existing) {
    return { status: 200, report: await serializeReport(existing) };
  }
  const receivedAt = new Date();

  if (!Array.isArray(files) || files.length !== input.photos.length) {
    throw new AppError(400, "VALIDATION_ERROR", "Attach one photo file for each report photo entry");
  }

  await requireAssignmentAt(input.workAppId, user._id, input.capturedAt);
  const scopedUser = user.assignedWorkAppIds?.includes(input.workAppId)
    ? user
    : { ...user, assignedWorkAppIds: [...(user.assignedWorkAppIds ?? []), input.workAppId] };
  const work = await findScopedWork(input.workAppId, scopedUser);
  const viewpoints = await viewpointsForWork(work);
  const viewpointKeys = new Set(viewpoints.map((viewpoint) => viewpoint.key));
  if (input.photos.some((photo) => !viewpointKeys.has(photo.viewpoint))) {
    throw new AppError(400, "VALIDATION_ERROR", "Each photo must use a viewpoint defined for this work");
  }

  const analyses = await Promise.all(files.map((file) => analyzeImage(file.buffer, file.mimetype)
    .catch((error) => {
      if (error instanceof TypeError) {
        throw new AppError(400, "VALIDATION_ERROR", error.message);
      }
      throw error;
    })));
  await rejectDuplicateSha(analyses);
  const flagsByPhoto = await classifyNearDuplicates(work.appId, input, analyses);

  const latestReport = await WeeklyReport.findOne({
    workAppId: work.appId,
    capturedAt: { $lte: input.capturedAt },
  }).sort({ capturedAt: -1, createdAt: -1 }).select("progress").lean();
  if (latestReport && latestReport.progress === input.progress && !input.noChangeReason) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "noChangeReason is required when progress is unchanged",
    );
  }

  const photoInputs = input.photos.map((photo, index) => {
    const flags = flagsByPhoto[index];
    if (analyses[index].blurVariance < FIELD_CONFIG.blurVarianceMinimum) flags.push("BLURRY");
    if (analyses[index].brightness < FIELD_CONFIG.brightnessMinimum) flags.push("DARK");
    if (analyses[index].brightness > FIELD_CONFIG.brightnessMaximum) {
      throw new AppError(400, "VALIDATION_ERROR", "Photo is overexposed; retake it before syncing");
    }
    if (photo.gps.accuracyM > FIELD_CONFIG.gpsLowAccuracyMeters) flags.push("GPS_LOW_ACCURACY");
    const distanceM = distanceFromWork(photo.gps, work.location);
    if (distanceM !== null && distanceM > FIELD_CONFIG.gpsFarMeters) flags.push("GPS_FAR");
    return {
      ...photo,
      distanceM,
      flags: [...new Set(flags)],
      ...analyses[index],
    };
  });

  const uploadedKeys = [];
  let reportId = null;
  let reusedReport = false;
  try {
    for (const [index, file] of files.entries()) {
      const storageKey = `photos/${randomUUID()}`;
      uploadedKeys.push(storageKey);
      await objectStorage.uploadPrivateObject(storageKey, file);
      photoInputs[index].storageKey = storageKey;
    }

    await withTransaction(async (session) => {
      const concurrentReport = await WeeklyReport.findOne({
        clientReportId: input.clientReportId,
        engineer: user._id,
      }).session(session);
      if (concurrentReport) {
        reportId = concurrentReport._id;
        reusedReport = true;
        return;
      }
      const photos = await Photo.create(photoInputs.map((photo) => ({
        workAppId: work.appId,
        clientPhotoId: photo.clientPhotoId,
        sha256: photo.sha256,
        perceptualHash: photo.perceptualHash,
        viewpoint: photo.viewpoint,
        capturedAt: photo.capturedAt,
        gps: {
          ...photo.gps,
          location: { type: "Point", coordinates: [photo.gps.lng, photo.gps.lat] },
        },
        distanceM: photo.distanceM,
        flags: photo.flags,
        storageKey: photo.storageKey,
      })), { session });
      const [report] = await WeeklyReport.create([{
        clientReportId: input.clientReportId,
        workAppId: work.appId,
        status: "SUBMITTED",
        capturedAt: input.capturedAt,
        receivedAt,
        engineer: user._id,
        stage: input.stage ?? null,
        quantities: input.quantities,
        progress: input.progress,
        expenditure: input.expenditure ?? null,
        workDone: input.workDone ?? null,
        bottleneck: input.bottleneck ?? null,
        nextAction: input.nextAction ?? null,
        noChangeReason: input.noChangeReason ?? null,
        photos: photos.map((photo) => photo._id),
      }], { session });
      await appendAudit(session, user, {
        entity: "WeeklyReport",
        entityId: report._id.toString(),
        action: "FIELD_REPORT_SUBMITTED",
        changes: {
          workAppId: work.appId,
          clientReportId: report.clientReportId,
          photoCount: photos.length,
          photoIds: photos.map((photo) => photo._id.toString()),
        },
        mandal: work.mandal,
        department: work.department,
      });
      reportId = report._id;
    });
  } catch (error) {
    await removeUploadedObjects(uploadedKeys);
    if (isDuplicateKey(error, "clientReportId") || isDuplicateKey(error, "engineer")) {
      const concurrentReport = await WeeklyReport.findOne({
        clientReportId: input.clientReportId,
        engineer: user._id,
      });
      if (concurrentReport) {
        return { status: 200, report: await serializeReport(concurrentReport) };
      }
    }
    if (isDuplicateKey(error, "sha256")) {
      throw new AppError(409, "DUPLICATE_PHOTO", "This photo has already been used in another report");
    }
    throw error;
  }
  if (reusedReport) await removeUploadedObjects(uploadedKeys);
  const report = await WeeklyReport.findById(reportId);
  return { status: reusedReport ? 200 : 201, report: await serializeReport(report) };
}

export async function getFieldReportStatuses(clientReportIds, user) {
  const reports = await WeeklyReport.find({
    engineer: user._id,
    clientReportId: { $in: clientReportIds },
  }).select("clientReportId status").lean();
  return reports.map((report) => ({
    clientReportId: report.clientReportId,
    serverId: toId(report._id),
    status: report.status,
  }));
}

export async function listReports(query, user) {
  const workQuery = {};
  if (query.workAppId) workQuery.appId = query.workAppId;
  if (query.mandal) workQuery.mandal = query.mandal;
  const baseWorkFilter = await buildWorkFilter(workQuery, user);
  const workFilter = query.workAppId
    ? { $and: [baseWorkFilter, { appId: query.workAppId }] }
    : baseWorkFilter;
  const workAppIds = await Work.find(workFilter).distinct("appId");
  if (query.workAppId && !workAppIds.length) throw new AppError(404, "NOT_FOUND", "Work not found");
  const filter = { workAppId: { $in: workAppIds } };
  if (query.status) filter.status = query.status;
  const [total, reports] = await Promise.all([
    WeeklyReport.countDocuments(filter),
    WeeklyReport.find(filter)
      .sort({ receivedAt: -1, _id: -1 })
      .skip((query.page - 1) * FIELD_CONFIG.reportPageSize)
      .limit(FIELD_CONFIG.reportPageSize)
      .lean(),
  ]);
  return {
    data: await serializeReports(reports),
    meta: {
      page: query.page,
      limit: FIELD_CONFIG.reportPageSize,
      total,
    },
  };
}

export async function getReport(id, user) {
  const { report } = await findScopedReport(id, user);
  return serializeReport(report);
}

export async function reviewReport(id, input, user) {
  return withTransaction(async (session) => {
    const { report, work } = await findScopedReport(id, user, session);
    const at = new Date();
    report.status = input.decision === "ACCEPT" ? "ACCEPTED" : "RETURNED";
    report.review = {
      by: user._id,
      at,
      decision: input.decision,
      reason: input.reason ?? null,
      deadline: input.deadline ?? null,
    };
    await report.save({ session });
    await ReviewDecision.create([{
      reportId: report._id,
      by: user._id,
      at,
      decision: input.decision,
      reason: input.reason ?? null,
      deadline: input.deadline ?? null,
    }], { session });
    await appendAudit(session, user, {
      entity: "WeeklyReport",
      entityId: report._id.toString(),
      action: `FIELD_REPORT_${input.decision}`,
      changes: {
        workAppId: work.appId,
        reason: input.reason ?? null,
        deadline: input.deadline ?? null,
      },
      mandal: work.mandal,
      department: work.department,
    });

    if (
      input.decision === "ACCEPT"
      && (!work.lastReportAt || report.capturedAt >= work.lastReportAt)
    ) {
      const handoverExists = await Handover.exists({
        workAppId: work.appId,
        documentId: { $ne: null },
      }).session(session);
      if (handoverExists && report.progress !== 100) {
        throw new AppError(409, "CONFLICT", "Progress cannot be lowered after handover");
      }
      const oldStatus = work.status;
      work.progress = report.progress;
      work.expenditure = report.expenditure;
      work.bottleneck = report.bottleneck;
      work.lastReportAt = report.capturedAt;
      if (report.progress === 100) {
        if (!["COMPLETED_HANDOVER_PENDING", "HANDED_OVER"].includes(work.status)) {
          work.completionPriorStatus = work.status;
        }
        work.status = completionStatus(report.progress, Boolean(handoverExists));
      } else if (work.status === "COMPLETED_HANDOVER_PENDING") {
        work.status = work.completionPriorStatus ?? "IN_PROGRESS";
        work.completionPriorStatus = null;
      }
      await work.save({ session });
      await appendAudit(session, user, {
        entity: "Work",
        entityId: work.appId,
        action: "ACCEPTED_REPORT_APPLIED",
        changes: {
          reportId: report._id.toString(),
          progress: report.progress,
          expenditure: report.expenditure,
          oldStatus,
          status: work.status,
        },
        mandal: work.mandal,
        department: work.department,
      });
    }
    return report._id;
  }).then((reportId) => getReport(reportId, user));
}

export async function getPhotoUrl(id, user) {
  const photo = await Photo.findById(id).lean();
  if (!photo) throw new AppError(404, "NOT_FOUND", "Photo not found");
  const report = await WeeklyReport.findOne({ photos: photo._id }).select("workAppId").lean();
  if (!report) throw new AppError(404, "NOT_FOUND", "Photo not found");
  await findScopedWork(report.workAppId, user);
  const expiresAt = new Date(Date.now() + FIELD_CONFIG.signedUrlSeconds * 1000);
  const url = await objectStorage.signPrivateObjectUrl(photo.storageKey, FIELD_CONFIG.signedUrlSeconds);
  return { url, expiresAt };
}
