import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { validateRequest } from "../middleware/validate.js";
import {
  auditQuerySchema, emptyB7Schema, notificationParamsSchema,
  queueKeySchema, queueQuerySchema,
} from "../utils/b7Schemas.js";
import {
  exportQueue, getAuditLog, getBackups, getNotifications, getQueue, getQueues,
  postBackup, postNotificationRead,
} from "../controllers/b7Controller.js";

const router = Router();
const empty = emptyB7Schema;
const all = ["ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER", "ENGINEER"];
const exportRoles = ["ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER"];

router.get("/dashboard/queues", requireAuth, requireRole(...all), validateRequest({ query: empty }), getQueues);
router.get("/dashboard/queues/:key", requireAuth, requireRole(...all), validateRequest({
  params: queueKeySchema, query: queueQuerySchema,
}), getQueue);
router.get("/dashboard/queues/:key/export.csv", requireAuth, requireRole(...exportRoles), validateRequest({
  params: queueKeySchema, query: empty,
}), exportQueue);
router.get("/notifications", requireAuth, requireRole(...all), validateRequest({ query: empty }), getNotifications);
router.post("/notifications/:id/read", requireAuth, requireRole(...all), validateRequest({
  params: notificationParamsSchema, body: empty, query: empty,
}), postNotificationRead);
router.get("/audit-log", requireAuth, requireRole("ADMIN"), validateRequest({
  query: auditQuerySchema,
}), getAuditLog);
router.post("/admin/backups", requireAuth, requireRole("ADMIN"), validateRequest({
  body: empty, query: empty,
}), postBackup);
router.get("/admin/backups", requireAuth, requireRole("ADMIN"), validateRequest({
  query: empty,
}), getBackups);

export default router;
