import { z } from "zod";

const isoDate = z.union([z.iso.date(), z.iso.datetime()]).transform((value) => new Date(value));

export const importRequestSchema = z.object({
  release: z.string().trim().min(1).max(80),
  cutoffDate: isoDate,
}).strict();
