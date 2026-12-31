import { Asset } from "../models/Asset.js";
import { GramPanchayat } from "../models/GramPanchayat.js";
import { Habitation } from "../models/Habitation.js";
import { Work } from "../models/Work.js";
import { scopeFilter } from "../utils/scopeFilter.js";

const ACCEPTANCE = Object.freeze({
  Ananthagiri: { gps: 24, habitations: 423, suspected_unconnected: 91, roads: 251, structures: 576, IN_PROGRESS: 59, HALTED: 46, NOT_GROUNDED: 1 },
  "Araku Valley": { gps: 14, habitations: 279, suspected_unconnected: 16, roads: 175, structures: 344, IN_PROGRESS: 33, HALTED: 17, NOT_GROUNDED: 0 },
  Chintapalli: { gps: 17, habitations: 368, suspected_unconnected: 7, roads: 225, structures: 604, IN_PROGRESS: 82, HALTED: 28, NOT_GROUNDED: 0 },
  Dumbriguda: { gps: 18, habitations: 296, suspected_unconnected: 36, roads: 117, structures: 397, IN_PROGRESS: 32, HALTED: 60, NOT_GROUNDED: 6 },
  "G. Madugula": { gps: 17, habitations: 453, suspected_unconnected: 86, roads: 371, structures: 621, IN_PROGRESS: 42, HALTED: 75, NOT_GROUNDED: 0 },
  "G.K. Veedhi": { gps: 16, habitations: 392, suspected_unconnected: 73, roads: 216, structures: 466, IN_PROGRESS: 41, HALTED: 45, NOT_GROUNDED: 16 },
  Hukumpeta: { gps: 33, habitations: 354, suspected_unconnected: 23, roads: 139, structures: 575, IN_PROGRESS: 28, HALTED: 72, NOT_GROUNDED: 12 },
  Koyyuru: { gps: 33, habitations: 260, suspected_unconnected: 34, roads: 170, structures: 456, IN_PROGRESS: 46, HALTED: 35, NOT_GROUNDED: 8 },
  Munchingiputtu: { gps: 23, habitations: 378, suspected_unconnected: 27, roads: 236, structures: 540, IN_PROGRESS: 70, HALTED: 90, NOT_GROUNDED: 4 },
  Paderu: { gps: 26, habitations: 300, suspected_unconnected: 38, roads: 211, structures: 547, IN_PROGRESS: 46, HALTED: 17, NOT_GROUNDED: 6 },
  Pedabayalu: { gps: 23, habitations: 402, suspected_unconnected: 26, roads: 324, structures: 468, IN_PROGRESS: 127, HALTED: 63, NOT_GROUNDED: 7 },
});

async function groupByMandal(Model, match, group) {
  const rows = await Model.aggregate([
    { $match: match },
    { $group: group },
  ]);
  return new Map(rows.map((row) => [row._id, row.count]));
}

export async function getReconciliation(user) {
  const scope = scopeFilter(user);
  const [gpCounts, habitationCounts, suspectedCounts, assetCounts, workCounts] = await Promise.all([
    groupByMandal(GramPanchayat, { ...scope }, {
      _id: "$mandal",
      count: { $sum: 1 },
    }),
    groupByMandal(Habitation, { ...scope }, {
      _id: "$mandal",
      count: { $sum: 1 },
    }),
    groupByMandal(Habitation, { ...scope, access: "suspected_unconnected" }, {
      _id: "$mandal",
      count: { $sum: 1 },
    }),
    Asset.aggregate([
      { $match: scope },
      {
        $group: {
          _id: { mandal: "$mandal", assetType: "$assetType" },
          count: { $sum: 1 },
        },
      },
    ]),
    Work.aggregate([
      { $match: scope },
      {
        $group: {
          _id: { mandal: "$mandal", status: "$status" },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const assetsByMandal = new Map(
    assetCounts.map((row) => [`${row._id.mandal}\u001f${row._id.assetType}`, row.count]),
  );
  const worksByMandal = new Map(
    workCounts.map((row) => [`${row._id.mandal}\u001f${row._id.status}`, row.count]),
  );
  const metricValues = {
    gps: (mandal) => gpCounts.get(mandal) ?? 0,
    habitations: (mandal) => habitationCounts.get(mandal) ?? 0,
    suspected_unconnected: (mandal) => suspectedCounts.get(mandal) ?? 0,
    roads: (mandal) => assetsByMandal.get(`${mandal}\u001froad`) ?? 0,
    structures: (mandal) => assetsByMandal.get(`${mandal}\u001fstructure`) ?? 0,
    IN_PROGRESS: (mandal) => worksByMandal.get(`${mandal}\u001fIN_PROGRESS`) ?? 0,
    HALTED: (mandal) => worksByMandal.get(`${mandal}\u001fHALTED`) ?? 0,
    NOT_GROUNDED: (mandal) => worksByMandal.get(`${mandal}\u001fNOT_GROUNDED`) ?? 0,
  };

  const rows = [];
  for (const [mandal, expectedMetrics] of Object.entries(ACCEPTANCE)) {
    for (const [metric, expected] of Object.entries(expectedMetrics)) {
      const actual = metricValues[metric](mandal);
      rows.push({ mandal, metric, expected, actual, match: actual === expected });
    }
  }

  return { rows, allMatch: rows.every((row) => row.match) };
}

export { ACCEPTANCE };
