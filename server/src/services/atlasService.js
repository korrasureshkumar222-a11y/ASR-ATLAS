import {
  bboxPolygon,
  distance,
  lineString,
  nearestPointOnLine,
  point,
  simplify,
} from "@turf/turf";
import mongoose from "mongoose";
import { Agreement } from "../models/Agreement.js";
import { Asset } from "../models/Asset.js";
import { Contractor } from "../models/Contractor.js";
import { Correction } from "../models/Correction.js";
import { GramPanchayat } from "../models/GramPanchayat.js";
import { Habitation } from "../models/Habitation.js";
import { HabitationProposal } from "../models/HabitationProposal.js";
import { Mandal } from "../models/Mandal.js";
import { OfficerAssignment } from "../models/OfficerAssignment.js";
import { User } from "../models/User.js";
import { Work } from "../models/Work.js";
import { AppError } from "../utils/AppError.js";
import { scopeFilter } from "../utils/scopeFilter.js";
import { buildWorkFilter } from "./workFilterService.js";

const SIMPLIFY_TOLERANCE = 0.00005;
const WORK_STATUSES = ["IN_PROGRESS", "HALTED", "NOT_GROUNDED", "COMPLETED_HANDOVER_PENDING", "HANDED_OVER"];
const HABITATION_FIELDS = [
  "appId", "mandal", "gp", "name", "location", "access", "kmToRoad",
  "doliStatus", "households", "noLinkedWork", "noRoadWork",
];
const WORK_FIELDS = [
  "appId", "assetType", "name", "type", "sourceId", "mandal", "gp", "habitation",
  "department", "status", "grant", "estimateCost", "needsCheck", "progress", "lastReportAt",
];
const ASSET_FIELDS = [
  "appId", "assetType", "name", "type", "sourceId", "mandal", "gp", "habitation",
  "department", "location", "lengthKm", "duplicateLine",
];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeName(value) {
  return String(value ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function project(document, fields) {
  return Object.fromEntries(fields.map((field) => [field, document[field] ?? null]));
}

function pointGeometry(value) {
  return value?.type === "Point" && Array.isArray(value.coordinates) ? point(value.coordinates) : null;
}

function simplifyGeometry(geometry) {
  if (!geometry || geometry.type === "Point" || geometry.type === "MultiPoint") {
    return geometry ?? null;
  }
  return simplify(geometry, { tolerance: SIMPLIFY_TOLERANCE, highQuality: true, mutate: false });
}

function geoFeature(document, layer) {
  return {
    type: "Feature",
    id: document.appId,
    geometry: simplifyGeometry(document.location),
    properties: {
      ...project(document, layer === "work" ? WORK_FIELDS : HABITATION_FIELDS),
      layer,
    },
  };
}

function bboxFilter(bbox) {
  if (!bbox) {
    return {};
  }
  return {
    location: {
      $geoIntersects: {
        $geometry: bboxPolygon(bbox).geometry,
      },
    },
  };
}

function withScopeAndBbox(scope, bbox) {
  const conditions = [scope];
  if (bbox) {
    conditions.push(bboxFilter(bbox));
  }
  return conditions.length === 1 ? conditions[0] : { $and: conditions };
}

function workSummary(document) {
  return project(document, WORK_FIELDS);
}

function habitationSummary(document) {
  return project(document, HABITATION_FIELDS);
}

function assetSummary(document) {
  return project(document, ASSET_FIELDS);
}

function applyMandalScope(scopeUser, query, resource) {
  const scope = scopeFilter(scopeUser, resource);
  const conditions = [scope];
  if (query.mandal) {
    conditions.push({ mandal: query.mandal });
  }
  return conditions.length === 1 ? conditions[0] : { $and: conditions };
}

export async function listLookups(user) {
  const workFilter = await buildWorkFilter({}, user);
  const [works, mandals, gps, contractors, assignments] = await Promise.all([
    Work.find(workFilter).select("department type grant sanction").lean(),
    Mandal.find(scopeFilter(user, "mandal")).select("name").lean(),
    GramPanchayat.find(scopeFilter(user, "gramPanchayat")).select("name").lean(),
    Contractor.find({}).select("name").sort({ name: 1 }).lean(),
    OfficerAssignment.find({
      workAppId: { $in: (await Work.find(workFilter).distinct("appId")) },
    }).select("userId name designation").lean(),
  ]);
  const contractorIds = [...new Set(
    (await Work.find(workFilter).distinct("contractor")).filter(Boolean).map(String),
  )];
  const agreementIds = [...new Set(
    (await Work.find(workFilter).distinct("agreement")).filter(Boolean),
  )];
  const agreementContractors = agreementIds.length
    ? await Agreement.find({ _id: { $in: agreementIds } }).distinct("contractorId")
    : [];
  const visibleContractorIds = new Set([...contractorIds, ...agreementContractors.filter(Boolean).map(String)]);
  const visibleContractors = contractors.filter((item) => visibleContractorIds.has(item._id.toString()));
  const officerIds = [...new Set(assignments.map((item) => item.userId?.toString()).filter(Boolean))];
  const officerUsers = officerIds.length
    ? await User.find({ _id: { $in: officerIds }, active: true }).select("name").lean()
    : [];
  const years = new Set();
  for (const work of works) {
    const sanctionDate = work.sanction?.date ? new Date(work.sanction.date) : null;
    if (sanctionDate && !Number.isNaN(sanctionDate.valueOf())) {
      years.add(sanctionDate.getUTCFullYear());
    }
  }
  if (agreementIds.length) {
    const agreementDates = await Agreement.find({ _id: { $in: agreementIds } }).select("date").lean();
    for (const agreement of agreementDates) {
      years.add(new Date(agreement.date).getUTCFullYear());
    }
  }
  return {
    mandals: [...new Set(mandals.map((item) => item.name).filter(Boolean))].sort(),
    gps: [...new Set(gps.map((item) => item.name).filter(Boolean))].sort(),
    departments: [...new Set(works.map((item) => item.department).filter(Boolean))].sort(),
    grants: [...new Set(works.map((item) => item.grant).filter(Boolean))].sort(),
    years: [...years].sort((a, b) => b - a),
    workTypes: [...new Set(works.map((item) => item.type).filter(Boolean))].sort(),
    contractors: visibleContractors.map((item) => ({ id: item._id.toString(), name: item.name })),
    officers: officerUsers.map((item) => ({ id: item._id.toString(), name: item.name })),
  };
}

export async function searchAtlas({ q }, user) {
  const text = { $regex: escapeRegex(q), $options: "i" };
  const [habitations, workFilter] = await Promise.all([
    Habitation.find({
      ...scopeFilter(user, "habitation"),
      $or: [{ name: text }, { gp: text }, { appId: text }],
    }).sort({ name: 1 }).limit(10).lean(),
    buildWorkFilter({ q }, user),
  ]);
  const works = await Work.find(workFilter).sort({ name: 1 }).limit(10).lean();
  return {
    habitations: habitations.map(habitationSummary),
    works: works.map(workSummary),
  };
}

export async function listHabitations(query, user) {
  const conditions = [scopeFilter(user, "habitation")];
  if (query.mandal) conditions.push({ mandal: query.mandal });
  if (query.gp) conditions.push({ gp: query.gp });
  if (query.access) conditions.push({ access: query.access });
  if (query.q) {
    const text = { $regex: escapeRegex(query.q), $options: "i" };
    conditions.push({ $or: [{ name: text }, { appId: text }, { gp: text }] });
  }
  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };
  const [rows, total] = await Promise.all([
    Habitation.find(filter).sort({ mandal: 1, gp: 1, name: 1 })
      .skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    Habitation.countDocuments(filter),
  ]);
  return { data: rows.map(habitationSummary), meta: { page: query.page, limit: query.limit, total } };
}

async function nearestPointFeature(query, user) {
  if (!query.location || query.location.type !== "Point") {
    return null;
  }
  const scope = scopeFilter(user, "asset");
  const [feature] = await Asset.aggregate([
    {
      $geoNear: {
        near: query.location,
        distanceField: "distanceMeters",
        spherical: true,
        key: "location",
        query: {
          ...scope,
          assetType: "structure",
          $or: [
            { type: query.facilityPattern },
            { name: query.facilityPattern },
          ],
        },
      },
    },
    { $limit: 1 },
    { $project: { appId: 1, name: 1, type: 1, location: 1 } },
  ]);
  return feature ?? null;
}

function nearestRoadPoint(location, road) {
  const target = pointGeometry(location);
  if (!target || !road.location) {
    return null;
  }
  const geometries = road.location.type === "LineString"
    ? [road.location.coordinates]
    : road.location.type === "MultiLineString" ? road.location.coordinates : [];
  const candidates = geometries.map((coordinates) => {
    if (!Array.isArray(coordinates) || coordinates.length < 2) {
      return null;
    }
    const nearest = nearestPointOnLine(lineString(coordinates), target);
    return {
      coordinates: nearest.geometry.coordinates,
      distanceMeters: distance(target, nearest, { units: "meters" }),
    };
  }).filter(Boolean);
  candidates.sort((left, right) => left.distanceMeters - right.distanceMeters);
  return candidates[0] ?? null;
}

async function findNearestRoad(habitation, user) {
  if (!habitation.location || habitation.location.type !== "Point") {
    return null;
  }
  const scope = scopeFilter(user, "asset");
  const candidates = await Asset.aggregate([
    {
      $geoNear: {
        near: habitation.location,
        distanceField: "distanceMeters",
        spherical: true,
        key: "location",
        query: {
          ...scope,
          mandal: habitation.mandal,
          assetType: "road",
        },
      },
    },
    { $limit: 100 },
    { $project: { appId: 1, name: 1, location: 1 } },
  ]);
  let nearest = null;
  for (const road of candidates) {
    const result = nearestRoadPoint(habitation.location, road);
    if (result && (!nearest || result.distanceMeters < nearest.distanceMeters)) {
      nearest = {
        appId: road.appId,
        name: road.name,
        distanceMeters: result.distanceMeters,
        location: { type: "Point", coordinates: result.coordinates },
      };
    }
  }
  return nearest;
}

export async function getHabitation(appId, user) {
  const habitation = await Habitation.findOne({
    appId,
    ...scopeFilter(user, "habitation"),
  }).lean();
  if (!habitation) {
    throw new AppError(404, "NOT_FOUND", "Habitation not found");
  }
  const workFilter = await buildWorkFilter({}, user);
  const relatedWorkFilter = {
    $and: [
      workFilter,
      { $or: [{ habitationAppId: appId }, { linkedHabitations: appId }] },
    ],
  };
  const assetScope = scopeFilter(user, "asset");
  const [works, roads, buildings, nearestRoad, nearestPhc, nearestSchool] = await Promise.all([
    Work.find(relatedWorkFilter).sort({ assetType: 1, name: 1 }).lean(),
    Asset.find({ ...assetScope, habitationAppId: appId, assetType: "road" }).sort({ name: 1 }).lean(),
    Asset.find({ ...assetScope, habitationAppId: appId, assetType: "structure" }).sort({ name: 1 }).lean(),
    findNearestRoad(habitation, user),
    nearestPointFeature({
      location: habitation.location,
      facilityPattern: { $regex: "PHC|primary health", $options: "i" },
    }, user),
    nearestPointFeature({
      location: habitation.location,
      facilityPattern: { $regex: "school", $options: "i" },
    }, user),
  ]);
  const facilitySummary = (item) => item ? {
    appId: item.appId,
    name: item.name,
    type: item.type,
    location: item.location,
  } : null;
  return {
    ...habitationSummary(habitation),
    works: works.map(workSummary),
    roads: roads.map(assetSummary),
    buildings: buildings.map(assetSummary),
    nearestPhc: facilitySummary(nearestPhc),
    nearestSchool: facilitySummary(nearestSchool),
    nearestRoad,
  };
}

export async function updateHabitation(appId, input, user) {
  const habitation = await Habitation.findOne({ appId, ...scopeFilter(user, "habitation") });
  if (!habitation) {
    throw new AppError(404, "NOT_FOUND", "Habitation not found");
  }
  const changedFields = ["access", "doliStatus", "households"].filter(
    (field) => Object.hasOwn(input, field) && input[field] !== habitation[field],
  );
  if (!changedFields.length) {
    throw new AppError(400, "VALIDATION_ERROR", "At least one habitation field must change");
  }
  const corrections = changedFields.map((field) => ({
    appId,
    field,
    oldValue: habitation[field],
    newValue: input[field],
    by: user._id,
    reason: input.reason,
    mandal: habitation.mandal,
    department: null,
  }));
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const field of changedFields) habitation[field] = input[field];
      await habitation.save({ session });
      await Correction.insertMany(corrections, { session });
    });
  } finally {
    await session.endSession();
  }
  return habitationSummary(habitation.toObject());
}

