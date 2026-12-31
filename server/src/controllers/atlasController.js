import {
  createProposal,
  decideProposal,
  getHabitation,
  getMapFeatures as loadMapFeatures,
  getWorkSummary,
  listHabitations,
  listLookups,
  listProposals,
  listWorks,
  searchAtlas,
  updateHabitation,
} from "../services/atlasService.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const getLookups = asyncHandler(async (request, response) => {
  return response.json({ data: await listLookups(request.scopeUser) });
});

export const search = asyncHandler(async (request, response) => {
  return response.json({
    data: await searchAtlas(request.validated.query, request.scopeUser),
  });
});

export const getHabitations = asyncHandler(async (request, response) => {
  const result = await listHabitations(request.validated.query, request.scopeUser);
  return response.json({ data: result.data, meta: result.meta });
});

export const getHabitationById = asyncHandler(async (request, response) => {
  const data = await getHabitation(request.validated.params.appId, request.scopeUser);
  return response.json({ data });
});

export const patchHabitation = asyncHandler(async (request, response) => {
  const data = await updateHabitation(
    request.validated.params.appId,
    request.validated.body,
    request.scopeUser,
  );
  return response.json({ data });
});

export const postProposal = asyncHandler(async (request, response) => {
  const data = await createProposal(request.validated.body, request.scopeUser);
  return response.status(201).json({ data });
});

export const getProposals = asyncHandler(async (request, response) => {
  const rows = await listProposals(request.validated.query, request.scopeUser);
  const data = rows.map((proposal) => ({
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
  }));
  return response.json({
    data,
    meta: { page: 1, limit: data.length, total: data.length },
  });
});

export const postProposalDecision = asyncHandler(async (request, response) => {
  const data = await decideProposal(
    request.validated.params.id,
    request.validated.body,
    request.scopeUser,
  );
  return response.json({ data });
});

export const getWorks = asyncHandler(async (request, response) => {
  const result = await listWorks(request.validated.query, request.scopeUser);
  return response.json({ data: result.data, meta: result.meta });
});

export const getMapFeatures = asyncHandler(async (request, response) => {
  const data = await loadMapFeatures(request.validated.query, request.scopeUser);
  const { meta, ...featureCollection } = data;
  return response.json({ data: featureCollection, meta });
});

export const getSummary = asyncHandler(async (request, response) => {
  const data = await getWorkSummary(request.validated.query, request.scopeUser);
  return response.json({ data });
});
