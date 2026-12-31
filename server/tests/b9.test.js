import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

process.env.AI_GEMINI_APPROVED = "true";
process.env.GEMINI_API_KEY = "TEST_GEMINI_KEY";
process.env.GEMINI_MODEL = "TEST_GEMINI_MODEL";
process.env.GEMINI_PAID_TIER = "false";

const { app } = await import("../src/app.js");
const { env } = await import("../src/config/env.js");
const models = await import("../src/models/index.js");
const { hashPassword } = await import("../src/services/authService.js");
const {
  Action, Assignment, Habitation, Photo, PriorityWeight, User, Viewpoint, WeeklyReport, Work,
} = models;
const csrf = { "X-Requested-With": "asr-atlas" };
const roles = ["ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER", "ENGINEER"];
const passwords = Object.fromEntries(roles.map((role) => [
  role,
  process.env[`TEST_PASSWORD_${role === "DISTRICT_OFFICER" ? "DISTRICT_OFFICER" : role}`],
]));

async function createUser(role) {
  const password = passwords[role];
  if (!password || password.length < 12) throw new Error(`TEST_PASSWORD_${role} missing`);
  return User.create({
    name: `TEST B9 ${role}`,
    username: `test_b9_${role.toLowerCase()}`,
    passwordHash: await hashPassword(password),
    role,
    mandals: ["Paderu"],
    department: role === "ADMIN" || role === "DISTRICT_OFFICER" ? null : "TEST Department",
  });
}

async function login(role) {
  const agent = request.agent(app);
  const response = await agent.post("/api/v1/auth/login").set(csrf).send({
    username: `test_b9_${role.toLowerCase()}`,
    password: passwords[role],
  });
  expect(response.status).toBe(200);
  return agent;
}

async function setup() {
  await Promise.all(roles.map(createUser));
  const engineer = await User.findOne({ role: "ENGINEER" });
  const work = await Work.create({
    appId: "TEST-B9-WORK", assetType: "road", name: "TEST B9 road",
    mandal: "Paderu", department: "TEST Department", status: "IN_PROGRESS",
    progress: 10, location: { type: "LineString", coordinates: [[82.56, 18.08], [82.57, 18.09]] },
  });
  await Assignment.create({
    workAppId: work.appId, engineerId: engineer._id,
    from: new Date(Date.now() - 86400000),
  });
  await Habitation.create({
    appId: "TEST-B9-HAB", mandal: "Paderu", name: "TEST B9 village",
    kmToRoad: 2, doliStatus: null, households: 100,
    noLinkedWork: true, noRoadWork: true,
  });
  await Action.create({
    workAppId: work.appId, bottleneck: "TEST bottleneck", ownerId: engineer._id,
    dueDate: new Date(Date.now() - 15 * 86400000), note: "TEST overdue",
  });
  await WeeklyReport.create({
    clientReportId: "TEST-B9-RETURNED", workAppId: work.appId,
    status: "RETURNED", capturedAt: new Date(), engineer: engineer._id,
  });
  await Viewpoint.create({ workAppId: work.appId, key: "test_side", label: "TEST side" });
  await Photo.create({
    workAppId: work.appId, clientPhotoId: "TEST-B9-PHOTO",
    sha256: "a".repeat(64), viewpoint: "start", capturedAt: new Date(),
    gps: {
      lat: 18.08, lng: 82.56, accuracyM: 5,
      location: { type: "Point", coordinates: [82.56, 18.08] },
    },
    storageKey: "TEST/B9.jpg",
  });
  const agents = Object.fromEntries(await Promise.all(
    roles.map(async (role) => [role, await login(role)]),
  ));
  return { agents, work };
}

