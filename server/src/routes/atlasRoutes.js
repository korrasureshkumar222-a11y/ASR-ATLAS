import { Router } from "express";
import {
  getHabitationById,
  getHabitations,
  getLookups,
  getMapFeatures,
  getProposals,
  getSummary,
  getWorks,
  patchHabitation,
  postProposal,
  postProposalDecision,
  search,
} from "../controllers/atlasController.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { validateRequest } from "../middleware/validate.js";
import {
  commonWorkFilterSchema,
  emptySchema,
  habitationParamsSchema,
  habitationPatchSchema,
  habitationsQuerySchema,
  mapQuerySchema,
  proposalCreateSchema,
  proposalDecisionSchema,
  proposalParamsSchema,
  proposalsQuerySchema,
  searchQuerySchema,
  worksQuerySchema,
} from "../utils/atlasSchemas.js";

const allRoles = ["ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER", "ENGINEER"];
const router = Router();
router.use(requireAuth);

router.get("/lookups", requireRole(...allRoles), validateRequest({
  query: emptySchema,
  params: emptySchema,
}), getLookups);

router.get("/search", requireRole(...allRoles), validateRequest({
  query: searchQuerySchema,
  params: emptySchema,
}), search);

router.get("/habitations", requireRole(...allRoles), validateRequest({
  query: habitationsQuerySchema,
  params: emptySchema,
}), getHabitations);

router.get("/habitations/:appId", requireRole(...allRoles), validateRequest({
  params: habitationParamsSchema,
  query: emptySchema,
}), getHabitationById);

router.patch("/habitations/:appId", requireRole("ADMIN", "DISTRICT_OFFICER"), validateRequest({
  params: habitationParamsSchema,
  body: habitationPatchSchema,
  query: emptySchema,
}), patchHabitation);

router.post("/habitation-proposals", requireRole("ENGINEER", "REVIEWER", "DEE", "EE"), validateRequest({
  body: proposalCreateSchema,
  query: emptySchema,
  params: emptySchema,
}), postProposal);

router.get("/habitation-proposals", requireRole(...allRoles), validateRequest({
  query: proposalsQuerySchema,
  params: emptySchema,
}), getProposals);

router.post("/habitation-proposals/:id/decision", requireRole("ADMIN", "DISTRICT_OFFICER"), validateRequest({
  params: proposalParamsSchema,
  body: proposalDecisionSchema,
  query: emptySchema,
}), postProposalDecision);

router.get("/works", requireRole(...allRoles), validateRequest({
  query: worksQuerySchema,
  params: emptySchema,
}), getWorks);

router.get("/map/features", requireRole(...allRoles), validateRequest({
  query: mapQuerySchema,
  params: emptySchema,
}), getMapFeatures);

router.get("/summary", requireRole(...allRoles), validateRequest({
  query: commonWorkFilterSchema,
  params: emptySchema,
}), getSummary);

export default router;
