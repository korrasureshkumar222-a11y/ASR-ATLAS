import { Router } from "express";
import { z } from "zod";
import { getReconciliationReport } from "../controllers/importController.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { validateRequest } from "../middleware/validate.js";

const router = Router();
router.use(requireAuth, requireRole("ADMIN", "DISTRICT_OFFICER"));
router.get(
  "/",
  validateRequest({ query: z.object({}).strict(), params: z.object({}).strict() }),
  getReconciliationReport,
);

export default router;
