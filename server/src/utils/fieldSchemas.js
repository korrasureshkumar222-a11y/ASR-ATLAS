import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Must be a valid Mongo id");
const text = (max = 200) => z.string().trim().min(1).max(max);
const isoDateTime = z.iso.datetime().transform((value) => new Date(value));
const geoPoint = z.object({
  type: z.literal("Point"),
  coordinates: z.tuple([
    z.number().min(-180).max(180),
    z.number().min(-90).max(90),
  ]),
}).strict();
const gpsSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(100_000),
}).strict();
const quantitySchema = z.object({
  item: text(120),
  unit: text(40),
  value: z.number().finite().min(0),
}).strict();
const reportPhotoSchema = z.object({
  clientPhotoId: text(120),
  viewpoint: text(80),
  capturedAt: isoDateTime,
  gps: gpsSchema,
}).strict();

export const assignmentCreateSchema = z.object({
  workAppId: text(100),
  engineerId: objectId,
  from: isoDateTime,
}).strict();

export const assignmentListSchema = z.object({
  engineerId: objectId.optional(),
  workAppId: text(100).optional(),
}).strict();

export const assignmentParamsSchema = z.object({ id: objectId }).strict();
export const assignmentEndSchema = z.object({ to: isoDateTime }).strict();
export const workParamsSchema = z.object({ appId: text(100) }).strict();
export const reportParamsSchema = z.object({ id: objectId }).strict();
export const photoParamsSchema = z.object({ id: objectId }).strict();

export const viewpointCreateSchema = z.object({
  key: z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/),
  label: text(120),
  location: geoPoint.nullable().optional(),
}).strict();

export const reportInputSchema = z.object({
  clientReportId: text(120),
  workAppId: text(100),
  capturedAt: isoDateTime,
  stage: text(160).nullable().optional(),
  quantities: z.array(quantitySchema).max(100).default([]),
  progress: z.number().finite().min(0).max(100),
  expenditure: z.number().int().min(0).nullable().optional(),
  workDone: text(2000).nullable().optional(),
  bottleneck: text(2000).nullable().optional(),
  nextAction: text(2000).nullable().optional(),
  noChangeReason: text(2000).nullable().optional(),
  photos: z.array(reportPhotoSchema).min(1).max(8),
}).strict().superRefine((input, context) => {
  const photoIds = new Set();
  for (const [index, photo] of input.photos.entries()) {
    if (photoIds.has(photo.clientPhotoId)) {
      context.addIssue({
        code: "custom",
        path: ["photos", index, "clientPhotoId"],
        message: "Photo IDs must be unique within a report",
      });
    }
    photoIds.add(photo.clientPhotoId);
  }
});

export const fieldReportBodySchema = z.object({
  report: z.string().transform((value, context) => {
    try {
      return JSON.parse(value);
    } catch {
      context.addIssue({ code: "custom", message: "report must contain valid JSON" });
      return z.NEVER;
    }
  }).pipe(reportInputSchema),
}).strict();

export const reportListSchema = z.object({
  status: z.enum(["SUBMITTED", "ACCEPTED", "RETURNED"]).optional(),
  workAppId: text(100).optional(),
  mandal: text(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
}).strict();

export const reportStatusQuerySchema = z.object({
  clientReportIds: z.string().trim().min(1).max(12_000).transform((value, context) => {
    const ids = value.split(",").map((id) => id.trim());
    if (ids.length > 100 || ids.some((id) => !id || id.length > 120)) {
      context.addIssue({ code: "custom", message: "Provide up to 100 valid report IDs" });
      return z.NEVER;
    }
    return [...new Set(ids)];
  }),
}).strict();

export const reviewSchema = z.object({
  decision: z.enum(["ACCEPT", "RETURN"]),
  reason: text(2000).optional(),
  deadline: isoDateTime.optional(),
}).strict().superRefine((input, context) => {
  if (input.decision === "RETURN") {
    if (!input.reason) {
      context.addIssue({ code: "custom", path: ["reason"], message: "A reason is required to return a report" });
    }
    if (!input.deadline) {
      context.addIssue({ code: "custom", path: ["deadline"], message: "A deadline is required to return a report" });
    }
  }
});

export const emptyFieldSchema = z.object({}).strict();
