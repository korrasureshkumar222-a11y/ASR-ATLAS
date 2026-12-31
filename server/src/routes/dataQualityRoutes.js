import { Router } from "express";
import { z } from "zod";
import { getIssues, resolveIssue } from "../controllers/dataQualityController.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { validateRequest } from "../middleware/validate.js";
import { ISSUE_TYPES } from "../utils/dataEnums.js";

const emptySchema = z.object({}).strict();
const querySchema = z.object({
  type: z.enum(ISSUE_TYPES).optional(),
}).strict();
const paramsSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, "Must be a valid issue id"),
}).strict();
const resolveSchema = z.object({
  action: z.enum(["CONFIRM", "REJECT"]),
  habitationAppId: z.string().trim().min(1).max(100).optional(),
  note: z.string().trim().min(1).max(2000),
}).strict();

const router = Router();
router.use(requireAuth);
router.get(
  "/",
  requireRole("ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER"),
  validateRequest({ query: querySchema, params: emptySchema }),
  getIssues,
);
router.post(
  "/:id/resolve",
  requireRole("ADMIN", "DISTRICT_OFFICER"),
  validateRequest({ params: paramsSchema, body: resolveSchema, query: emptySchema }),
  resolveIssue,
);

export default router;
