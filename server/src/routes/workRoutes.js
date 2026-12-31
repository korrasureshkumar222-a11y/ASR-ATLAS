import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { uploadActionProof, uploadHandoverDocument } from "../middleware/upload.js";
import { validateRequest } from "../middleware/validate.js";
import {
  actionCloseSchema,
  actionCreateSchema,
  actionListQuerySchema,
  agreementSchema,
  billCreateSchema,
  billPatchSchema,
  claimSchema,
  contractorCreateSchema,
  contractorPatchSchema,
  contractorQuerySchema,
  damageCreateSchema,
  damageListQuerySchema,
  damagePatchSchema,
  emptySchema,
  extensionSchema,
  handoverSchema,
  mongoIdParamsSchema,
  officerAssignmentSchema,
  paymentSchema,
  repairVerificationSchema,
  sanctionSchema,
  workParamsSchema,
  workPatchSchema,
} from "../utils/workSchemas.js";
import {
  getActions,
  getContractors,
  getDamageRecords,
  getDocument,
  getWork,
  getWorkHistory,
  patchBill,
  patchContractor,
  patchDamageRecord,
  patchWork,
  postActionClose,
  postBillPayment,
  postContractor,
  postDamageRecord,
  postDamageRepairVerification,
  postWorkAction,
  postWorkAgreement,
  postWorkBill,
  postWorkClaim,
  postWorkExtension,
  postWorkHandover,
  postWorkOfficer,
  putWorkSanction,
} from "../controllers/workFileController.js";

const empty = emptySchema;
const router = Router();
router.use(requireAuth);

router.get("/works/:appId/history", requireRole("ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER"), validateRequest({
  params: workParamsSchema,
  query: empty,
}), getWorkHistory);

router.get("/works/:appId", requireRole("ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER", "ENGINEER"), validateRequest({
  params: workParamsSchema,
  query: empty,
}), getWork);

router.patch("/works/:appId", requireRole("ADMIN"), validateRequest({
  params: workParamsSchema,
  body: workPatchSchema,
  query: empty,
}), patchWork);

router.put("/works/:appId/sanction", requireRole("ADMIN", "DISTRICT_OFFICER"), validateRequest({
  params: workParamsSchema,
  body: sanctionSchema,
  query: empty,
}), putWorkSanction);

router.post("/works/:appId/agreement", requireRole("ADMIN", "DISTRICT_OFFICER"), validateRequest({
  params: workParamsSchema,
  body: agreementSchema,
  query: empty,
}), postWorkAgreement);

router.post("/works/:appId/officers", requireRole("ADMIN", "DISTRICT_OFFICER", "EE"), validateRequest({
  params: workParamsSchema,
  body: officerAssignmentSchema,
  query: empty,
}), postWorkOfficer);

router.post("/works/:appId/extensions", requireRole("ADMIN", "DISTRICT_OFFICER", "EE"), validateRequest({
  params: workParamsSchema,
  body: extensionSchema,
  query: empty,
}), postWorkExtension);

router.post("/works/:appId/bills", requireRole("ADMIN", "DISTRICT_OFFICER", "EE"), validateRequest({
  params: workParamsSchema,
  body: billCreateSchema,
  query: empty,
}), postWorkBill);

router.post("/works/:appId/claims", requireRole("ADMIN", "DISTRICT_OFFICER", "EE"), validateRequest({
  params: workParamsSchema,
  body: claimSchema,
  query: empty,
}), postWorkClaim);

router.post("/works/:appId/handover", requireRole("ADMIN", "DISTRICT_OFFICER", "EE"), uploadHandoverDocument, validateRequest({
  params: workParamsSchema,
  body: handoverSchema,
  query: empty,
}), postWorkHandover);

router.post("/works/:appId/actions", requireRole("ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER"), validateRequest({
  params: workParamsSchema,
  body: actionCreateSchema,
  query: empty,
}), postWorkAction);

router.get("/contractors", requireRole("ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER"), validateRequest({
  query: contractorQuerySchema,
  params: empty,
}), getContractors);

router.post("/contractors", requireRole("ADMIN", "DISTRICT_OFFICER"), validateRequest({
  body: contractorCreateSchema,
  query: empty,
  params: empty,
}), postContractor);

router.patch("/contractors/:id", requireRole("ADMIN", "DISTRICT_OFFICER"), validateRequest({
  params: mongoIdParamsSchema,
  body: contractorPatchSchema,
  query: empty,
}), patchContractor);

router.patch("/bills/:id", requireRole("ADMIN", "DISTRICT_OFFICER", "EE"), validateRequest({
  params: mongoIdParamsSchema,
  body: billPatchSchema,
  query: empty,
}), patchBill);

router.post("/bills/:id/payments", requireRole("ADMIN", "DISTRICT_OFFICER"), validateRequest({
  params: mongoIdParamsSchema,
  body: paymentSchema,
  query: empty,
}), postBillPayment);

router.get("/actions", requireRole("ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER"), validateRequest({
  query: actionListQuerySchema,
  params: empty,
}), getActions);

router.post("/actions/:id/close", requireRole("ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER"), uploadActionProof, validateRequest({
  params: mongoIdParamsSchema,
  body: actionCloseSchema,
  query: empty,
}), postActionClose);

router.get("/documents/:id/url", requireRole("ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER"), validateRequest({
  params: mongoIdParamsSchema,
  query: empty,
}), getDocument);

router.get("/damage-records", requireRole("ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER", "ENGINEER"), validateRequest({
  query: damageListQuerySchema,
  params: empty,
}), getDamageRecords);

router.post("/damage-records", requireRole("ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER", "ENGINEER"), validateRequest({
  body: damageCreateSchema,
  query: empty,
  params: empty,
}), postDamageRecord);

router.patch("/damage-records/:id", requireRole("ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER"), validateRequest({
  params: mongoIdParamsSchema,
  body: damagePatchSchema,
  query: empty,
}), patchDamageRecord);

router.post("/damage-records/:id/verify-repair", requireRole("REVIEWER", "DEE", "EE"), validateRequest({
  params: mongoIdParamsSchema,
  body: repairVerificationSchema,
  query: empty,
}), postDamageRepairVerification);

export default router;
