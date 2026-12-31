import { Router } from "express";
import { z } from "zod";
import { getCorrections } from "../controllers/correctionController.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { validateRequest } from "../middleware/validate.js";

const router = Router();
router.use(requireAuth, requireRole("ADMIN", "DISTRICT_OFFICER"));
router.get(
  "/",
  validateRequest({
    query: z.object({ appId: z.string().trim().min(1).max(100).optional() }).strict(),
    params: z.object({}).strict(),
  }),
  getCorrections,
);

export default router;