export async function listWorks(query, user) {
  const filter = await buildWorkFilter(query, user);
  const offset = (query.page - 1) * query.limit;
  const [rows, total, unmapped] = await Promise.all([
    Work.find(filter).sort({ mandal: 1, appId: 1 }).skip(offset).limit(query.limit).lean(),
    Work.countDocuments(filter),
    Work.countDocuments({ $and: [filter, { $or: [{ location: null }, { location: { $exists: false } }] }] }),
  ]);
  return {
    data: rows.map(workSummary),
    meta: { page: query.page, limit: query.limit, total, unmapped },
  };
}

export async function getWorkSummary(query, user) {
  const filter = await buildWorkFilter(query, user);
  const [total, unmapped, statusRows, mandalRows] = await Promise.all([
    Work.countDocuments(filter),
    Work.countDocuments({ $and: [filter, { $or: [{ location: null }, { location: { $exists: false } }] }] }),
    Work.aggregate([
      { $match: filter },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Work.aggregate([
      { $match: filter },
      {
        $group: {
          _id: "$mandal",
          total: { $sum: 1 },
          unmapped: {
            $sum: {
              $cond: [
                { $or: [{ $eq: ["$location", null] }, { $eq: [{ $type: "$location" }, "missing"] }] },
                1,
                0,
              ],
            },
          },
          statuses: { $push: "$status" },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);
  const byStatus = Object.fromEntries(WORK_STATUSES.map((status) => [status, 0]));
  for (const row of statusRows) byStatus[row._id] = row.count;
  const byMandal = mandalRows.map((row) => {
    const counts = Object.fromEntries(WORK_STATUSES.map((status) => [status, 0]));
    for (const status of row.statuses) counts[status] = (counts[status] ?? 0) + 1;
    return { mandal: row._id, total: row.total, unmapped: row.unmapped, byStatus: counts };
  });
  return { total, unmapped, byStatus, byMandal };
}

export async function getMapFeatures(query, user) {
  const filter = await buildWorkFilter(query, user);
  const layers = query.layers ?? ["works"];
  const assetTypes = [];
  if (layers.includes("roads")) assetTypes.push("road");
  if (layers.includes("structures")) assetTypes.push("structure");
  const includeWorks = layers.includes("works") || assetTypes.length > 0;
  const workFilter = includeWorks
    ? {
        $and: [
          filter,
          ...(!layers.includes("works") ? [{ assetType: { $in: assetTypes } }] : []),
        ],
      }
    : { _id: { $in: [] } };
  const mappedFilter = {
    $and: [workFilter, { location: { $exists: true, $ne: null } }],
  };
  const [total, unmapped, workRows] = await Promise.all([
    Work.countDocuments(mappedFilter),
    Work.countDocuments({
      $and: [workFilter, { $or: [{ location: null }, { location: { $exists: false } }] }],
    }),
    Work.find(withScopeAndBbox(workFilter, query.bbox))
      .select(WORK_FIELDS.concat(["location"]).join(" "))
      .sort({ mandal: 1, appId: 1 })
      .lean(),
  ]);
  const features = workRows
    .filter((work) => work.location)
    .map((work) => geoFeature(work, "work"));
  if (layers.includes("habitations")) {
    const habitats = await Habitation.find(
      withScopeAndBbox(scopeFilter(user, "habitation"), query.bbox),
    ).select(HABITATION_FIELDS.join(" ")).sort({ mandal: 1, appId: 1 }).lean();
    features.push(...habitats.filter((item) => item.location).map((item) => geoFeature(item, "habitation")));
  }
  if (layers.includes("roads") || layers.includes("structures")) {
    const types = [];
    if (layers.includes("roads")) types.push("road");
    if (layers.includes("structures")) types.push("structure");
    const assets = await Asset.find(withScopeAndBbox({
      ...scopeFilter(user, "asset"),
      assetType: { $in: types },
    }, query.bbox)).select(ASSET_FIELDS.join(" ")).sort({ mandal: 1, appId: 1 }).lean();
    features.push(...assets.filter((item) => item.location).map((item) => ({
      type: "Feature",
      id: item.appId,
      geometry: simplifyGeometry(item.location),
      properties: { ...assetSummary(item), layer: item.assetType },
    })));
  }
  return {
    type: "FeatureCollection",
    features,
    meta: { total, unmapped, visibleWorkFeatures: workRows.filter((item) => item.location).length },
  };
}

export async function exportWorks(query, user) {
  const filter = await buildWorkFilter(query, user);
  return Work.find(filter).sort({ mandal: 1, appId: 1 }).lean();
}

export async function exportHabitations(query, user) {
  const conditions = [scopeFilter(user, "habitation")];
  if (query.mandal) conditions.push({ mandal: query.mandal });
  if (query.gp) conditions.push({ gp: query.gp });
  if (query.access) conditions.push({ access: query.access });
  if (query.q) {
    const text = { $regex: escapeRegex(query.q), $options: "i" };
    conditions.push({ $or: [{ name: text }, { gp: text }, { appId: text }] });
  }
  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };
  return Habitation.find(filter).sort({ mandal: 1, gp: 1, name: 1 }).lean();
}

export async function listProposals({ status }, user) {
  const filter = applyMandalScope(user, {}, "proposal");
  if (status) {
    filter.status = status;
  }
  return HabitationProposal.find(filter).sort({ createdAt: -1 }).lean();
}

function proposalSummary(proposal) {
  return {
    id: proposal._id.toString(),
    name: proposal.name,
    mandal: proposal.mandal,
    gp: proposal.gp,
    location: proposal.location,
    note: proposal.note,
    status: proposal.status,
    proposedBy: proposal.proposedBy.toString(),
    decisionReason: proposal.decisionReason ?? null,
    decidedAt: proposal.decidedAt ?? null,
    habitationAppId: proposal.habitationAppId ?? null,
    createdAt: proposal.createdAt,
  };
}

async function findProposalDuplicates(input, user) {
  const habitationScope = scopeFilter(user, "habitation");
  const normalized = normalizeName(input.name);
  const matchingNames = await Habitation.find({
    ...habitationScope,
    mandal: input.mandal,
    gp: input.gp,
  }).select("appId name mandal gp location").lean();
  const exact = matchingNames.filter((item) => normalizeName(item.name) === normalized);
  const nearby = await Habitation.find({
    ...habitationScope,
    location: {
      $near: {
        $geometry: input.location,
        $maxDistance: 500,
      },
    },
  }).select("appId name mandal gp location").limit(20).lean();
  const combined = new Map([...exact, ...nearby].map((item) => [item.appId, item]));
  return [...combined.values()].map(habitationSummary);
}

export async function createProposal(input, user) {
  const allowedMandals = user.role === "ENGINEER"
    ? user.assignedMandals ?? []
    : user.mandals ?? [];
  if (!allowedMandals.includes(input.mandal) && user.role !== "ADMIN" && user.role !== "DISTRICT_OFFICER") {
    throw new AppError(404, "NOT_FOUND", "Proposal scope not found");
  }
  const possibleDuplicates = await findProposalDuplicates(input, user);
  const proposal = await HabitationProposal.create({
    ...input,
    proposedBy: user._id,
    status: "PENDING",
  });
  return { ...proposalSummary(proposal), possibleDuplicates };
}

export async function decideProposal(id, input, user) {
  const proposal = await HabitationProposal.findOne({
    _id: id,
    ...scopeFilter(user, "proposal"),
  });
  if (!proposal) throw new AppError(404, "NOT_FOUND", "Habitation proposal not found");
  if (proposal.status !== "PENDING") {
    throw new AppError(409, "CONFLICT", "Habitation proposal has already been decided");
  }

  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      let habitationAppId = null;
      if (input.approve) {
        const duplicates = await findProposalDuplicates(proposal.toObject(), user);
        if (duplicates.length) {
          throw new AppError(409, "CONFLICT", "A possible duplicate habitation already exists");
        }
        habitationAppId = `proposal-${proposal._id.toString()}`;
        await Habitation.create([{
          appId: habitationAppId,
          mandal: proposal.mandal,
          gp: proposal.gp,
          name: proposal.name,
          location: proposal.location,
          access: "unknown",
          noLinkedWork: true,
          noRoadWork: true,
        }], { session });
      }
      proposal.status = input.approve ? "APPROVED" : "REJECTED";
      proposal.decisionReason = input.reason;
      proposal.decidedBy = user._id;
      proposal.decidedAt = new Date();
      proposal.habitationAppId = habitationAppId;
      await proposal.save({ session });
      result = proposalSummary(proposal);
    });
  } finally {
    await session.endSession();
  }
  return result;
}

export async function buildCsvExport(rows, fields) {
  const escapeCell = (value) => {
    if (value === null || value === undefined) return "";
    let text = value instanceof Date ? value.toISOString() : String(value);
    if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const lines = [
    fields.map((field) => escapeCell(field.label)).join(","),
    ...rows.map((row) => fields.map((field) => escapeCell(field.value(row))).join(",")),
  ];
  return `${lines.join("\r\n")}\r\n`;
}

export function workCsvFields() {
  return [
    { label: "appId", value: (row) => row.appId },
    { label: "assetType", value: (row) => row.assetType },
    { label: "name", value: (row) => row.name },
    { label: "type", value: (row) => row.type },
    { label: "sourceId", value: (row) => row.sourceId },
    { label: "mandal", value: (row) => row.mandal },
    { label: "gp", value: (row) => row.gp },
    { label: "habitation", value: (row) => row.habitation },
    { label: "department", value: (row) => row.department },
    { label: "status", value: (row) => row.status },
    { label: "grant", value: (row) => row.grant },
    { label: "estimateCost", value: (row) => row.estimateCost },
    { label: "needsCheck", value: (row) => row.needsCheck },
    { label: "progress", value: (row) => row.progress },
    { label: "lastReportAt", value: (row) => row.lastReportAt },
    { label: "unmapped", value: (row) => !row.location },
  ];
}

export function habitationCsvFields() {
  return HABITATION_FIELDS.map((field) => ({ label: field, value: (row) => row[field] }));
}

export { applyMandalScope, bboxFilter };
