import { createHash } from "node:crypto";
import sharp from "sharp";
import { distance, nearestPointOnLine, point } from "@turf/turf";
import { FIELD_CONFIG } from "../config/fieldConfig.js";

function median(values) {
  const ordered = [...values].sort((left, right) => left - right);
  return ordered[Math.floor(ordered.length / 2)];
}

function perceptualHash(pixels, size = 32) {
  const coefficients = [];
  for (let u = 0; u < 8; u += 1) {
    for (let v = 0; v < 8; v += 1) {
      let sum = 0;
      for (let x = 0; x < size; x += 1) {
        const xCosine = Math.cos(((2 * x + 1) * u * Math.PI) / (2 * size));
        for (let y = 0; y < size; y += 1) {
          sum += (pixels[(x * size) + y] - 128)
            * xCosine
            * Math.cos(((2 * y + 1) * v * Math.PI) / (2 * size));
        }
      }
      coefficients.push(sum);
    }
  }
  const threshold = median(coefficients.slice(1));
  let hash = 0n;
  for (const coefficient of coefficients) {
    hash = (hash << 1n) | (coefficient > threshold ? 1n : 0n);
  }
  return hash.toString(16).padStart(16, "0");
}

function laplacianVariance(pixels, width, height) {
  let sum = 0;
  let sumSquares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = (y * width) + x;
      const value = (4 * pixels[index])
        - pixels[index - 1]
        - pixels[index + 1]
        - pixels[index - width]
        - pixels[index + width];
      sum += value;
      sumSquares += value * value;
      count += 1;
    }
  }
  const average = sum / count;
  return (sumSquares / count) - (average * average);
}

export function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

export async function analyzeImage(buffer, advertisedMimeType) {
  const image = sharp(buffer, { limitInputPixels: FIELD_CONFIG.maxImagePixels, failOn: "error" }).rotate();
  let metadata;
  try {
    metadata = await image.metadata();
  } catch (error) {
    if (error instanceof Error && /input buffer|unsupported image|corrupt|invalid/i.test(error.message)) {
      throw new TypeError("Uploaded bytes are not a valid JPEG or PNG image");
    }
    throw error;
  }
  const expectedMimeType = metadata.format === "jpeg"
    ? "image/jpeg"
    : metadata.format === "png"
      ? "image/png"
      : null;
  if (
    !expectedMimeType
    || !FIELD_CONFIG.allowedImageFormats.includes(metadata.format)
    || expectedMimeType !== advertisedMimeType
    || (metadata.pages ?? 1) > 1
  ) {
    throw new TypeError("Image bytes must be a single-frame JPEG or PNG matching the declared type");
  }

  let hashPixels;
  let qualityImage;
  try {
    [hashPixels, qualityImage] = await Promise.all([
      image.clone().flatten({ background: "#ffffff" }).greyscale()
        .resize(32, 32, { fit: "fill" }).raw().toBuffer(),
      image.clone().flatten({ background: "#ffffff" }).greyscale()
        .resize(256, 256, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true }),
    ]);
  } catch (error) {
    if (error instanceof Error && /input buffer|unsupported image|corrupt|invalid|pixel limit/i.test(error.message)) {
      throw new TypeError("Uploaded bytes are not a valid JPEG or PNG image");
    }
    throw error;
  }
  const brightness = qualityImage.data.reduce((total, pixel) => total + pixel, 0)
    / qualityImage.data.length;

  return {
    sha256: sha256(buffer),
    perceptualHash: perceptualHash(hashPixels),
    brightness,
    blurVariance: laplacianVariance(
      qualityImage.data,
      qualityImage.info.width,
      qualityImage.info.height,
    ),
  };
}

export function hammingDistance(left, right) {
  let bits = BigInt(`0x${left}`) ^ BigInt(`0x${right}`);
  let distanceCount = 0;
  while (bits > 0n) {
    bits &= bits - 1n;
    distanceCount += 1;
  }
  return distanceCount;
}

export function distanceFromWork(gps, geometry) {
  if (!geometry?.type || !Array.isArray(geometry.coordinates)) return null;
  const reportedPoint = point([gps.lng, gps.lat]);
  if (geometry.type === "Point") {
    return distance(reportedPoint, point(geometry.coordinates), { units: "kilometers" }) * 1000;
  }
  if (geometry.type === "LineString") {
    const nearestPoint = nearestPointOnLine(geometry, reportedPoint);
    return distance(reportedPoint, nearestPoint, { units: "kilometers" }) * 1000;
  }
  if (geometry.type === "MultiLineString") {
    if (!geometry.coordinates.length) return null;
    return Math.min(...geometry.coordinates.map((coordinates) => {
      const nearestPoint = nearestPointOnLine({ type: "LineString", coordinates }, reportedPoint);
      return distance(reportedPoint, nearestPoint, { units: "kilometers" }) * 1000;
    }));
  }
  return null;
}

export function isoWeekStart(date) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const daysSinceMonday = (start.getUTCDay() + 6) % 7;
  start.setUTCDate(start.getUTCDate() - daysSinceMonday);
  return start;
}
