import {
  listQualityIssues,
  resolveQualityIssue,
  serializeIssue,
} from "../services/dataQualityService.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const getIssues = asyncHandler(async (request, response) => {
  const issues = await listQualityIssues(request.validated.query, request.user);
  const data = issues.map(serializeIssue);
  return response.json({
    data,
    meta: { page: 1, limit: data.length, total: data.length },
  });
});

export const resolveIssue = asyncHandler(async (request, response) => {
  const issue = await resolveQualityIssue(
    request.validated.params.id,
    request.validated.body,
    request.user,
  );
  return response.json({ data: serializeIssue(issue) });
});
