import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { validateRequest } from "../middleware/validate.js";
import { aiDecisionSchema, aiEmptySchema, aiParamsSchema } from "../utils/aiSchemas.js";
import {
  getAdminAiUsage,
  getPhotoAiComparison,
  postPhotoAiDecision,
  postPhotoAiRetry,
} from "../controllers/aiController.js";

const router = Router();
const empty = aiEmptySchema;

router.get("/photos/:id/ai", requireAuth, requireRole(
  "ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER", "ENGINEER",
), validateRequest({ params: aiParamsSchema, query: empty }), getPhotoAiComparison);

router.post("/photos/:id/ai-retry", requireAuth, requireRole("ADMIN", "REVIEWER"), validateRequest({
  params: aiParamsSchema, body: empty, query: empty,
}), postPhotoAiRetry);

router.post("/photos/:id/ai-decision", requireAuth, requireRole("REVIEWER", "DEE", "EE"), validateRequest({
  params: aiParamsSchema, body: aiDecisionSchema, query: empty,
}), postPhotoAiDecision);

router.get("/admin/ai-usage", requireAuth, requireRole("ADMIN"), validateRequest({
  query: empty, params: empty,
}), getAdminAiUsage);

export default router;
