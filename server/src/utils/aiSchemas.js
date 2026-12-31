import { z } from "zod";

export const aiParamsSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }).strict();
export const aiDecisionSchema = z.object({
  agree: z.boolean(),
  note: z.string().trim().min(1).max(2000),
}).strict();
export const aiEmptySchema = z.object({}).strict();

export const aiResultSchema = z.object({
  result: z.enum(["visible_progress", "no_visible_change", "possible_damage", "cannot_compare"]),
  component: z.string().nullable(),
  visible_evidence: z.array(z.string()),
  region: z.record(z.string(), z.any()).nullable(),
  not_visible: z.array(z.string()),
  uncertainty: z.string(),
  reason: z.string(),
  quantity_mismatch: z.record(z.string(), z.any()).nullable(),
}).strict();
