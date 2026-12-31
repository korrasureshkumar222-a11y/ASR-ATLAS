export function completionStatus(progress, hasHandoverDocument) {
  if (progress === 100) {
    return hasHandoverDocument ? "HANDED_OVER" : "COMPLETED_HANDOVER_PENDING";
  }
  return null;
}

export function pendingCertified(netPassed, paid) {
  return netPassed - paid;
}
