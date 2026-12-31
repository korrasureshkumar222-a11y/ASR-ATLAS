import {
  listCorrections,
  serializeCorrection,
} from "../services/correctionService.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const getCorrections = asyncHandler(async (request, response) => {
  const corrections = await listCorrections(request.validated.query, request.user);
  const data = corrections.map(serializeCorrection);
  return response.json({
    data,
    meta: { page: 1, limit: data.length, total: data.length },
  });
});
