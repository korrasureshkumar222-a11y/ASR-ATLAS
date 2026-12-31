import {
  addClaim,
  addExtension,
  addOfficerAssignment,
  closeAction,
  createAction,
  createAgreement,
  createBill,
  createContractor,
  createDamageRecord,
  createPayment,
  getDocumentUrl,
  getWorkDetail,
  getWorkHistory as loadWorkHistory,
  listActions,
  listContractors,
  listDamageRecords,
  putSanction,
  recordHandover,
  updateBill,
  updateContractor,
  updateDamageRecord,
  updateWork,
  verifyDamageRepair,
} from "../services/workFileService.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const getWork = asyncHandler(async (request, response) => {
  const data = await getWorkDetail(request.validated.params.appId, request.scopeUser);
  return response.json({ data });
});

export const patchWork = asyncHandler(async (request, response) => {
  const data = await updateWork(
    request.validated.params.appId,
    request.validated.body,
    request.scopeUser,
  );
  return response.json({ data });
});

export const getWorkHistory = asyncHandler(async (request, response) => {
  const data = await loadWorkHistory(request.validated.params.appId, request.scopeUser);
  return response.json({
    data,
    meta: { page: 1, limit: data.length, total: data.length },
  });
});

export const putWorkSanction = asyncHandler(async (request, response) => {
  const data = await putSanction(
    request.validated.params.appId,
    request.validated.body,
    request.scopeUser,
  );
  return response.json({ data });
});

export const postWorkAgreement = asyncHandler(async (request, response) => {
  const data = await createAgreement(
    request.validated.params.appId,
    request.validated.body,
    request.scopeUser,
  );
  return response.status(201).json({ data });
});

export const getContractors = asyncHandler(async (request, response) => {
  const data = await listContractors(request.validated.query, request.scopeUser);
  return response.json({
    data,
    meta: { page: 1, limit: data.length, total: data.length },
  });
});

export const postContractor = asyncHandler(async (request, response) => {
  const data = await createContractor(request.validated.body, request.scopeUser);
  return response.status(201).json({ data });
});

export const patchContractor = asyncHandler(async (request, response) => {
  const data = await updateContractor(
    request.validated.params.id,
    request.validated.body,
    request.scopeUser,
  );
  return response.json({ data });
});

export const postWorkOfficer = asyncHandler(async (request, response) => {
  const data = await addOfficerAssignment(
    request.validated.params.appId,
    request.validated.body,
    request.scopeUser,
  );
  return response.status(201).json({ data });
});

export const postWorkExtension = asyncHandler(async (request, response) => {
  const data = await addExtension(
    request.validated.params.appId,
    request.validated.body,
    request.scopeUser,
  );
  return response.status(201).json({ data });
});

export const postWorkBill = asyncHandler(async (request, response) => {
  const data = await createBill(
    request.validated.params.appId,
    request.validated.body,
    request.scopeUser,
  );
  return response.status(201).json({ data });
});

export const patchBill = asyncHandler(async (request, response) => {
  const data = await updateBill(
    request.validated.params.id,
    request.validated.body,
    request.scopeUser,
  );
  return response.json({ data });
});

export const postBillPayment = asyncHandler(async (request, response) => {
  const data = await createPayment(
    request.validated.params.id,
    request.validated.body,
    request.scopeUser,
  );
  return response.status(201).json({ data });
});

export const postWorkClaim = asyncHandler(async (request, response) => {
  const data = await addClaim(
    request.validated.params.appId,
    request.validated.body,
    request.scopeUser,
  );
  return response.status(201).json({ data });
});

export const postWorkHandover = asyncHandler(async (request, response) => {
  const data = await recordHandover(
    request.validated.params.appId,
    request.validated.body,
    request.file,
    request.scopeUser,
  );
  return response.status(201).json({ data });
});

export const postWorkAction = asyncHandler(async (request, response) => {
  const data = await createAction(
    request.validated.params.appId,
    request.validated.body,
    request.scopeUser,
  );
  return response.status(201).json({ data });
});

export const getActions = asyncHandler(async (request, response) => {
  const data = await listActions(request.validated.query, request.scopeUser);
  return response.json({
    data,
    meta: { page: 1, limit: data.length, total: data.length },
  });
});

export const postActionClose = asyncHandler(async (request, response) => {
  const data = await closeAction(
    request.validated.params.id,
    request.validated.body.note,
    request.file,
    request.scopeUser,
  );
  return response.json({ data });
});

export const getDocument = asyncHandler(async (request, response) => {
  const data = await getDocumentUrl(request.validated.params.id, request.scopeUser);
  return response.json({ data });
});

export const getDamageRecords = asyncHandler(async (request, response) => {
  const data = await listDamageRecords(request.validated.query, request.scopeUser);
  return response.json({
    data,
    meta: { page: 1, limit: data.length, total: data.length },
  });
});

export const postDamageRecord = asyncHandler(async (request, response) => {
  const data = await createDamageRecord(request.validated.body, request.scopeUser);
  return response.status(201).json({ data });
});

export const patchDamageRecord = asyncHandler(async (request, response) => {
  const data = await updateDamageRecord(
    request.validated.params.id,
    request.validated.body,
    request.scopeUser,
  );
  return response.json({ data });
});

export const postDamageRepairVerification = asyncHandler(async (request, response) => {
  const data = await verifyDamageRepair(
    request.validated.params.id,
    request.validated.body,
    request.scopeUser,
  );
  return response.json({ data });
});
