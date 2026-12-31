import { z } from "zod";
import { ACCESS_VALUES, WORK_STATUSES } from "./dataEnums.js";

const emptySchema = z.object({}).strict();
const optionalText = (max = 120) => z.string().trim().min(1).max(max).optional();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Must be a valid Mongo id");
const page = z.coerce.number().int().min(1).max(100000).default(1);
const limit = z.coerce.number().int().min(1).max(200).default(50);

export const commonWorkFilterSchema = z.object({
  mandal: optionalText(),
  gp: optionalText(),
  department: optionalText(),
  assetType: z.enum(["road", "structure"]).optional(),
  workType: optionalText(),
  grant: optionalText(),
  year: z.coerce.number().int().min(1900).max(2200).optional(),
  contractorId: objectId.optional(),
  officerId: objectId.optional(),
  status: z.enum(WORK_STATUSES).optional(),
  q: optionalText(200),
}).strict();

export const worksQuerySchema = commonWorkFilterSchema.extend({
  page,
  limit,
});

export const csvWorksQuerySchema = commonWorkFilterSchema;

const bboxSchema = z.string().transform((value, context) => {
  const coordinates = value.split(",").map((part) => Number(part.trim()));
  if (
    coordinates.length !== 4
    || coordinates.some((coordinate) => !Number.isFinite(coordinate))
    || coordinates[0] < -180
    || coordinates[2] > 180
    || coordinates[1] < -90
    || coordinates[3] > 90
    || coordinates[0] >= coordinates[2]
    || coordinates[1] >= coordinates[3]
  ) {
    context.addIssue({ code: "custom", message: "bbox must be minLng,minLat,maxLng,maxLat" });
    return z.NEVER;
  }
  return coordinates;
});

const layerSchema = z.string().transform((value, context) => {
  const allowed = new Set(["works", "habitations", "roads", "structures"]);
  const layers = [...new Set(value.split(",").map((layer) => layer.trim()).filter(Boolean))];
  if (!layers.length || layers.some((layer) => !allowed.has(layer))) {
    context.addIssue({
      code: "custom",
      message: "layers must contain works, habitations, roads, or structures",
    });
    return z.NEVER;
  }
  return layers;
});

export const mapQuerySchema = commonWorkFilterSchema.extend({
  bbox: bboxSchema.optional(),
  layers: layerSchema.optional(),
});

export const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(200),
}).strict();

export const habitationsQuerySchema = z.object({
  mandal: optionalText(),
  gp: optionalText(),
  access: z.enum(ACCESS_VALUES).optional(),
  q: optionalText(200),
  page,
  limit,
}).strict();

export const habitationExportQuerySchema = z.object({
  mandal: optionalText(),
  gp: optionalText(),
  access: z.enum(ACCESS_VALUES).optional(),
  q: optionalText(200),
}).strict();

export const habitationParamsSchema = z.object({
  appId: z.string().trim().min(1).max(100),
}).strict();

export const habitationPatchSchema = z.object({
  access: z.enum(ACCESS_VALUES).optional(),
  doliStatus: z.string().trim().min(1).max(100).nullable().optional(),
  households: z.number().int().min(0).nullable().optional(),
  reason: z.string().trim().min(1).max(2000),
}).strict().refine(
  (input) => ["access", "doliStatus", "households"].some((field) => Object.hasOwn(input, field)),
  "At least one habitation field is required",
);

const pointSchema = z.object({
  type: z.literal("Point"),
  coordinates: z.tuple([
    z.number().min(-180).max(180),
    z.number().min(-90).max(90),
  ]),
}).strict();

export const proposalCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  mandal: z.string().trim().min(1).max(120),
  gp: z.string().trim().min(1).max(160),
  location: pointSchema,
  note: z.string().trim().min(1).max(2000),
}).strict();

export const proposalsQuerySchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
}).strict();

export const proposalParamsSchema = z.object({
  id: objectId,
}).strict();

export const proposalDecisionSchema = z.object({
  approve: z.boolean(),
  reason: z.string().trim().min(1).max(2000),
}).strict();

export { emptySchema };
