import sharp from "sharp";
import { env } from "../config/env.js";
import { aiResultSchema } from "../utils/aiSchemas.js";

export const AI_PROMPT = "Compare these two photos of the same viewpoint. First check whether they can be compared. Report only visible changes in the structure. Ignore shadows, vehicles, people and weather. Do not estimate a progress percentage. If unsure, return cannot_compare. Return only JSON.";

export class ProviderError extends Error {
  constructor(category, message) {
    super(message);
    this.category = category;
  }
}

function parseJson(text) {
  try {
    const parsed = JSON.parse(text);
    return aiResultSchema.parse(parsed);
  } catch {
    throw new ProviderError("invalid_response", "Provider returned invalid JSON");
  }
}

function classify(status, message) {
  if (status === 408 || status === 504) return new ProviderError("timeout", message);
  if (status === 429) return new ProviderError("rate_limit", message);
  if (status >= 500) return new ProviderError("server_error", message);
  return new ProviderError("invalid_response", message);
}

async function fetchJson(url, options, timeoutMs = env.AI_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const text = await response.text();
    if (!response.ok) throw classify(response.status, text || response.statusText);
    return text;
  } catch (error) {
    if (error.name === "AbortError") throw new ProviderError("timeout", "Provider timeout");
    if (error instanceof ProviderError) throw error;
    throw new ProviderError("server_error", error.message);
  } finally {
    clearTimeout(timer);
  }
}

function dataUrl(buffer, mime = "image/jpeg") {
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

async function joinImages(previous, current) {
  const [a, b] = await Promise.all([
    sharp(previous).resize({ width: 1024, height: 1024, fit: "inside" }).png().toBuffer(),
    sharp(current).resize({ width: 1024, height: 1024, fit: "inside" }).png().toBuffer(),
  ]);
  const meta = await Promise.all([sharp(a).metadata(), sharp(b).metadata()]);
  const h = Math.max(meta[0].height ?? 1024, meta[1].height ?? 1024);
  return sharp({
    create: { width: (meta[0].width ?? 1024) + (meta[1].width ?? 1024), height: h, channels: 3, background: "#ffffff" },
  }).composite([
    { input: a, left: 0, top: 0 },
    { input: b, left: meta[0].width ?? 1024, top: 0 },
  ]).jpeg().toBuffer();
}

export const providerAdapters = {
  gemini: {
    provider: "gemini",
    model: env.GEMINI_MODEL,
    enabled: env.AI_GEMINI_APPROVED && env.GEMINI_PAID_TIER && Boolean(env.GEMINI_API_KEY && env.GEMINI_MODEL),
    async compare(previous, current) {
      const text = await fetchJson(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent`,
        {
          method: "POST",
          headers: { "x-goog-api-key": env.GEMINI_API_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [
              { text: AI_PROMPT },
              { inline_data: { mime_type: "image/jpeg", data: previous.toString("base64") } },
              { inline_data: { mime_type: "image/jpeg", data: current.toString("base64") } },
            ] }],
            generationConfig: { responseMimeType: "application/json" },
          }),
        },
      );
      const response = JSON.parse(text);
      const answer = response.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("");
      if (!answer) throw new ProviderError("invalid_response", "Gemini returned no text");
      return parseJson(answer);
    },
  },
  cloudflare: {
    provider: "cloudflare",
    model: env.CLOUDFLARE_AI_MODEL,
    enabled: env.AI_CLOUDFLARE_APPROVED && Boolean(env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_AUTH_TOKEN && env.CLOUDFLARE_AI_MODEL),
    async compare(previous, current) {
      const joined = await joinImages(previous, current);
      const text = await fetchJson(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID)}/ai/run/${env.CLOUDFLARE_AI_MODEL}`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${env.CLOUDFLARE_AUTH_TOKEN}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: `${AI_PROMPT}\nThe joined image has previous photo on the left and current photo on the right.`,
            image: [joined.toString("base64")],
          }),
        },
      );
      const response = JSON.parse(text);
      const answer = response.result?.response ?? response.result;
      if (typeof answer !== "string") throw new ProviderError("invalid_response", "Cloudflare returned no text");
      return parseJson(answer);
    },
  },
  xai: {
    provider: "xai",
    model: env.XAI_MODEL,
    enabled: env.AI_XAI_APPROVED && Boolean(env.XAI_API_KEY && env.XAI_MODEL),
    async compare(previous, current) {
      const text = await fetchJson("https://api.grok.com/v1/responses", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.XAI_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: env.XAI_MODEL,
          input: [{ role: "user", content: [
            { type: "input_image", image_url: dataUrl(previous), detail: "high" },
            { type: "input_image", image_url: dataUrl(current), detail: "high" },
            { type: "input_text", text: AI_PROMPT },
          ] }],
          text: { format: { type: "json_object" } },
        }),
      });
      const response = JSON.parse(text);
      const answer = response.output_text ?? response.output?.flatMap((item) => item.content ?? [])
        .map((item) => item.text ?? "").join("");
      if (!answer) throw new ProviderError("invalid_response", "xAI returned no text");
      return parseJson(answer);
    },
  },
};

export function providerOrder() {
  return ["gemini", "cloudflare", "xai"].map((key) => providerAdapters[key]).filter((item) => item.enabled);
}
