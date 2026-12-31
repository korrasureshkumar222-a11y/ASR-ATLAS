export const ASSET_TYPES = Object.freeze(["road", "structure"]);

export const WORK_STATUSES = Object.freeze([
  "IN_PROGRESS",
  "HALTED",
  "NOT_GROUNDED",
  "COMPLETED_HANDOVER_PENDING",
  "HANDED_OVER",
]);

export const ACCESS_VALUES = Object.freeze([
  "connected",
  "suspected_unconnected",
  "confirmed_unconnected",
  "unknown",
]);

export const REPORT_STATUSES = Object.freeze(["SUBMITTED", "ACCEPTED", "RETURNED"]);

export const PHOTO_FLAGS = Object.freeze([
  "GPS_FAR",
  "GPS_LOW_ACCURACY",
  "NEAR_DUPLICATE",
  "BLURRY",
  "DARK",
]);

export const AI_STATUSES = Object.freeze(["PENDING", "DONE", "BASELINE", "FAILED"]);
export const AI_RESULTS = Object.freeze([
  "visible_progress",
  "no_visible_change",
  "possible_damage",
  "cannot_compare",
]);
export const REVIEW_DECISIONS = Object.freeze(["ACCEPT", "RETURN"]);

export const ISSUE_TYPES = Object.freeze([
  "repeated_id",
  "duplicate_line",
  "no_name",
  "unmatched_village",
  "unmapped",
  "needs_check",
]);
