import { describe, expect, it } from "vitest";
import { ProviderError } from "../src/services/aiProviderService.js";
import { runProviderFallback, scheduleRetry } from "../src/services/aiService.js";

const valid = {
  result: "cannot_compare",
  component: null,
  visible_evidence: [],
  region: null,
  not_visible: [],
  uncertainty: "unknown",
  reason: "TEST unsure",
  quantity_mismatch: null,
};

describe("B6 provider fallback", () => {
  it("falls back only for timeout, rate limit or server error", async () => {
    let secondCalled = false;
    const first = {
      provider: "gemini",
      model: "TEST",
      compare: async () => { throw new ProviderError("timeout", "TEST timeout"); },
    };
    const second = {
      provider: "cloudflare",
      model: "TEST",
      compare: async () => { secondCalled = true; return valid; },
    };
    const result = await runProviderFallback(Buffer.from("a"), Buffer.from("b"), [first, second]);
    expect(result.result).toEqual(valid);
    expect(secondCalled).toBe(true);
  });

  it("keeps all-fail jobs pending with backoff", async () => {
    const providers = [
      { provider: "gemini", model: "TEST", compare: async () => {
        throw new ProviderError("rate_limit", "TEST limit");
      } },
      { provider: "xai", model: "TEST", compare: async () => {
        throw new ProviderError("server_error", "TEST server");
      } },
    ];
    await expect(runProviderFallback(Buffer.from("a"), Buffer.from("b"), providers))
      .rejects.toThrow(/All providers failed/);
    const job = { attempts: 0, status: "RUNNING", lockedAt: new Date(), lastError: null };
    scheduleRetry(job, new ProviderError("server_error", "TEST all failed"));
    expect(job.status).toBe("PENDING");
    expect(job.attempts).toBe(1);
    expect(job.nextRunAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("does not fall back on invalid JSON and accepts cannot_compare", async () => {
    let secondCalled = false;
    const invalid = {
      provider: "gemini",
      model: "TEST",
      compare: async () => { throw new ProviderError("invalid_response", "TEST invalid JSON"); },
    };
    const second = {
      provider: "cloudflare",
      model: "TEST",
      compare: async () => { secondCalled = true; return valid; },
    };
    await expect(runProviderFallback(Buffer.from("a"), Buffer.from("b"), [invalid, second]))
      .rejects.toThrow(/invalid JSON/);
    expect(secondCalled).toBe(false);
    const cannotCompare = await runProviderFallback(
      Buffer.from("a"),
      Buffer.from("b"),
      [{ provider: "xai", model: "TEST", compare: async () => valid }],
    );
    expect(cannotCompare.result.result).toBe("cannot_compare");
  });
});
