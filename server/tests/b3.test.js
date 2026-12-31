import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import * as models from "../src/models/index.js";
import { hashPassword } from "../src/services/authService.js";

const {
  Correction,
  Habitation,
  HabitationProposal,
  User,
  Work,
} = models;
const passwords = {
  ADMIN: process.env.TEST_PASSWORD_ADMIN,
  ENGINEER: process.env.TEST_PASSWORD_ENGINEER,
  REVIEWER: process.env.TEST_PASSWORD_REVIEWER,
};
const csrf = { "X-Requested-With": "asr-atlas" };
const importInput = { release: "TEST-B3", cutoffDate: "2026-12-31" };

async function createTestUser(role) {
  const password = passwords[role];
  if (!password || password.length < 12) {
    throw new Error(`TEST_PASSWORD_${role} must contain at least 12 characters`);
  }
  return User.create({
    name: `TEST ${role}`,
    username: `test_${role.toLowerCase()}`,
    passwordHash: await hashPassword(password),
    role,
    mandals: ["Paderu"],
    department: role === "ADMIN" ? null : "TEST Department",
    phone: null,
  });
}

async function loginAs(role) {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/v1/auth/login")
    .set(csrf)
    .send({ username: `test_${role.toLowerCase()}`, password: passwords[role] });
  expect(response.status).toBe(200);
  return agent;
}

async function importTestData(admin) {
  const response = await admin.post("/api/v1/admin/imports").set(csrf).send(importInput);
  expect(response.status).toBe(201);
}

beforeAll(async () => {
  await mongoose.connect(env.TEST_MONGODB_URI);
  await Promise.all(Object.values(models).map((model) => model.init()));
});

