import { Router } from "express";
import { z } from "zod";
import { exportHabitationsCsv, exportWorksCsv } from "../controllers/exportController.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { validateRequest } from "../middleware/validate.js";
import { csvWorksQuerySchema, habitationExportQuerySchema } from "../utils/atlasSchemas.js";

const emptySchema = z.object({}).strict();
const router = Router();
router.use(requireAuth, requireRole("ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER"));

router.get("/works.csv", validateRequest({
  query: csvWorksQuerySchema,
  params: emptySchema,
}), exportWorksCsv);

router.get("/habitations.csv", validateRequest({
  query: habitationExportQuerySchema,
  params: emptySchema,
}), exportHabitationsCsv);

export default router;
