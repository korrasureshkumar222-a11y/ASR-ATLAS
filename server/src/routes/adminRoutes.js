import { Router } from "express";
import { z } from "zod";
import {
  getImports,
  postImport,
} from "../controllers/importController.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { validateRequest } from "../middleware/validate.js";
import { importRequestSchema } from "../utils/importSchemas.js";

const emptySchema = z.object({}).strict();
const router = Router();

router.use(requireAuth, requireRole("ADMIN"));
router.post(
  "/imports",
  validateRequest({
    body: importRequestSchema,
    query: emptySchema,
    params: emptySchema,
  }),
  postImport,
);
router.get(
  "/imports",
  validateRequest({ query: emptySchema, params: emptySchema }),
  getImports,
);

export default router;
