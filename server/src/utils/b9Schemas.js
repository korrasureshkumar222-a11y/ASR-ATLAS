import { z } from "zod";
import { MANDALS } from "./mandals.js";

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const empty = z.object({}).strict();

export const emptyB9Schema = empty;
export const priorityQuerySchema = z.object({ mandal: z.enum(MANDALS).optional() }).strict();
export const priorityWeightsSchema = z.object({
  distance: z.number().min(0).max(1),
  doli: z.number().min(0).max(1),
  households: z.number().min(0).max(1),
  facilities: z.number().min(0).max(1),
}).strict().refine(
  (value) => Math.abs(value.distance + value.doli + value.households + value.facilities - 1) < 0.00001,
  "Weights must sum to 1",
);
export const mandalParamsSchema = z.object({ mandal: z.enum(MANDALS) }).strict();
export const workParamsSchema = z.object({ appId: z.string().trim().min(1).max(100) }).strict();
export const voiceBodySchema = z.object({ lang: z.literal("te") }).strict();
export const assistantSchema = z.object({
  question: z.string().trim().min(3).max(1000),
}).strict();
export const aiParamsSchema = z.object({ id: objectId }).strict();
