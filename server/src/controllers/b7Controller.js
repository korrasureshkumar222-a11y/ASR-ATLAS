import { asyncHandler } from "../utils/asyncHandler.js";
import { queueCsv, queueRecords, queueSummary } from "../services/dashboardService.js";
import { listNotifications, readNotification } from "../services/notificationService.js";
import { listAudit } from "../services/auditService.js";
import { listBackups, startBackup } from "../services/backupService.js";

export const getQueues = asyncHandler(async (request, response) => {
  return response.json({ data: await queueSummary(request.scopeUser) });
});
export const getQueue = asyncHandler(async (request, response) => {
  const result = await queueRecords(request.validated.params.key, request.validated.query, request.scopeUser);
  return response.json(result);
});
export const exportQueue = asyncHandler(async (request, response) => {
  const csv = await queueCsv(request.validated.params.key, request.scopeUser);
  response.setHeader("Content-Type", "text/csv; charset=utf-8");
  response.setHeader("Content-Disposition", `attachment; filename="${request.validated.params.key}.csv"`);
  return response.send(csv);
});
export const getNotifications = asyncHandler(async (request, response) => {
  return response.json({ data: await listNotifications(request.scopeUser) });
});
export const postNotificationRead = asyncHandler(async (request, response) => {
  return response.json({ data: await readNotification(request.validated.params.id, request.scopeUser) });
});
export const getAuditLog = asyncHandler(async (request, response) => {
  return response.json({ data: await listAudit(request.validated.query) });
});
export const postBackup = asyncHandler(async (_request, response) => {
  return response.status(201).json({ data: await startBackup() });
});
export const getBackups = asyncHandler(async (_request, response) => {
  return response.json({ data: await listBackups() });
});
