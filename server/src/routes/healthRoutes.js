import { Router } from "express";
import { apiHealth } from "../controllers/healthController.js";
import { validateRequest } from "../middleware/validate.js";
import { z } from "zod";

const router = Router();
router.get("/", validateRequest({ query: z.object({}).strict() }), apiHealth);

export default router;
