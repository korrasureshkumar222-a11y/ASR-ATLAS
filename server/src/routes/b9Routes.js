import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { uploadVoiceAudio } from "../middleware/voiceUpload.js";
import { validateRequest } from "../middleware/validate.js";
import {
  assistantSchema, emptyB9Schema, mandalParamsSchema,
  priorityQuerySchema, priorityWeightsSchema, voiceBodySchema, workParamsSchema,
} from "../utils/b9Schemas.js";
import {
  getEscalations, getMandalPdf, getPhotoCoverage, getPriorities,
  postAssistantQuery, postVoiceTranscribe, putWeights,
} from "../controllers/b9Controller.js";

const router = Router();
const empty = emptyB9Schema;
const allExceptEngineer = ["ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER"];
const all = [...allExceptEngineer, "ENGINEER"];

router.get("/priority/habitations", requireAuth, requireRole(...allExceptEngineer), validateRequest({
  query: priorityQuerySchema,
}), getPriorities);
router.put("/priority/weights", requireAuth, requireRole("ADMIN", "DISTRICT_OFFICER"), validateRequest({
  body: priorityWeightsSchema, query: empty,
}), putWeights);
router.get("/escalations", requireAuth, requireRole(...allExceptEngineer), validateRequest({
  query: empty,
}), getEscalations);
router.get("/reports/mandal/:mandal.pdf", requireAuth, requireRole(...allExceptEngineer), validateRequest({
  params: mandalParamsSchema, query: empty,
}), getMandalPdf);
router.get("/works/:appId/photo-coverage", requireAuth, requireRole(...all), validateRequest({
  params: workParamsSchema, query: empty,
}), getPhotoCoverage);
router.post("/voice/transcribe", requireAuth, requireRole("ENGINEER"), uploadVoiceAudio, validateRequest({
  body: voiceBodySchema, query: empty,
}), postVoiceTranscribe);
router.post("/assistant/query", requireAuth, requireRole(...allExceptEngineer), validateRequest({
  body: assistantSchema, query: empty,
}), postAssistantQuery);

export default router;
