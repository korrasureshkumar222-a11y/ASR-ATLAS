import { getHealth } from "../services/healthService.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const apiHealth = asyncHandler(async (_request, response) => {
  const health = await getHealth();
  return response.status(health.ok ? 200 : 503).json({ data: health });
});

export const basicHealth = asyncHandler(async (_request, response) => {
  const health = await getHealth();
  return response.status(health.ok ? 200 : 503).json({ ok: health.ok });
});
