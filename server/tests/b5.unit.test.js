import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  analyzeImage,
  distanceFromWork,
  hammingDistance,
  isoWeekStart,
} from "../src/services/photoAnalysisService.js";

async function testJpeg(variant = 0) {
  const x = 25 + (variant * 3);
  const svg = `<svg width="128" height="128" xmlns="http://www.w3.org/2000/svg">
    <rect width="128" height="128" fill="#777777"/>
    <path d="M0 90 L32 40 L64 90 L96 30 L128 90" stroke="#eeeeee" stroke-width="6" fill="none"/>
    <rect x="${x}" y="12" width="24" height="25" fill="#222222"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg().toBuffer();
}

describe("B5 image analysis", () => {
  it("decodes real image bytes and emits deterministic content and perceptual hashes", async () => {
    const image = await testJpeg();
    const first = await analyzeImage(image, "image/jpeg");
    const repeated = await analyzeImage(image, "image/jpeg");
    expect(first.sha256).toMatch(/^[a-f\d]{64}$/);
    expect(first.perceptualHash).toMatch(/^[a-f\d]{16}$/);
    expect(first).toMatchObject(repeated);
    expect(Number.isFinite(first.brightness)).toBe(true);
    expect(Number.isFinite(first.blurVariance)).toBe(true);
    await expect(analyzeImage(Buffer.from("TEST invalid image"), "image/jpeg"))
      .rejects.toThrow(/valid JPEG or PNG/);
  });

  it("compares near-identical perceptual hashes and computes point-to-road GPS distance", async () => {
    const first = await analyzeImage(await testJpeg(), "image/jpeg");
    const second = await analyzeImage(await testJpeg(1), "image/jpeg");
    expect(hammingDistance(first.perceptualHash, second.perceptualHash)).toBeLessThanOrEqual(8);
    expect(hammingDistance("0000000000000000", "000000000000000f")).toBe(4);
    expect(distanceFromWork(
      { lat: 18.08, lng: 82.565 },
      { type: "LineString", coordinates: [[82.56, 18.08], [82.57, 18.08]] },
    )).toBeLessThan(10);
  });

  it("starts UTC weeks on Monday", () => {
    const start = isoWeekStart(new Date("2026-12-31T12:00:00.000Z"));
    expect(start.toISOString()).toBe("2026-12-28T00:00:00.000Z");
  });
});
