import { asyncHandler } from "../utils/asyncHandler.js";
import {
  assistantQuery, listEscalations, listPriorities, mandalPdf,
  photoCoverage, putPriorityWeights, transcribeVoice,
} from "../services/b9Service.js";

export const getPriorities = asyncHandler(async (request, response) => {
  return response.json({ data: await listPriorities(request.validated.query, request.scopeUser) });
});
export const putWeights = asyncHandler(async (request, response) => {
  return response.json({ data: await putPriorityWeights(request.validated.body) });
});
export const getEscalations = asyncHandler(async (request, response) => {
  return response.json({ data: await listEscalations(request.scopeUser) });
});
export const getMandalPdf = asyncHandler(async (request, response) => {
  const buffer = await mandalPdf(request.validated.params.mandal, request.scopeUser);
  response.setHeader("Content-Type", "application/pdf");
  response.setHeader("Content-Disposition", `attachment; filename="${request.validated.params.mandal}.pdf"`);
  return response.send(buffer);
});
export const getPhotoCoverage = asyncHandler(async (request, response) => {
  return response.json({ data: await photoCoverage(request.validated.params.appId, request.scopeUser) });
});
export const postVoiceTranscribe = asyncHandler(async (request, response) => {
  if (!request.file) {
    const { AppError } = await import("../utils/AppError.js");
    throw new AppError(400, "VALIDATION_ERROR", "Audio file is required");
  }
  const data = await transcribeVoice(request.file, request.validated.body.lang);
  return response.json({ data });
});
export const postAssistantQuery = asyncHandler(async (request, response) => {
  return response.json({ data: await assistantQuery(request.validated.body, request.scopeUser) });
});
