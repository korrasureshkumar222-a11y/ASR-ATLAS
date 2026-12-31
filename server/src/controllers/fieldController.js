import {
  createAssignment,
  createWorkViewpoint,
  endAssignment,
  getFieldReportStatuses as listFieldReportStatuses,
  getPhotoUrl,
  getReport,
  getWorkViewpoints,
  listAssignments,
  listFieldAssignments,
  listReports,
  reviewReport,
  submitFieldReport,
} from "../services/fieldService.js";
import { enqueueAiForReport } from "../services/aiService.js";
import { emitDashboardForWork } from "../services/socketService.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const postAssignment = asyncHandler(async (request, response) => {
  const data = await createAssignment(request.validated.body, request.scopeUser);
  return response.status(201).json({ data });
});

export const getAssignments = asyncHandler(async (request, response) => {
  const data = await listAssignments(request.validated.query, request.scopeUser);
  return response.json({ data, meta: { page: 1, limit: data.length, total: data.length } });
});

export const patchAssignment = asyncHandler(async (request, response) => {
  const data = await endAssignment(
    request.validated.params.id,
    request.validated.body,
    request.scopeUser,
  );
  return response.json({ data });
});

export const getViewpoints = asyncHandler(async (request, response) => {
  const data = await getWorkViewpoints(request.validated.params.appId, request.scopeUser);
  return response.json({ data, meta: { page: 1, limit: data.length, total: data.length } });
});

export const postViewpoint = asyncHandler(async (request, response) => {
  const data = await createWorkViewpoint(
    request.validated.params.appId,
    request.validated.body,
    request.scopeUser,
  );
  return response.status(201).json({ data });
});

export const getFieldAssignments = asyncHandler(async (request, response) => {
  const data = await listFieldAssignments(request.scopeUser);
  return response.json({ data, meta: { page: 1, limit: data.length, total: data.length } });
});

export const postFieldReport = asyncHandler(async (request, response) => {
  const result = await submitFieldReport(
    request.validated.body.report,
    request.files,
    request.scopeUser,
  );
  await enqueueAiForReport(result.report.id);
  await emitDashboardForWork(result.report.workAppId, "dashboard:update", {
    type: "report_submitted", workAppId: result.report.workAppId,
  });
  await emitDashboardForWork(result.report.workAppId, "queue:update", {
    type: "report_submitted", workAppId: result.report.workAppId,
  });
  await emitDashboardForWork(result.report.workAppId, "notification:new", {
    type: "report_submitted", workAppId: result.report.workAppId,
  });
  return response.status(result.status).json({ data: result.report });
});

export const getFieldReportStatuses = asyncHandler(async (request, response) => {
  const data = await listFieldReportStatuses(
    request.validated.query.clientReportIds,
    request.scopeUser,
  );
  return response.json({ data, meta: { page: 1, limit: data.length, total: data.length } });
});

export const getReports = asyncHandler(async (request, response) => {
  const result = await listReports(request.validated.query, request.scopeUser);
  return response.json(result);
});

export const getReportById = asyncHandler(async (request, response) => {
  const data = await getReport(request.validated.params.id, request.scopeUser);
  return response.json({ data });
});

export const postReportReview = asyncHandler(async (request, response) => {
  const data = await reviewReport(
    request.validated.params.id,
    request.validated.body,
    request.scopeUser,
  );
  return response.json({ data });
});

export const getPhotoSignedUrl = asyncHandler(async (request, response) => {
  const data = await getPhotoUrl(request.validated.params.id, request.scopeUser);
  return response.json({ data });
});
