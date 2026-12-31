import { describe, expect, it } from "vitest";
import { completionStatus, pendingCertified } from "../src/utils/workStatus.js";
import { sumUniqueWorkCosts } from "../src/utils/workCost.js";

describe("B4 work-file calculations", () => {
  it("calculates unpaid certified balances from payments against that bill", () => {
    expect(pendingCertified(120000, 45000)).toBe(75000);
    expect(pendingCertified(120000, 120000)).toBe(0);
  });

  it("keeps a completed work pending handover until its document exists", () => {
    expect(completionStatus(100, false)).toBe("COMPLETED_HANDOVER_PENDING");
    expect(completionStatus(100, true)).toBe("HANDED_OVER");
    expect(completionStatus(99, false)).toBeNull();
  });

  it("counts a shared work cost once regardless of habitation-link duplication", () => {
    expect(sumUniqueWorkCosts([
      { appId: "TEST-SHARED-ROAD", estimateCost: 250000 },
      { appId: "TEST-SHARED-ROAD", estimateCost: 250000 },
      { appId: "TEST-OTHER-WORK", estimateCost: 125000 },
      { appId: "TEST-UNKNOWN-COST", estimateCost: null },
    ])).toBe(375000);
    expect(sumUniqueWorkCosts([{ appId: "TEST-UNKNOWN-COST", estimateCost: null }])).toBeNull();
  });
});
