import "dotenv/config";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

process.env.NODE_ENV = "test";
process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/asr_atlas_app";
process.env.JWT_SECRET ??= "TEST_ONLY_asr_atlas_jwt_secret_for_tests";
process.env.STORAGE_HEALTH_URL ??= "http://127.0.0.1:9000/minio/health/ready";
process.env.MINIO_BUCKET ??= "asr-atlas-private-test";

const testReplicaSet = await MongoMemoryReplSet.create({
  binary: { version: "7.0.14" },
  replSet: { count: 1 },
});
process.env.TEST_MONGODB_URI = testReplicaSet.getUri("asr_atlas_test");
const testDataDir = await mkdtemp(path.join(tmpdir(), "asr-atlas-TEST-"));
process.env.DATA_DIR = testDataDir;

const testHabitation = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [82.56, 18.08] },
  properties: {
    app_id: "TEST-HAB-001",
    Mandal: "Paderu",
    "Gram Panchayat": "TEST GP",
    Habitation: "TEST Village",
    access: "suspected_unconnected",
    within_500m: true,
    km_to_BT_CC_WBM: 0.5,
  },
};
const testRoadGeometry = {
  type: "LineString",
  coordinates: [[82.56, 18.08], [82.57, 18.09]],
};
const testRoads = [
  {
    type: "Feature",
    geometry: testRoadGeometry,
    properties: {
      app_id: "TEST-ROAD-001",
      Mandal: "Paderu",
      "Gram Panchayat": "TEST GP",
      Habitation: "TEST Village",
      "Road name": "TEST Link Road",
      "Road type": "TEST ROAD",
      "Road ID": "TEST-SHARED-ID",
      Department: "TEST Department",
      "Condition / status": "Under construction",
      "Drawn length (km)": 1.25,
      "Field notes": "Grant: TEST Grant; Estimate Cost: 100000; Expenditure: 25000",
      duplicate_line: false,
    },
  },
  {
    type: "Feature",
    geometry: testRoadGeometry,
    properties: {
      app_id: "TEST-ROAD-002",
      Mandal: "Paderu",
      "Gram Panchayat": "TEST GP",
      Habitation: "TEST Missing Village",
      "Road name": null,
      "Road type": "TEST ROAD",
      "Road ID": "TEST-SHARED-ID",
      Department: "TEST Department",
      "Condition / status": "Sanctioned & halted - TEST",
      "Drawn length (km)": 1.25,
      "Field notes": "Grant: TEST Grant; Estimate Cost: 100000; Expenditure: 25000",
      duplicate_line: false,
    },
  },
  {
    type: "Feature",
    geometry: null,
    properties: {
      app_id: "TEST-ROAD-003",
      Mandal: "Paderu",
      "Gram Panchayat": "TEST GP",
      Habitation: "TEST Village",
      "Road name": "TEST Road without geometry",
      "Road type": "TEST ROAD",
      "Road ID": "TEST-SOURCE-003",
      Department: "TEST Department",
      "Condition / status": "Sanctioned - work stopped / not commenced",
      "Drawn length (km)": 0.75,
      "Field notes": "Grant: TEST Grant; Estimate Cost: 50000; Expenditure: 0",
      duplicate_line: false,
    },
  },
];
const testStructure = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [82.561, 18.081] },
  properties: {
    app_id: "TEST-STRUCTURE-001",
    Mandal: "Paderu",
    "Gram Panchayat": "TEST GP",
    Habitation: "TEST Village",
    "Building name": "TEST School",
    "Building type": "TEST School",
    "Asset code": "TEST-ASSET-001",
    Department: "TEST Department",
    "Condition / status": "Sanctioned & not grounded",
    "Field notes": "Grant: TEST Grant; Estimate Cost: 200000; Expenditure: 0",
  },
};

await Promise.all([
  writeFile(
    path.join(testDataDir, "habitations.geojson"),
    JSON.stringify({ type: "FeatureCollection", features: [testHabitation] }),
  ),
  writeFile(
    path.join(testDataDir, "roads.geojson"),
    JSON.stringify({ type: "FeatureCollection", features: testRoads }),
  ),
  writeFile(
    path.join(testDataDir, "structures.geojson"),
    JSON.stringify({ type: "FeatureCollection", features: [testStructure] }),
  ),
]);

const testDatabase = new URL(process.env.TEST_MONGODB_URI).pathname
  .replace(/^\/+/, "")
  .split("/")[0];
if (!testDatabase.toLowerCase().endsWith("_test")) {
  throw new Error("TEST_MONGODB_URI must use a database name ending in _test");
}

if (
  process.env.MONGODB_URI
  && new URL(process.env.MONGODB_URI).pathname === new URL(process.env.TEST_MONGODB_URI).pathname
) {
  throw new Error("MONGODB_URI and TEST_MONGODB_URI must refer to different databases");
}

afterAll(async () => {
  await rm(testDataDir, { recursive: true, force: true });
  await testReplicaSet.stop();
});
