import { Habitation } from "../models/Habitation.js";
import { Issue } from "../models/Issue.js";
import { AppError } from "../utils/AppError.js";
import { scopeFilter } from "../utils/scopeFilter.js";

export async function listQualityIssues({ type }, user) {
  const query = { ...scopeFilter(user) };
  if (type) {
    query.type = type;
  }
  return Issue.find(query).sort({ type: 1, appId: 1 }).lean();
}

export async function resolveQualityIssue(id, input, user) {
  const issue = await Issue.findOne({ _id: id, ...scopeFilter(user) });
  if (!issue) {
    throw new AppError(404, "NOT_FOUND", "Data-quality issue not found");
  }

  if (input.habitationAppId && issue.type !== "unmatched_village") {
    throw new AppError(400, "VALIDATION_ERROR", "habitationAppId is only valid for unmatched_village issues");
  }
  if (input.action === "CONFIRM" && issue.type === "unmatched_village" && !input.habitationAppId) {
    throw new AppError(400, "VALIDATION_ERROR", "habitationAppId is required to confirm an unmatched_village issue");
  }
  if (input.action !== "CONFIRM" && input.habitationAppId) {
    throw new AppError(400, "VALIDATION_ERROR", "habitationAppId is only valid when confirming");
  }

  if (input.habitationAppId) {
    const habitation = await Habitation.findOne({
      appId: input.habitationAppId,
      ...scopeFilter(user),
    });
    if (!habitation) {
      throw new AppError(404, "NOT_FOUND", "Habitation not found");
    }
  }

  if (issue.status === "RESOLVED") {
    if (
      issue.resolutionAction === input.action
      && issue.habitationAppId === (input.habitationAppId ?? null)
      && issue.note === input.note
    ) {
      return issue;
    }
    throw new AppError(409, "CONFLICT", "Data-quality issue is already resolved");
  }

  issue.status = "RESOLVED";
  issue.resolutionAction = input.action;
  issue.habitationAppId = input.habitationAppId ?? null;
  issue.note = input.note;
  issue.resolvedBy = user._id;
  issue.resolvedAt = new Date();
  await issue.save();
  return issue;
}

export function serializeIssue(issue) {
  return {
    id: issue.id ?? issue._id.toString(),
    type: issue.type,
    appId: issue.appId,
    detail: issue.detail,
    suggestion: issue.suggestion,
    status: issue.status,
  };
}