afterEach(async () => {
  await Promise.all(Object.values(models).map((model) => model.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe("B3 Atlas browsing APIs", () => {
  it("serves lookups, search, paged habitations, and scoped habitation details", async () => {
    await createTestUser("ADMIN");
    await createTestUser("ENGINEER");
    await createTestUser("REVIEWER");
    const admin = await loginAs("ADMIN");
    const reviewer = await loginAs("REVIEWER");
    const engineer = await loginAs("ENGINEER");
    await importTestData(admin);

    const lookups = await reviewer.get("/api/v1/lookups");
    const badLookups = await reviewer.get("/api/v1/lookups?unexpected=true");
    const noCookieLookups = await request(app).get("/api/v1/lookups");
    const search = await reviewer.get("/api/v1/search?q=TEST%20Village");
    const badSearch = await reviewer.get("/api/v1/search");
    const habitations = await reviewer.get("/api/v1/habitations?mandal=Paderu&page=1&limit=5");
    const badHabitations = await reviewer.get("/api/v1/habitations?access=invalid");
    const detail = await reviewer.get("/api/v1/habitations/TEST-HAB-001");
    const outOfScope = await reviewer.get("/api/v1/habitations/TEST-HAB-OUTSIDE");
    const badDetailInput = await reviewer.get("/api/v1/habitations/TEST-HAB-001?unexpected=true");
    const missingCookie = await request(app).get("/api/v1/habitations");

    expect(lookups.status).toBe(200);
    expect(lookups.body.data).toMatchObject({
      mandals: ["Paderu"],
      gps: ["TEST GP"],
      departments: ["TEST Department"],
      grants: ["TEST Grant"],
    });
    expect(badLookups.status).toBe(400);
    expect(noCookieLookups.status).toBe(401);
    expect(search.status).toBe(200);
    expect(search.body.data.habitations[0].appId).toBe("TEST-HAB-001");
    expect(search.body.data.works.length).toBeLessThanOrEqual(10);
    expect(badSearch.status).toBe(400);
    expect(habitations.status).toBe(200);
    expect(habitations.body.data).toHaveLength(1);
    expect(habitations.body.meta).toMatchObject({ page: 1, limit: 5, total: 1 });
    expect(badHabitations.status).toBe(400);
    expect(detail.status).toBe(200);
    expect(detail.body.data).toMatchObject({
      appId: "TEST-HAB-001",
      works: expect.any(Array),
      roads: expect.any(Array),
      buildings: expect.any(Array),
      nearestRoad: {
        appId: expect.stringMatching(/^TEST-ROAD-00[12]$/),
        distanceMeters: expect.any(Number),
      },
      nearestPhc: null,
      nearestSchool: { appId: "TEST-STRUCTURE-001" },
    });
    expect(detail.body.data.nearestRoad.distanceMeters).toBeLessThan(1);
    expect(outOfScope.status).toBe(404);
    expect(badDetailInput.status).toBe(400);
    expect(missingCookie.status).toBe(401);

    const assigned = await models.Assignment.create({
      workAppId: "TEST-ROAD-001",
      engineerId: (await User.findOne({ role: "ENGINEER" }))._id,
      from: new Date("2026-01-01T00:00:00.000Z"),
    });
    expect(assigned.workAppId).toBe("TEST-ROAD-001");
    const engineerHabitation = await engineer.get("/api/v1/habitations/TEST-HAB-001");
    expect(engineerHabitation.status).toBe(200);
  });

  it("patches habitation fields with a correction and enforces officer permissions", async () => {
    await createTestUser("ADMIN");
    await createTestUser("ENGINEER");
    const admin = await loginAs("ADMIN");
    const engineer = await loginAs("ENGINEER");
    await importTestData(admin);

    const patched = await admin
      .patch("/api/v1/habitations/TEST-HAB-001")
      .set(csrf)
      .send({ access: "connected", households: 12, reason: "TEST field verification" });
    const wrongRole = await engineer
      .patch("/api/v1/habitations/TEST-HAB-001")
      .set(csrf)
      .send({ access: "connected", reason: "TEST forbidden" });
    const badInput = await admin
      .patch("/api/v1/habitations/TEST-HAB-001")
      .set(csrf)
      .send({ access: "invalid", reason: "TEST invalid" });

    expect(patched.status).toBe(200);
    expect(patched.body.data).toMatchObject({ access: "connected", households: 12 });
    expect(await Correction.countDocuments({ appId: "TEST-HAB-001" })).toBe(2);
    expect(wrongRole.status).toBe(403);
    expect(badInput.status).toBe(400);
  });

  it("creates proposals with nearby-duplicate checks, lists them, and approves by creating habitation", async () => {
    await createTestUser("ADMIN");
    await createTestUser("REVIEWER");
    const admin = await loginAs("ADMIN");
    const reviewer = await loginAs("REVIEWER");
    await importTestData(admin);

    const duplicateProposal = {
      name: "TEST Village duplicate",
      mandal: "Paderu",
      gp: "TEST GP",
      location: { type: "Point", coordinates: [82.5601, 18.0801] },
      note: "TEST possible duplicate",
    };
    const created = await reviewer
      .post("/api/v1/habitation-proposals")
      .set(csrf)
      .send(duplicateProposal);
    const badCreate = await reviewer
      .post("/api/v1/habitation-proposals")
      .set(csrf)
      .send({ ...duplicateProposal, location: { type: "LineString", coordinates: [] } });
    const wrongCreateRole = await admin
      .post("/api/v1/habitation-proposals")
      .set(csrf)
      .send(duplicateProposal);
    const proposalList = await reviewer.get("/api/v1/habitation-proposals?status=PENDING");
    const badProposalList = await reviewer.get("/api/v1/habitation-proposals?status=unknown");

    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe("PENDING");
    expect(created.body.data.possibleDuplicates).toHaveLength(1);
    expect(created.body.data.possibleDuplicates[0].appId).toBe("TEST-HAB-001");
    expect(badCreate.status).toBe(400);
    expect(wrongCreateRole.status).toBe(403);
    expect(proposalList.status).toBe(200);
    expect(proposalList.body.data).toHaveLength(1);
    expect(badProposalList.status).toBe(400);

    const farProposal = await reviewer
      .post("/api/v1/habitation-proposals")
      .set(csrf)
      .send({
        ...duplicateProposal,
        name: "TEST New Village",
        location: { type: "Point", coordinates: [83.3, 18.3] },
      });
    const proposalId = farProposal.body.data.id;
    const wrongDecisionRole = await reviewer
      .post(`/api/v1/habitation-proposals/${proposalId}/decision`)
      .set(csrf)
      .send({ approve: true, reason: "TEST approve" });
    const badDecision = await admin
      .post(`/api/v1/habitation-proposals/${proposalId}/decision`)
      .set(csrf)
      .send({ approve: "true", reason: "" });
    const decided = await admin
      .post(`/api/v1/habitation-proposals/${proposalId}/decision`)
      .set(csrf)
      .send({ approve: true, reason: "TEST duplicate check passed" });
    const approvedProposal = await HabitationProposal.findById(proposalId).lean();
    const createdHabitation = await Habitation.findOne({ appId: approvedProposal.habitationAppId }).lean();

    expect(farProposal.status).toBe(201);
    expect(wrongDecisionRole.status).toBe(403);
    expect(badDecision.status).toBe(400);
    expect(decided.status).toBe(200);
    expect(decided.body.data).toMatchObject({
      status: "APPROVED",
      decisionReason: "TEST duplicate check passed",
      habitationAppId: `proposal-${proposalId}`,
    });
    expect(createdHabitation).toMatchObject({
      appId: `proposal-${proposalId}`,
      name: "TEST New Village",
      mandal: "Paderu",
      gp: "TEST GP",
    });
  });
});

describe("B3 shared work filtering and exports", () => {
  it("keeps works, map metadata, summary and CSV row totals aligned across filters and roles", async () => {
    await createTestUser("ADMIN");
    await createTestUser("REVIEWER");
    const admin = await loginAs("ADMIN");
    const reviewer = await loginAs("REVIEWER");
    await importTestData(admin);
    await Work.create([
      {
        appId: "TEST-WORK-FORMULA",
        assetType: "road",
        name: "=HYPERLINK(\"https://example.invalid\",\"click\")",
        mandal: "Paderu",
        department: "TEST Department",
        status: "IN_PROGRESS",
        grant: "TEST Grant",
        location: { type: "Point", coordinates: [82.58, 18.09] },
      },
      {
        appId: "TEST-WORK-OUTSIDE",
        assetType: "road",
        name: "TEST outside mandal",
        mandal: "Ananthagiri",
        department: "TEST Department",
        status: "HALTED",
        grant: "TEST Grant",
        location: { type: "Point", coordinates: [82.59, 18.09] },
      },
    ]);

    const filters = [
      { department: "TEST Department" },
      { department: "TEST Department", assetType: "road" },
      { mandal: "Paderu", status: "HALTED" },
      { q: "TEST", grant: "TEST Grant" },
    ];
    for (const agent of [admin, reviewer]) {
      for (const filter of filters) {
        const [works, map, summary, csv] = await Promise.all([
          agent.get("/api/v1/works").query(filter),
          agent.get("/api/v1/map/features").query(filter),
          agent.get("/api/v1/summary").query(filter),
          agent.get("/api/v1/export/works.csv").query(filter),
        ]);
        const csvRows = csv.text.trimEnd().split("\r\n").slice(1);
        expect(works.status).toBe(200);
        expect(map.status).toBe(200);
        expect(summary.status).toBe(200);
        expect(csv.status).toBe(200);
        expect(works.body.meta.total).toBe(map.body.meta.total + map.body.meta.unmapped);
        expect(works.body.meta.total).toBe(summary.body.data.total);
        expect(works.body.meta.unmapped).toBe(summary.body.data.unmapped);
        expect(works.body.meta.total).toBe(csvRows.length);
      }
    }

    const formulaCsv = await admin.get("/api/v1/export/works.csv?q=TEST-WORK-FORMULA");
    expect(formulaCsv.status).toBe(200);
    expect(formulaCsv.text).toContain("'=HYPERLINK");
  });

  it("validates map filters, emits simplified GeoJSON and scopes habitation exports", async () => {
    await createTestUser("ADMIN");
    await createTestUser("ENGINEER");
    await createTestUser("REVIEWER");
    const admin = await loginAs("ADMIN");
    const engineer = await loginAs("ENGINEER");
    const reviewer = await loginAs("REVIEWER");
    await importTestData(admin);

    const map = await reviewer
      .get("/api/v1/map/features")
      .query({ bbox: "82.5,18,82.6,18.2", layers: "works,habitations" });
    const badBbox = await reviewer.get("/api/v1/map/features?bbox=broken");
    const badLayer = await reviewer.get("/api/v1/map/features?layers=unknown");
    const summary = await reviewer.get("/api/v1/summary?status=invalid");
    const badWorks = await reviewer.get("/api/v1/works?page=0");
    const workList = await reviewer.get("/api/v1/works?department=TEST%20Department");
    const noCookieWorks = await request(app).get("/api/v1/works");
    const habitatCsv = await reviewer.get("/api/v1/export/habitations.csv?mandal=Paderu&gp=TEST%20GP");
    const badHabitatCsv = await reviewer.get("/api/v1/export/habitations.csv?access=unknown-value");
    const badWorksCsv = await reviewer.get("/api/v1/export/works.csv?status=unknown-value");
    const forbiddenExport = await engineer.get("/api/v1/export/works.csv");

    expect(map.status).toBe(200);
    expect(map.body.data.type).toBe("FeatureCollection");
    expect(map.body.data.features.some((feature) => feature.properties.layer === "habitation")).toBe(true);
    expect(badBbox.status).toBe(400);
    expect(badLayer.status).toBe(400);
    expect(summary.status).toBe(400);
    expect(badWorks.status).toBe(400);
    expect(workList.status).toBe(200);
    expect(noCookieWorks.status).toBe(401);
    expect(habitatCsv.status).toBe(200);
    expect(habitatCsv.headers["content-type"]).toContain("text/csv");
    expect(habitatCsv.text).toContain("TEST-HAB-001");
    expect(badHabitatCsv.status).toBe(400);
    expect(badWorksCsv.status).toBe(400);
    expect(forbiddenExport.status).toBe(403);
  });
});
