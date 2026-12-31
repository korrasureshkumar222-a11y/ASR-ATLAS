import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { uploadFieldReport } from "../middleware/fieldUpload.js";
import { validateRequest } from "../middleware/validate.js";
import {
  assignmentCreateSchema,
  assignmentEndSchema,
  assignmentListSchema,
  assignmentParamsSchema,
  emptyFieldSchema,
  fieldReportBodySchema,
  photoParamsSchema,
  reportListSchema,
  reportParamsSchema,
  reportStatusQuerySchema,
  reviewSchema,
  viewpointCreateSchema,
  workParamsSchema,
} from "../utils/fieldSchemas.js";
import {
  getAssignments,
  getFieldAssignments,
  getFieldReportStatuses,
  getPhotoSignedUrl,
  getReportById,
  getReports,
  getViewpoints,
  patchAssignment,
  postAssignment,
  postFieldReport,
  postReportReview,
  postViewpoint,
} from "../controllers/fieldController.js";

const empty = emptyFieldSchema;
const router = Router();

router.post("/assignments", requireAuth, requireRole("ADMIN", "DISTRICT_OFFICER", "DEE"), validateRequest({
  body: assignmentCreateSchema,
  query: empty,
  params: empty,
}), postAssignment);

router.get("/assignments", requireAuth, requireRole("ADMIN", "DISTRICT_OFFICER", "DEE"), validateRequest({
  query: assignmentListSchema,
  params: empty,
}), getAssignments);

router.patch("/assignments/:id", requireAuth, requireRole("ADMIN", "DISTRICT_OFFICER", "DEE"), validateRequest({
  params: assignmentParamsSchema,
  body: assignmentEndSchema,
  query: empty,
}), patchAssignment);

router.get("/works/:appId/viewpoints", requireAuth, requireRole(
  "ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER", "ENGINEER",
), validateRequest({
  params: workParamsSchema,
  query: empty,
}), getViewpoints);

router.post("/works/:appId/viewpoints", requireAuth, requireRole(
  "ADMIN", "DEE", "REVIEWER", "ENGINEER",
), validateRequest({
  params: workParamsSchema,
  body: viewpointCreateSchema,
  query: empty,
}), postViewpoint);

router.get("/field/assignments", requireAuth, requireRole("ENGINEER"), validateRequest({
  params: empty,
  query: empty,
}), getFieldAssignments);

router.post("/field/reports", requireAuth, requireRole("ENGINEER"), uploadFieldReport, validateRequest({
  params: empty,
  query: empty,
  body: fieldReportBodySchema,
}), postFieldReport);

router.get("/field/reports/status", requireAuth, requireRole("ENGINEER"), validateRequest({
  params: empty,
  query: reportStatusQuerySchema,
}), getFieldReportStatuses);

router.get("/reports", requireAuth, requireRole(
  "ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER", "ENGINEER",
), validateRequest({
  query: reportListSchema,
  params: empty,
}), getReports);

router.get("/reports/:id", requireAuth, requireRole(
  "ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER", "ENGINEER",
), validateRequest({
  params: reportParamsSchema,
  query: empty,
}), getReportById);

router.post("/reports/:id/review", requireAuth, requireRole("REVIEWER"), validateRequest({
  params: reportParamsSchema,
  body: reviewSchema,
  query: empty,
}), postReportReview);

router.get("/photos/:id/url", requireAuth, requireRole(
  "ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER", "ENGINEER",
), validateRequest({
  params: photoParamsSchema,
  query: empty,
}), getPhotoSignedUrl);

export default router;
