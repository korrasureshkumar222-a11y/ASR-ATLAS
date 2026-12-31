import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { env } from "../config/env.js";
import { Asset } from "../models/Asset.js";
import { GramPanchayat } from "../models/GramPanchayat.js";
import { Grant } from "../models/Grant.js";
import { Habitation } from "../models/Habitation.js";
import { ImportBatch } from "../models/ImportBatch.js";
import { Issue } from "../models/Issue.js";
import { Mandal } from "../models/Mandal.js";
import { Work } from "../models/Work.js";
import { WorkHabitation } from "../models/WorkHabitation.js";
import { AppError } from "../utils/AppError.js";
import { MANDALS } from "../utils/mandals.js";
import { scopeFilter } from "../utils/scopeFilter.js";

const positionSchema = z.tuple([z.number().finite(), z.number().finite()]).rest(z.number().finite());
const lineSchema = z.array(positionSchema).min(2);
const geometrySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("Point"), coordinates: positionSchema }).passthrough(),
  z.object({ type: z.literal("MultiPoint"), coordinates: z.array(positionSchema) }).passthrough(),
  z.object({ type: z.literal("LineString"), coordinates: lineSchema }).passthrough(),
  z.object({ type: z.literal("MultiLineString"), coordinates: z.array(lineSchema) }).passthrough(),
  z.object({ type: z.literal("Polygon"), coordinates: z.array(lineSchema) }).passthrough(),
  z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(z.array(lineSchema)) }).passthrough(),
]);
const featureCollectionSchema = z.object({
  type: z.literal("FeatureCollection"),
  features: z.array(z.object({
    type: z.literal("Feature"),
    geometry: geometrySchema.nullable(),
    properties: z.record(z.string(), z.unknown()),
  }).passthrough()),
}).passthrough();

const MANDAL_BY_KEY = new Map(MANDALS.map((name) => [normalizeName(name), name]));

function normalizeName(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function normalizePropertyName(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function readProperty(properties, ...names) {
  const entries = new Map(
    Object.entries(properties).map(([key, value]) => [normalizePropertyName(key), value]),
  );
  for (const name of names) {
    const value = entries.get(normalizePropertyName(name));
    if (value !== undefined) {
      return value;
    }
  }
  return null;
}

function asText(value) {
  if (typeof value !== "string" && typeof value !== "number") {
    return null;
  }
  const result = String(value).trim();
  return result.length ? result : null;
}

function asNumber(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== "string") {
    return null;
  }
  const normalized = value.trim().replace(/,/g, "");
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) {
    return null;
  }
  const result = Number(normalized);
  return Number.isFinite(result) ? result : null;
}

function asBoolean(value) {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "yes", "1"].includes(normalized)) {
      return true;
    }
    if (["false", "no", "0"].includes(normalized)) {
      return false;
    }
  }
  return null;
}

