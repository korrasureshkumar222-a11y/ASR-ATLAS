import { z } from "zod";

const emptySchema = z.object({}).strict();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Must be a valid Mongo id");
const isoDate = z.union([z.iso.date(), z.iso.datetime()]).transform((value) => new Date(value));
const text = (max = 200) => z.string().trim().min(1).max(max);
const nullableMoney = z.number().int().min(0).nullable();
const amount = z.number().int().min(0);

export const workParamsSchema = z.object({
  appId: text(100),
}).strict();

export const workPatchSchema = z.object({
  grant: text(160).nullable().optional(),
  estimateCost: nullableMoney.optional(),
  expenditure: nullableMoney.optional(),
  needsCheck: z.boolean().optional(),
  progress: z.number().min(0).max(100).nullable().optional(),
  targetDate: isoDate.nullable().optional(),
  bottleneck: text(2000).nullable().optional(),
  reason: text(2000),
}).strict().refine(
  (input) => ["grant", "estimateCost", "expenditure", "needsCheck", "progress", "targetDate", "bottleneck"]
    .some((field) => Object.hasOwn(input, field)),
  "At least one Work field must be changed",
);

export const sanctionSchema = z.object({
  reference: text(120),
  date: isoDate,
  grant: text(160).nullable(),
  amount,
  startDate: isoDate,
  targetDate: isoDate,
}).strict();

export const agreementSchema = z.object({
  number: text(120),
  value: amount,
  date: isoDate,
  contractorId: objectId.nullable().optional(),
}).strict();

export const contractorQuerySchema = z.object({
  q: text(200).optional(),
}).strict();

export const contractorCreateSchema = z.object({
  name: text(200),
  phone: text(32).nullable().optional(),
  registrationNo: text(120).nullable().optional(),
}).strict();

export const contractorPatchSchema = z.object({
  name: text(200).optional(),
  phone: text(32).nullable().optional(),
}).strict().refine(
  (input) => Object.hasOwn(input, "name") || Object.hasOwn(input, "phone"),
  "At least one contractor field must be changed",
);

export const mongoIdParamsSchema = z.object({
  id: objectId,
}).strict();

export const officerAssignmentSchema = z.object({
  userId: objectId.nullable().optional(),
  name: text(120),
  designation: text(120),
  phone: text(32).nullable().optional(),
  from: isoDate,
  to: isoDate.nullable().optional(),
}).strict().refine(
  (input) => !input.to || input.to >= input.from,
  "to must not be before from",
);

export const extensionSchema = z.object({
  newDate: isoDate,
  approvedBy: text(120),
  orderRef: text(120),
  reason: text(2000),
}).strict();

export const billCreateSchema = z.object({
  billNo: text(120),
  netPassed: amount,
  desk: text(120),
  date: isoDate,
}).strict();

export const billPatchSchema = z.object({
  desk: text(120),
  note: text(2000),
}).strict();

export const paymentSchema = z.object({
  amount: z.number().int().min(1),
  date: isoDate,
  reference: text(120),
}).strict();

export const claimSchema = z.object({
  amount: z.number().int().min(1),
  description: text(2000),
  date: isoDate,
}).strict();

export const handoverSchema = z.object({
  date: isoDate,
  takenOverBy: text(160),
}).strict();

export const actionCreateSchema = z.object({
  bottleneck: text(2000),
  ownerId: objectId,
  dueDate: isoDate,
  note: text(2000),
}).strict();

export const actionListQuerySchema = z.object({
  status: z.enum(["OPEN", "CLOSED"]).optional(),
  ownerId: objectId.optional(),
  overdue: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
}).strict().refine(
  (input) => !(input.overdue === true && input.status === "CLOSED"),
  "Closed actions cannot be overdue",
);

export const actionCloseSchema = z.object({
  note: text(2000),
}).strict();

export const damageListQuerySchema = z.object({
  mandal: text(120).optional(),
  status: z.enum(["OPEN", "REPAIRED"]).optional(),
  workAppId: text(100).optional(),
}).strict();

export const damageCreateSchema = z.object({
  workAppId: text(100),
  stretch: text(500),
  passability: text(120),
  ownerId: objectId,
  deadline: isoDate,
  note: text(2000),
}).strict();

export const damagePatchSchema = z.object({
  passability: text(120).optional(),
  ownerId: objectId.nullable().optional(),
  deadline: isoDate.nullable().optional(),
  reason: text(2000),
}).strict().refine(
  (input) => ["passability", "ownerId", "deadline"].some((field) => Object.hasOwn(input, field)),
  "At least one damage-record field must be changed",
);

export const repairVerificationSchema = z.object({
  photoId: objectId,
  note: text(2000),
}).strict();

export { emptySchema };
