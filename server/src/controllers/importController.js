import {
  listImportBatches,
  runImport,
  serializeImportBatch,
} from "../services/importService.js";
import { getReconciliation } from "../services/reconciliationService.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const postImport = asyncHandler(async (request, response) => {
  const batch = await runImport(request.validated.body);
  return response.status(201).json({ data: serializeImportBatch(batch) });
});

export const getImports = asyncHandler(async (request, response) => {
  const batches = await listImportBatches(request.user);
  const data = batches.map(serializeImportBatch);
  return response.json({
    data,
    meta: { page: 1, limit: data.length, total: data.length },
  });
});

export const getReconciliationReport = asyncHandler(async (request, response) => {
  const result = await getReconciliation(request.user);
  return response.json({ data: result });
});