function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => (
      `${JSON.stringify(key)}:${stableStringify(value[key])}`
    )).join(",")}}`;
  }
  return JSON.stringify(value);
}

function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function featureHash(feature) {
  return digest(stableStringify(feature));
}

function canonicalLine(coordinates) {
  const forward = stableStringify(coordinates);
  const reverse = stableStringify([...coordinates].reverse());
  return forward < reverse ? forward : reverse;
}

function geometryHash(geometry) {
  if (!geometry) {
    return null;
  }
  if (geometry.type === "LineString") {
    return digest(canonicalLine(geometry.coordinates));
  }
  if (geometry.type === "MultiLineString") {
    const lines = geometry.coordinates.map(canonicalLine).sort();
    return digest(stableStringify(lines));
  }
  return digest(stableStringify(geometry));
}

function representativePoint(geometry) {
  if (!geometry) {
    return null;
  }
  if (geometry.type === "Point") {
    return geometry;
  }

  const positions = [];
  function collect(value) {
    if (Array.isArray(value) && value.length >= 2 && value.every(Number.isFinite)) {
      positions.push(value);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(collect);
    }
  }
  collect(geometry.coordinates);
  if (!positions.length) {
    return null;
  }

  const coordinates = positions.reduce(
    ([lng, lat], position) => [lng + position[0], lat + position[1]],
    [0, 0],
  ).map((sum) => sum / positions.length);
  return { type: "Point", coordinates };
}

function makeSourceIssue(type, appId, detail, discriminator, extra = {}) {
  return {
    type,
    appId: appId ?? null,
    detail,
    suggestion: null,
    status: "OPEN",
    mandal: extra.mandal ?? null,
    department: extra.department ?? null,
    sourceKey: digest(`${type}\u001f${appId ?? "missing"}\u001f${discriminator}`),
    ...extra,
  };
}

function featureAppId(feature) {
  return asText(readProperty(feature.properties, "app_id", "appId"));
}

function ensureUniqueAppIds(features, filename) {
  const seen = new Set();
  for (const feature of features) {
    const appId = featureAppId(feature);
    if (!appId) {
      continue;
    }
    if (seen.has(appId)) {
      throw new AppError(400, "VALIDATION_ERROR", `Duplicate app_id values in ${filename}`);
    }
    seen.add(appId);
  }
}

async function readFeatureCollection(filename) {
  const filePath = path.resolve(process.cwd(), env.DATA_DIR, filename);
  let contents;
  try {
    contents = await readFile(filePath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new AppError(500, "SERVER_ERROR", `Required import file is missing: ${filename}`);
    }
    throw error;
  }

  let parsed;
  try {
    parsed = JSON.parse(contents);
  } catch {
    throw new AppError(400, "VALIDATION_ERROR", `${filename} is not valid JSON`);
  }

  const result = featureCollectionSchema.safeParse(parsed);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      field: [filename, ...issue.path].join("."),
      issue: issue.message,
    }));
    throw new AppError(400, "VALIDATION_ERROR", `${filename} is not a valid GeoJSON FeatureCollection`, details);
  }

  ensureUniqueAppIds(result.data.features, filename);
  return result.data.features;
}

function normalizeMandal(value) {
  const text = asText(value);
  return text ? MANDAL_BY_KEY.get(normalizeName(text)) ?? text : null;
}

function habitationKey(mandal, gp, name) {
  if (!mandal || !gp || !name) {
    return null;
  }
  return [mandal, gp, name].map(normalizeName).join("\u001f");
}

function mapAccess(value) {
  const key = normalizeName(value);
  if (key === "connected") {
    return "connected";
  }
  if (key === "suspectedunconnected") {
    return "suspected_unconnected";
  }
  if (key === "confirmedunconnected") {
    return "confirmed_unconnected";
  }
  return "unknown";
}

function mapWorkStatus(value) {
  const status = (asText(value) ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  if (status === "under construction" || /^sanctioned\s*&\s*in progress\s*-\s*/.test(status)) {
    return "IN_PROGRESS";
  }
  if (
    /^sanctioned\s*&\s*halted\s*-\s*/.test(status)
    || status === "under construction - halted"
    || status === "sanctioned - work stopped / not commenced"
  ) {
    return "HALTED";
  }
  if (status === "sanctioned & not grounded") {
    return "NOT_GROUNDED";
  }
  return null;
}

function parseGrant(notes) {
  if (!notes) {
    return null;
  }
  const match = notes.match(/(?:^|[\s;|])grant\s*[:=]\s*([^;|\n]+)/i);
  return match?.[1]?.trim() || null;
}

function parseLabeledMoney(notes, labelPattern) {
  if (!notes) {
    return null;
  }
  const match = notes.match(new RegExp(
    `(?:^|[\\s;|])(?:${labelPattern})\\s*[:=]\\s*(?:₹|rs\\.?\\s*)?([\\d,]+)(?![\\d.])`,
    "i",
  ));
  return match ? asNumber(match[1]) : null;
}

function parseFieldNotes(notes) {
  return {
    grant: parseGrant(notes),
    estimateCost: parseLabeledMoney(notes, "estimated?\\s*cost|estimate"),
    expenditure: parseLabeledMoney(notes, "expenditure"),
  };
}

function parseHabitationFeature(feature) {
  const properties = feature.properties;
  const appId = featureAppId(feature);
  const mandal = normalizeMandal(readProperty(properties, "Mandal"));
  const gp = asText(readProperty(properties, "Gram Panchayat", "GP"));
  const name = asText(readProperty(properties, "Habitation"));
  const hash = featureHash(feature);

  return {
    appId,
    mandal,
    gp,
    name,
    row: appId && mandal && name
      ? {
          appId,
          mandal,
          gp,
          name,
          location: feature.geometry?.type === "Point" ? feature.geometry : null,
          access: mapAccess(readProperty(properties, "access")),
          kmToRoad: asNumber(readProperty(properties, "km_to_BT_CC_WBM")),
          within500m: asBoolean(readProperty(properties, "within_500m")),
          doliStatus: null,
          households: null,
          noLinkedWork: true,
          noRoadWork: true,
          sourceProperties: properties,
          importHash: hash,
        }
      : null,
    hash,
    geometry: feature.geometry,
  };
}

function parseAssetFeature(feature, assetType) {
  const properties = feature.properties;
  const appId = featureAppId(feature);
  const sourceId = asText(readProperty(
    properties,
    assetType === "road" ? "Road ID" : "Asset code",
  ));
  const name = asText(readProperty(
    properties,
    assetType === "road" ? "Road name" : "Building name",
  ));
  const mandal = normalizeMandal(readProperty(properties, "Mandal"));
  const gp = asText(readProperty(properties, "Gram Panchayat", "GP"));
  const habitation = asText(readProperty(properties, "Habitation"));
  const department = asText(readProperty(properties, "Department"));
  const sourceStatus = asText(readProperty(properties, "Condition / status", "Condition/status"));
  const fieldNotes = asText(readProperty(properties, "Field notes"));
  const duplicateLineSource = asBoolean(readProperty(properties, "duplicate_line"));
  const lengthKm = assetType === "road"
    ? asNumber(readProperty(properties, "Drawn length (km)", "Drawn length"))
    : null;
  const hash = featureHash(feature);

  return {
    appId,
    assetType,
    sourceId,
    name,
    mandal,
    gp,
    habitation,
    department,
    sourceStatus,
    fieldNotes,
    duplicateLineSource,
    lengthKm,
    geometry: feature.geometry,
    hash,
    properties,
    workStatus: mapWorkStatus(sourceStatus),
  };
}

async function upsertChangedByHash(Model, rows) {
  const appIds = rows.map((row) => row.appId);
  if (!appIds.length) {
    return;
  }

  const existing = await Model.find({ appId: { $in: appIds } })
    .select("appId importHash")
    .lean();
  const hashes = new Map(existing.map((record) => [record.appId, record.importHash]));
  const operations = rows
    .filter((row) => hashes.get(row.appId) !== row.importHash)
    .map((row) => ({
      updateOne: {
        filter: { appId: row.appId },
        update: { $set: row },
        upsert: true,
      },
    }));

  if (operations.length) {
    await Model.bulkWrite(operations, { ordered: true });
  }
}

async function insertMissing(Model, rows, keyOf, projection) {
  if (!rows.length) {
    return;
  }
  const existing = await Model.find({}).select(projection).lean();
  const keys = new Set(existing.map(keyOf));
  const missing = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (!keys.has(key)) {
      missing.set(key, row);
    }
  }
  if (missing.size) {
    await Model.insertMany([...missing.values()], { ordered: true });
  }
}

async function insertNewIssues(issues) {
  const unique = new Map(issues.map((issue) => [issue.sourceKey, issue]));
  const candidates = [...unique.values()];
  if (!candidates.length) {
    return;
  }
  const sourceKeys = candidates.map((issue) => issue.sourceKey);
  const existing = await Issue.find({ sourceKey: { $in: sourceKeys } })
    .select("sourceKey")
    .lean();
  const known = new Set(existing.map((issue) => issue.sourceKey));
  const missing = candidates.filter((issue) => !known.has(issue.sourceKey));
  if (missing.length) {
    await Issue.insertMany(missing, { ordered: true });
  }
}

async function findNearestHabitation(geometry, appIds = null) {
  const point = representativePoint(geometry);
  if (!point) {
    return null;
  }
  const query = { location: { $near: { $geometry: point } } };
  if (appIds) {
    query.appId = { $in: appIds };
  }
  return Habitation.findOne(query).select("appId name mandal").lean();
}

function nearestLabel(habitation) {
  return habitation ? `${habitation.name} (${habitation.appId})` : null;
}

async function recomputeHabitationWorkFlags(habitations) {
  if (!habitations.length) {
    return;
  }
  const ids = habitations.map((habitation) => habitation.appId);
  const links = await WorkHabitation.find({ habitationAppId: { $in: ids } })
    .select("workAppId habitationAppId")
    .lean();
  const workIds = [...new Set(links.map((link) => link.workAppId))];
  const works = workIds.length
    ? await Work.find({ appId: { $in: workIds } }).select("appId assetType").lean()
    : [];
  const workTypes = new Map(works.map((work) => [work.appId, work.assetType]));
  const linksByHabitation = new Map();
  for (const link of links) {
    const linked = linksByHabitation.get(link.habitationAppId) ?? [];
    linked.push(link.workAppId);
    linksByHabitation.set(link.habitationAppId, linked);
  }

  const operations = [];
  for (const habitation of habitations) {
    const linked = linksByHabitation.get(habitation.appId) ?? [];
    const noLinkedWork = linked.length === 0;
    const noRoadWork = !linked.some((workAppId) => workTypes.get(workAppId) === "road");
    if (habitation.noLinkedWork !== noLinkedWork || habitation.noRoadWork !== noRoadWork) {
      operations.push({
        updateOne: {
          filter: { appId: habitation.appId },
          update: { $set: { noLinkedWork, noRoadWork } },
        },
      });
    }
  }
  if (operations.length) {
    await Habitation.bulkWrite(operations, { ordered: true });
  }
}

function safeImportError(error) {
  if (error instanceof AppError) {
    return error.message;
  }
  return "Import failed; inspect the source files and server configuration.";
}

export function serializeImportBatch(batch) {
  return {
    id: batch.id ?? batch._id.toString(),
    release: batch.release,
    cutoffDate: batch.cutoffDate,
    counts: batch.counts,
    errors: batch.errors,
    at: batch.at,
  };
}

export async function runImport({ release, cutoffDate }) {
  const batch = await ImportBatch.create({
    release,
    cutoffDate,
    counts: {},
    errors: [],
    status: "RUNNING",
  });

  try {
    const [habitationFeatures, roadFeatures, structureFeatures] = await Promise.all([
      readFeatureCollection("habitations.geojson"),
      readFeatureCollection("roads.geojson"),
      readFeatureCollection("structures.geojson"),
    ]);
    ensureUniqueAppIds([...roadFeatures, ...structureFeatures], "roads.geojson and structures.geojson");

    await insertMissing(
      Mandal,
      MANDALS.map((name) => ({ name })),
      (row) => row.name,
      "name",
    );

    const errors = [];
    const issues = [];
    const habitationRows = [];
    for (const [index, feature] of habitationFeatures.entries()) {
      const parsed = parseHabitationFeature(feature);
      if (!parsed.appId || !parsed.mandal || !parsed.name) {
        errors.push(`Habitation feature ${index + 1} is missing app_id, mandal, or name; it was not imported.`);
        issues.push(makeSourceIssue(
          "unmapped",
          parsed.appId,
          "Habitation is missing a required source identifier or name.",
          `habitation-${parsed.hash}`,
          { mandal: parsed.mandal },
        ));
        continue;
      }
      if (!parsed.geometry || parsed.geometry.type !== "Point") {
        issues.push(makeSourceIssue(
          "unmapped",
          parsed.appId,
          "Habitation has no valid point geometry.",
          "habitation-geometry",
          { mandal: parsed.mandal },
        ));
      }
      habitationRows.push(parsed.row);
    }

    const gpRows = habitationRows
      .filter((row) => row.gp)
      .map((row) => ({
        mandal: row.mandal,
        name: row.gp,
        nameKey: normalizeName(row.gp),
      }));
    await insertMissing(
      GramPanchayat,
      gpRows,
      (row) => `${normalizeName(row.mandal)}\u001f${row.nameKey}`,
      "mandal nameKey",
    );
    await upsertChangedByHash(Habitation, habitationRows);

    const savedHabitations = await Habitation.find({})
      .select("appId name mandal gp location noLinkedWork noRoadWork")
      .lean();
    const habitationMatches = new Map();
    for (const habitation of savedHabitations) {
      const key = habitationKey(habitation.mandal, habitation.gp, habitation.name);
      if (key) {
        const matches = habitationMatches.get(key) ?? [];
        matches.push(habitation);
        habitationMatches.set(key, matches);
      }
    }

    const roadRecords = roadFeatures.map((feature) => parseAssetFeature(feature, "road"));
    const structureRecords = structureFeatures.map((feature) => parseAssetFeature(feature, "structure"));
    const allAssets = [...roadRecords, ...structureRecords];
    const lineCounts = new Map();
    for (const record of roadRecords) {
      const key = geometryHash(record.geometry);
      if (key) {
        lineCounts.set(key, (lineCounts.get(key) ?? 0) + 1);
      }
    }
    const sourceIdCounts = new Map();
    for (const record of allAssets) {
      const key = record.sourceId ? `${record.assetType}\u001f${normalizeName(record.sourceId)}` : null;
      if (key) {
        sourceIdCounts.set(key, (sourceIdCounts.get(key) ?? 0) + 1);
      }
    }

    const assetRows = [];
    const workRows = [];
    const workHabitationRows = [];
    const grantRows = [];
    for (const record of allAssets) {
      if (!record.appId) {
        errors.push(`${record.assetType} feature is missing app_id; it was not imported.`);
        issues.push(makeSourceIssue(
          "unmapped",
          null,
          `${record.assetType} is missing its app_id.`,
          `${record.assetType}-${record.hash}`,
          { mandal: record.mandal, department: record.department },
        ));
        continue;
      }

      const lineKey = record.assetType === "road" ? geometryHash(record.geometry) : null;
      const duplicateLine = record.assetType === "road"
        && (record.duplicateLineSource === true || (lineKey && lineCounts.get(lineKey) > 1));
      const sourceIdKey = record.sourceId
        ? `${record.assetType}\u001f${normalizeName(record.sourceId)}`
        : null;
      const sourceIdRepeated = !sourceIdKey || sourceIdCounts.get(sourceIdKey) > 1;
      const displayName = record.assetType === "road" && !record.name
        ? "Road name not recorded"
        : record.name;
      const matchKey = habitationKey(record.mandal, record.gp, record.habitation);
      const exactMatches = matchKey ? habitationMatches.get(matchKey) ?? [] : [];
      const matchedHabitation = exactMatches.length === 1 ? exactMatches[0] : null;
      const nearest = matchedHabitation
        ? null
        : await findNearestHabitation(
            record.geometry,
            exactMatches.length ? exactMatches.map((habitation) => habitation.appId) : null,
          );
      const asset = {
        appId: record.appId,
        assetType: record.assetType,
        sourceId: record.sourceId,
        name: displayName,
        type: asText(readProperty(
          record.properties,
          record.assetType === "road" ? "Road type" : "Building type",
        )),
        mandal: record.mandal,
        gp: record.gp,
        habitation: record.habitation,
        habitationAppId: matchedHabitation?.appId ?? null,
        department: record.department,
        sourceStatus: record.sourceStatus,
        location: record.geometry,
        lengthKm: record.lengthKm,
        duplicateLine,
        fieldNotes: record.fieldNotes,
        sourceProperties: record.properties,
        importHash: record.hash,
      };
      assetRows.push(asset);

      if (!record.geometry) {
        issues.push(makeSourceIssue(
          "unmapped",
          record.appId,
          "Asset has no geometry and is unmapped.",
          "geometry",
          { mandal: record.mandal, department: record.department },
        ));
      }
      if (record.assetType === "road" && !record.name) {
        issues.push(makeSourceIssue(
          "no_name",
          record.appId,
          "Road name not recorded.",
          "road-name",
          { mandal: record.mandal, department: record.department },
        ));
      }
      if (sourceIdRepeated) {
        issues.push(makeSourceIssue(
          "repeated_id",
          record.appId,
          record.sourceId ? "Source identifier is repeated." : "Source identifier is empty.",
          `source-id-${sourceIdKey ?? "empty"}`,
          { mandal: record.mandal, department: record.department },
        ));
      }
      if (duplicateLine) {
        issues.push(makeSourceIssue(
          "duplicate_line",
          record.appId,
          "Road geometry is duplicated; do not count its length twice.",
          "duplicate-line",
          { mandal: record.mandal, department: record.department },
        ));
      }

      if (!record.workStatus) {
        continue;
      }

      if (!matchedHabitation) {
        const detail = exactMatches.length > 1
          ? "More than one habitation matches the normalized mandal, GP, and name."
          : "No habitation matches the normalized mandal, GP, and name.";
        issues.push(makeSourceIssue(
          "unmatched_village",
          record.appId,
          detail,
          "habitation-match",
          {
            mandal: record.mandal,
            department: record.department,
            suggestion: nearestLabel(nearest),
            suggestionHabitationAppId: nearest?.appId ?? null,
          },
        ));
      }

      const parsedNotes = parseFieldNotes(record.fieldNotes);
      if (parsedNotes.grant) {
        grantRows.push({
          name: parsedNotes.grant,
          nameKey: normalizeName(parsedNotes.grant),
        });
      }
      issues.push(makeSourceIssue(
        "needs_check",
        record.appId,
        "Imported grant, estimate, and expenditure require verification.",
        "field-notes-review",
        { mandal: record.mandal, department: record.department },
      ));

      const work = {
        appId: record.appId,
        assetType: record.assetType,
        name: displayName,
        type: asset.type,
        sourceId: record.sourceId,
        mandal: record.mandal,
        gp: record.gp,
        habitation: record.habitation,
        habitationAppId: matchedHabitation?.appId ?? null,
        linkedHabitations: matchedHabitation ? [matchedHabitation.appId] : [],
        department: record.department,
        status: record.workStatus,
        grant: parsedNotes.grant,
        estimateCost: parsedNotes.estimateCost,
        expenditure: parsedNotes.expenditure,
        needsCheck: true,
        sourceStatus: record.sourceStatus,
        fieldNotes: record.fieldNotes,
        location: record.geometry,
        lengthKm: record.lengthKm,
        duplicateLine,
        importHash: record.hash,
      };
      workRows.push(work);
      if (matchedHabitation) {
        workHabitationRows.push({
          workAppId: record.appId,
          habitationAppId: matchedHabitation.appId,
        });
      }
    }

    await insertMissing(
      Grant,
      grantRows,
      (row) => row.nameKey,
      "nameKey",
    );
    await upsertChangedByHash(Asset, assetRows);
    await upsertChangedByHash(Work, workRows);

    if (workHabitationRows.length) {
      const workIds = [...new Set(workHabitationRows.map((row) => row.workAppId))];
      const existingLinks = await WorkHabitation.find({ workAppId: { $in: workIds } })
        .select("workAppId habitationAppId")
        .lean();
      const existingKeys = new Set(existingLinks.map((row) => `${row.workAppId}\u001f${row.habitationAppId}`));
      const newLinks = workHabitationRows.filter(
        (row) => !existingKeys.has(`${row.workAppId}\u001f${row.habitationAppId}`),
      );
      if (newLinks.length) {
        await WorkHabitation.insertMany(newLinks, { ordered: true });
      }
    }

    await insertNewIssues(issues);
    const currentHabitations = await Habitation.find({})
      .select("appId noLinkedWork noRoadWork")
      .lean();
    await recomputeHabitationWorkFlags(currentHabitations);

    const counts = {
      habitations: habitationRows.length,
      gramPanchayats: new Set(gpRows.map((row) => `${normalizeName(row.mandal)}\u001f${row.nameKey}`)).size,
      roads: roadRecords.filter((row) => row.appId).length,
      structures: structureRecords.filter((row) => row.appId).length,
      assets: assetRows.length,
      works: workRows.length,
      issues: new Set(issues.map((issue) => issue.sourceKey)).size,
    };

    batch.counts = counts;
    batch.errors = errors;
    batch.status = "COMPLETED";
    await batch.save();
    return batch;
  } catch (error) {
    batch.status = "FAILED";
    batch.errors = [safeImportError(error)];
    await batch.save();
    throw error;
  }
}

export async function listImportBatches(user) {
  return ImportBatch.find({ ...scopeFilter(user) }).sort({ at: -1 }).lean();
}