beforeAll(async () => {
  await mongoose.connect(env.TEST_MONGODB_URI);
  await Promise.all(Object.values(models).map((model) => model.init()));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(Object.values(models).map((model) => model.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe("B9 extras", () => {
  it("priority list and weights", async () => {
    const { agents } = await setup();
    const list = await agents.ADMIN.get("/api/v1/priority/habitations?mandal=Paderu");
    const forbidden = await agents.ENGINEER.get("/api/v1/priority/habitations");
    const bad = await agents.ADMIN.get("/api/v1/priority/habitations?mandal=Bad");
    expect(list.status).toBe(200);
    expect(list.body.data[0]).toMatchObject({ appId: "TEST-B9-HAB", score: 100 });
    expect(forbidden.status).toBe(403);
    expect(bad.status).toBe(400);
    const weights = await agents.ADMIN.put("/api/v1/priority/weights").set(csrf).send({
      distance: 0.25, doli: 0.25, households: 0.25, facilities: 0.25,
    });
    const forbiddenWeights = await agents.EE.put("/api/v1/priority/weights").set(csrf).send({
      distance: 0.25, doli: 0.25, households: 0.25, facilities: 0.25,
    });
    const badWeights = await agents.ADMIN.put("/api/v1/priority/weights").set(csrf).send({
      distance: 0.5, doli: 0.5, households: 0.5, facilities: 0.5,
    });
    expect(weights.status).toBe(200);
    expect(forbiddenWeights.status).toBe(403);
    expect(badWeights.status).toBe(400);
    expect(await PriorityWeight.countDocuments()).toBe(1);
  });

  it("escalations", async () => {
    const { agents } = await setup();
    const escalations = await agents.ADMIN.get("/api/v1/escalations");
    const forbidden = await agents.ENGINEER.get("/api/v1/escalations");
    const bad = await agents.ADMIN.get("/api/v1/escalations?extra=true");
    expect(escalations.status).toBe(200);
    expect(escalations.body.data[0]).toMatchObject({ level: "DEE" });
    expect(forbidden.status).toBe(403);
    expect(bad.status).toBe(400);
  });

  it("mandal PDF", async () => {
    const { agents } = await setup();
    const pdf = await agents.ADMIN.get("/api/v1/reports/mandal/Paderu.pdf");
    const forbiddenPdf = await agents.ENGINEER.get("/api/v1/reports/mandal/Paderu.pdf");
    const badPdf = await agents.ADMIN.get("/api/v1/reports/mandal/Bad.pdf");
    expect(pdf.status).toBe(200);
    expect(pdf.headers["content-type"]).toContain("application/pdf");
    expect(forbiddenPdf.status).toBe(403);
    expect(badPdf.status).toBe(400);
  });

  it("photo coverage", async () => {
    const { agents, work } = await setup();
    const coverage = await agents.ENGINEER.get(`/api/v1/works/${work.appId}/photo-coverage`);
    const noCookie = await request(app).get(`/api/v1/works/${work.appId}/photo-coverage`);
    const bad = await agents.ENGINEER.get("/api/v1/works/bad/photo-coverage");
    const badQuery = await agents.ENGINEER.get(`/api/v1/works/${work.appId}/photo-coverage?extra=true`);
    expect(coverage.status).toBe(200);
    expect(coverage.body.data.done).toContain("start");
    expect(coverage.body.data.missing).toContain("end");
    expect(noCookie.status).toBe(401);
    expect(bad.status).toBe(404);
    expect(badQuery.status).toBe(400);
  });

  it("voice transcription", async () => {
    const { agents } = await setup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "TEST Telugu transcript" }] } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } })));
    const success = await agents.ENGINEER.post("/api/v1/voice/transcribe")
      .set(csrf)
      .field("lang", "te")
      .attach("audio", Buffer.from("TEST audio"), {
        filename: "TEST.wav", contentType: "audio/wav",
      });
    const forbidden = await agents.ADMIN.post("/api/v1/voice/transcribe")
      .set(csrf)
      .field("lang", "te")
      .attach("audio", Buffer.from("TEST audio"), {
        filename: "TEST.wav", contentType: "audio/wav",
      });
    const bad = await agents.ENGINEER.post("/api/v1/voice/transcribe")
      .set(csrf)
      .field("lang", "en")
      .attach("audio", Buffer.from("TEST audio"), {
        filename: "TEST.wav", contentType: "audio/wav",
      });
    expect(success.status).toBe(200);
    expect(success.body.data.text).toBe("TEST Telugu transcript");
    expect(forbidden.status).toBe(403);
    expect(bad.status).toBe(400);
  });

  it("assistant predefined scoped query", async () => {
    const { agents } = await setup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "TEST scoped answer" }] } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } })));
    const success = await agents.ADMIN.post("/api/v1/assistant/query").set(csrf).send({
      question: "Show scoped works",
    });
    const forbidden = await agents.ENGINEER.post("/api/v1/assistant/query").set(csrf).send({
      question: "Show scoped works",
    });
    const bad = await agents.ADMIN.post("/api/v1/assistant/query").set(csrf).send({
      question: "x",
    });
    expect(success.status).toBe(200);
    expect(success.body.data.answer).toBe("TEST scoped answer");
    expect(success.body.data.records[0].appId).toBe("TEST-B9-WORK");
    expect(forbidden.status).toBe(403);
    expect(bad.status).toBe(400);
  });
});
