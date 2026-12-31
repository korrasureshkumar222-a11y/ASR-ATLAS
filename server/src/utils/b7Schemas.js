import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const queueKey = z.enum([
  "missing_reports", "delayed", "stalled", "unpaid_certified",
  "returned", "awaiting_handover",
]);

export const emptyB7Schema = z.object({}).strict();
export const queueKeySchema = z.object({ key: queueKey }).strict();
export const queueQuerySchema = z.object({
  filters: z.string().max(2000).optional(),
  page: z.coerce.number().int().min(1).default(1),
}).strict();
export const notificationParamsSchema = z.object({ id: objectId }).strict();
export const auditQuerySchema = z.object({
  userId: objectId.optional(),
  entity: z.string().trim().min(1).max(80).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
}).strict();
