import { asyncHandler } from "../utils/asyncHandler.js";
import {
  decidePhotoAi,
  getAiUsage,
  getPhotoAi,
  retryPhotoAi,
} from "../services/aiService.js";

export const getPhotoAiComparison = asyncHandler(async (request, response) => {
  const data = await getPhotoAi(request.validated.params.id, request.scopeUser);
  return response.json({ data });
});

export const postPhotoAiRetry = asyncHandler(async (request, response) => {
  const data = await retryPhotoAi(request.validated.params.id, request.scopeUser);
  return response.json({ data });
});

export const postPhotoAiDecision = asyncHandler(async (request, response) => {
  const data = await decidePhotoAi(
    request.validated.params.id,
    request.validated.body,
    request.scopeUser,
  );
  return response.json({ data });
});

export const getAdminAiUsage = asyncHandler(async (_request, response) => {
  const data = await getAiUsage(_request.scopeUser);
  return response.json({ data });
});
