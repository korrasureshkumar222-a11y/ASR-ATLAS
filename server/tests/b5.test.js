import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { objectStorage } from "../src/config/objectStorage.js";
import * as models from "../src/models/index.js";
import { hashPassword } from "../src/services/authService.js";
import { isoWeekStart } from "../src/services/photoAnalysisService.js";

const {
  AiComparison, AiJob, AiUsage, Assignment, AuditLog, Photo,
  ReviewDecision, User, WeeklyReport, Work,
} = models;
const passwords = {
  ADMIN: process.env.TEST_PASSWORD_ADMIN,
  ENGINEER: process.env.TEST_PASSWORD_ENGINEER,
  REVIEWER: process.env.TEST_PASSWORD_REVIEWER,
  DISTRICT_OFFICER: process.env.TEST_PASSWORD_DISTRICT_OFFICER,
  DEE: process.env.TEST_PASSWORD_DEE,
};
const csrf = { "X-Requested-With": "asr-atlas" };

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
    department: role === "ADMIN" || role === "DISTRICT_OFFICER" ? null : "TEST Department",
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

async function addTestWork(appId = `TEST-WORK-${Date.now()}`, overrides = {}) {
  return Work.create({
    appId,
    assetType: "road",
    name: `TEST ${appId}`,
    type: "TEST road",
    mandal: "Paderu",
    gp: "TEST GP",
    habitation: "TEST Village",
    department: "TEST Department",
    status: "IN_PROGRESS",
    progress: 10,
    estimateCost: 100000,
    location: {
      type: "LineString",
      coordinates: [[82.56, 18.08], [82.57, 18.09]],
    },
    ...overrides,
  });
}

async function addActiveAssignment(workAppId, engineerId) {
  return Assignment.create({
    workAppId,
    engineerId,
    from: new Date(Date.now() - (7 * 24 * 60 * 60 * 1000)),
  });
}

async function makeImage(variant = 0, background = "#777777") {
  const x = 25 + (variant * 3);
  const svg = `<svg width="256" height="256" xmlns="http://www.w3.org/2000/svg">
    <rect width="256" height="256" fill="${background}"/>
    <path d="M0 180 L64 80 L128 180 L192 60 L256 180" stroke="#eeeeee" stroke-width="8" fill="none"/>
    <rect x="${x}" y="25" width="48" height="50" fill="#222222"/>
    <circle cx="190" cy="210" r="20" fill="#aaaaaa"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}

async function makeFlatImage(color) {
  const [red, green, blue] = color;
  return sharp({
    create: {
      width: 256,
      height: 256,
      channels: 3,
      background: { r: red, g: green, b: blue },
    },
  }).jpeg().toBuffer();
}

function makeReport(workAppId, overrides = {}) {
  const capturedAt = overrides.capturedAt ?? new Date(Date.now() - 5000).toISOString();
  return {
    clientReportId: `TEST-REPORT-${randomUUID()}`,
    workAppId,
    capturedAt,
    stage: "TEST road base",
    quantities: [{ item: "TEST length", unit: "m", value: 12 }],
    progress: 25,
    expenditure: 1000,
    workDone: "TEST work completed",
    bottleneck: null,
    nextAction: "TEST continue",
    noChangeReason: null,
    photos: [{
      clientPhotoId: `TEST-PHOTO-${randomUUID()}`,
      viewpoint: "start",
      capturedAt,
      gps: { lat: 18.08, lng: 82.56, accuracyM: 5 },
    }],
    ...overrides,
  };
}

function postReport(agent, report, files) {
  let action = agent
    .post("/api/v1/field/reports")
    .set(csrf)
    .field("report", JSON.stringify(report));
  for (const [index, buffer] of files.entries()) {
    action = action.attach("photos", buffer, {
      filename: `TEST-photo-${index}.jpg`,
      contentType: "image/jpeg",
    });
  }
  return action;
}

function mockStorage() {
  vi.spyOn(objectStorage, "uploadPrivateObject").mockResolvedValue();
  vi.spyOn(objectStorage, "deletePrivateObject").mockResolvedValue();
  vi.spyOn(objectStorage, "signPrivateObjectUrl").mockResolvedValue("https://storage.invalid/TEST-photo");
}

async function setupAssignedWork() {
  const adminUser = await createTestUser("ADMIN");
  const engineerUser = await createTestUser("ENGINEER");
  const reviewerUser = await createTestUser("REVIEWER");
  const districtOfficerUser = await createTestUser("DISTRICT_OFFICER");
  const work = await addTestWork("TEST-FIELD-WORK");
  await addActiveAssignment(work.appId, engineerUser._id);
  const [admin, engineer, reviewer, districtOfficer] = await Promise.all([
    loginAs("ADMIN"),
    loginAs("ENGINEER"),
    loginAs("REVIEWER"),
    loginAs("DISTRICT_OFFICER"),
  ]);
  return {
    adminUser,
    engineerUser,
    reviewerUser,
    districtOfficerUser,
    work,
    admin,
    engineer,
    reviewer,
    districtOfficer,
  };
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

describe("B5 field sync and review", () => {
  it("scopes clientReportId uniqueness to the engineer", async () => {
    const admin = await createTestUser("ADMIN");
    const engineer = await createTestUser("ENGINEER");
    const reportFields = {
      clientReportId: "TEST-SHARED-CLIENT-ID",
      workAppId: "TEST-IDEMPOTENCY-WORK",
      capturedAt: new Date(),
    };
    await WeeklyReport.create([
      { ...reportFields, engineer: admin._id },
      { ...reportFields, engineer: engineer._id },
    ]);
    expect(await WeeklyReport.countDocuments({ clientReportId: reportFields.clientReportId })).toBe(2);
  });

  it("creates, lists and ends scoped assignments and manages work viewpoints", async () => {
    const adminUser = await createTestUser("ADMIN");
    const engineerUser = await createTestUser("ENGINEER");
    await createTestUser("DISTRICT_OFFICER");
    await createTestUser("DEE");
    const work = await addTestWork("TEST-ASSIGNMENT-WORK");
    const outsideWork = await addTestWork("TEST-OUTSIDE-WORK", { mandal: "Ananthagiri" });
    const outsideAssignment = await addActiveAssignment(outsideWork.appId, engineerUser._id);
    const [admin, engineer, districtOfficer, dee] = await Promise.all([
      loginAs("ADMIN"),
      loginAs("ENGINEER"),
      loginAs("DISTRICT_OFFICER"),
      loginAs("DEE"),
    ]);

    const input = {
      workAppId: work.appId,
      engineerId: engineerUser.id,
      from: new Date(Date.now() - 60_000).toISOString(),
    };
    const created = await admin.post("/api/v1/assignments").set(csrf).send(input);
    const forbiddenCreate = await engineer.post("/api/v1/assignments").set(csrf).send(input);
    const badCreate = await admin.post("/api/v1/assignments").set(csrf).send({ ...input, engineerId: "bad" });
    expect(created.status).toBe(201);
    expect(created.body.data.engineerId).toBe(engineerUser.id);
    expect(forbiddenCreate.status).toBe(403);
    expect(badCreate.status).toBe(400);

    const listed = await admin.get(`/api/v1/assignments?workAppId=${work.appId}`);
    const badList = await admin.get("/api/v1/assignments?engineerId=bad");
    const forbiddenList = await engineer.get("/api/v1/assignments");
    const outOfScopeList = await dee.get(`/api/v1/assignments?workAppId=${outsideWork.appId}`);
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(1);
    expect(badList.status).toBe(400);
    expect(forbiddenList.status).toBe(403);
    expect(outOfScopeList.status).toBe(404);

    const assignmentId = created.body.data.id;
    const ended = await admin
      .patch(`/api/v1/assignments/${assignmentId}`)
      .set(csrf)
      .send({ to: new Date(Date.now() + 60_000).toISOString() });
    const forbiddenEnd = await engineer
      .patch(`/api/v1/assignments/${assignmentId}`)
      .set(csrf)
      .send({ to: new Date().toISOString() });
    const badEnd = await admin
      .patch(`/api/v1/assignments/${assignmentId}`)
      .set(csrf)
      .send({ to: "not-a-date" });
    expect(ended.status).toBe(200);
    expect(forbiddenEnd.status).toBe(403);
    expect(badEnd.status).toBe(400);
    const outOfScopeEnd = await dee
      .patch(`/api/v1/assignments/${outsideAssignment.id}`)
      .set(csrf)
      .send({ to: new Date().toISOString() });
    expect(outOfScopeEnd.status).toBe(404);

    const defaultViews = await admin.get(`/api/v1/works/${work.appId}/viewpoints`);
    const noCookieViews = await request(app).get(`/api/v1/works/${work.appId}/viewpoints`);
    const badViewQuery = await admin.get(`/api/v1/works/${work.appId}/viewpoints?extra=true`);
    expect(defaultViews.status).toBe(200);
    expect(defaultViews.body.data.map((viewpoint) => viewpoint.key)).toEqual([
      "start", "chainage_landmark", "end",
    ]);
    expect(noCookieViews.status).toBe(401);
    expect(badViewQuery.status).toBe(400);

    const viewpoint = await admin
      .post(`/api/v1/works/${work.appId}/viewpoints`)
      .set(csrf)
      .send({
        key: "test_camera",
        label: "TEST camera side",
        location: { type: "Point", coordinates: [82.56, 18.08] },
      });
    const forbiddenViewpoint = await districtOfficer
      .post(`/api/v1/works/${work.appId}/viewpoints`)
      .set(csrf)
      .send({ key: "test_forbidden", label: "TEST denied" });
    const badViewpoint = await admin
      .post(`/api/v1/works/${work.appId}/viewpoints`)
      .set(csrf)
      .send({ key: "bad key", label: "TEST invalid key" });
    expect(viewpoint.status).toBe(201);
    expect(viewpoint.body.data.location.coordinates).toEqual([82.56, 18.08]);
    expect(forbiddenViewpoint.status).toBe(403);
    expect(badViewpoint.status).toBe(400);

    const fieldAssignments = await engineer.get("/api/v1/field/assignments");
    const forbiddenFieldAssignments = await admin.get("/api/v1/field/assignments");
    const badFieldAssignments = await engineer.get("/api/v1/field/assignments?extra=true");
    const assignedWork = fieldAssignments.body.data.find((item) => item.work.appId === work.appId);
    expect(fieldAssignments.status).toBe(200);
    expect(assignedWork).toMatchObject({
      work: { appId: work.appId },
      dueThisWeek: true,
    });
    expect(assignedWork.viewpoints.map((item) => item.key)).toContain("test_camera");
    expect(forbiddenFieldAssignments.status).toBe(403);
    expect(badFieldAssignments.status).toBe(400);
    expect(await Assignment.countDocuments({ workAppId: outsideWork.appId })).toBe(1);
    expect(await AuditLog.countDocuments({ entity: "Assignment" })).toBe(2);
    expect(adminUser.role).toBe("ADMIN");
  });

  it("validates real photos, preserves report idempotency, flags GPS and quality, and rejects duplicate uploads", async () => {
    mockStorage();
    const { admin, engineer, engineerUser, work } = await setupAssignedWork();
    const image = await makeImage();
    const reportInput = makeReport(work.appId);

    const created = await postReport(engineer, reportInput, [image]);
    const repeated = await postReport(engineer, reportInput, [image]);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      clientReportId: reportInput.clientReportId,
      status: "SUBMITTED",
      capturedAt: reportInput.capturedAt,
    });
    expect(created.body.data.receivedAt).toBeTruthy();
    expect(created.body.data.photos[0].url).toContain("TEST-photo");
    expect(repeated.status).toBe(200);
    expect(repeated.body.data.id).toBe(created.body.data.id);
    expect(await WeeklyReport.countDocuments({ engineer: engineerUser._id })).toBe(1);

    const duplicate = await postReport(
      engineer,
      makeReport(work.appId),
      [image],
    );
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("DUPLICATE_PHOTO");

    const noReasonInput = makeReport(work.appId, {
      progress: reportInput.progress,
      capturedAt: new Date(Date.now() + 1000).toISOString(),
    });
    const noReason = await postReport(engineer, noReasonInput, [await makeImage(1)]);
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.message).toMatch(/noChangeReason/);

    const noChangeInput = makeReport(work.appId, {
      progress: reportInput.progress,
      noChangeReason: "TEST work unchanged due to rain",
      capturedAt: new Date(Date.now() + 2000).toISOString(),
    });
    const noChange = await postReport(engineer, noChangeInput, [await makeImage(2)]);
    expect(noChange.status).toBe(201);
    expect(noChange.body.data.noChangeReason).toBe("TEST work unchanged due to rain");

    const flaggedInput = makeReport(work.appId, {
      progress: 30,
      capturedAt: new Date(Date.now() + 3000).toISOString(),
      photos: [{
        clientPhotoId: `TEST-DARK-${randomUUID()}`,
        viewpoint: "start",
        capturedAt: new Date(Date.now() + 3000).toISOString(),
        gps: { lat: 18.2, lng: 82.8, accuracyM: 100 },
      }],
    });
    const flagged = await postReport(engineer, flaggedInput, [await makeFlatImage([0, 0, 0])]);
    expect(flagged.status).toBe(201);
    expect(flagged.body.data.photos[0].flags).toEqual(expect.arrayContaining([
      "BLURRY", "DARK", "GPS_LOW_ACCURACY", "GPS_FAR",
    ]));

    const overexposed = await postReport(
      engineer,
      makeReport(work.appId, {
        progress: 31,
        capturedAt: new Date(Date.now() + 4000).toISOString(),
      }),
      [await makeImage(9, "#ffffff")],
    );
    expect(overexposed.status).toBe(400);
    expect(overexposed.body.error.message).toMatch(/overexposed/);

    const badBytes = await postReport(
      engineer,
      makeReport(work.appId),
      [Buffer.from("TEST not an image")],
    );
    expect(badBytes.status).toBe(400);

    const outside = await addTestWork("TEST-UNASSIGNED-OTHER-AREA", { mandal: "Ananthagiri" });
    const otherArea = await postReport(engineer, makeReport(outside.appId), [await makeImage(3)]);
    expect(otherArea.status).toBe(404);

    const forbidden = await postReport(admin, makeReport(work.appId), [await makeImage(4)]);
    expect(forbidden.status).toBe(403);
  });

  it("stores only one report when identical client syncs race", async () => {
    mockStorage();
    const { engineer, engineerUser, work } = await setupAssignedWork();
    const reportInput = makeReport(work.appId);
    const image = await makeImage();
    const responses = await Promise.all([
      postReport(engineer, reportInput, [image]),
      postReport(engineer, reportInput, [image]),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 201]);
    expect(responses[0].body.data.id).toBe(responses[1].body.data.id);
    expect(await WeeklyReport.countDocuments({ engineer: engineerUser._id })).toBe(1);
    expect(await Photo.countDocuments({ workAppId: work.appId })).toBe(1);
  });

  it("serves scoped report status, lists and photo URLs and records review decisions", async () => {
    mockStorage();
    const { admin, engineer, reviewer, work } = await setupAssignedWork();
    const reportInput = makeReport(work.appId);
    const submitted = await postReport(engineer, reportInput, [await makeImage()]);
    const reportId = submitted.body.data.id;
    const photoId = submitted.body.data.photos[0].id;

    const statuses = await engineer.get(
      `/api/v1/field/reports/status?clientReportIds=${reportInput.clientReportId}`,
    );
    const forbiddenStatus = await admin.get(
      `/api/v1/field/reports/status?clientReportIds=${reportInput.clientReportId}`,
    );
    const badStatus = await engineer.get("/api/v1/field/reports/status");
    expect(statuses.status).toBe(200);
    expect(statuses.body.data).toEqual([{
      clientReportId: reportInput.clientReportId,
      serverId: reportId,
      status: "SUBMITTED",
    }]);
    expect(forbiddenStatus.status).toBe(403);
    expect(badStatus.status).toBe(400);

    const reports = await admin.get(`/api/v1/reports?workAppId=${work.appId}&status=SUBMITTED`);
    const noCookieReports = await request(app).get("/api/v1/reports");
    const badReportQuery = await admin.get("/api/v1/reports?page=0");
    expect(reports.status).toBe(200);
    expect(reports.body.data).toHaveLength(1);
    expect(reports.body.meta.total).toBe(1);
    expect(noCookieReports.status).toBe(401);
    expect(badReportQuery.status).toBe(400);

    const detail = await admin.get(`/api/v1/reports/${reportId}`);
    const noCookieDetail = await request(app).get(`/api/v1/reports/${reportId}`);
    const badDetail = await admin.get("/api/v1/reports/not-an-id");
    expect(detail.status).toBe(200);
    expect(detail.body.data.id).toBe(reportId);
    expect(noCookieDetail.status).toBe(401);
    expect(badDetail.status).toBe(400);

    const signedUrl = await admin.get(`/api/v1/photos/${photoId}/url`);
    const noCookiePhoto = await request(app).get(`/api/v1/photos/${photoId}/url`);
    const badPhotoId = await admin.get("/api/v1/photos/not-an-id/url");
    expect(signedUrl.status).toBe(200);
    expect(signedUrl.body.data.url).toContain("TEST-photo");
    expect(signedUrl.body.data.expiresAt).toBeTruthy();
    expect(noCookiePhoto.status).toBe(401);
    expect(badPhotoId.status).toBe(400);

    const forbiddenReview = await admin
      .post(`/api/v1/reports/${reportId}/review`)
      .set(csrf)
      .send({ decision: "ACCEPT" });
    const missingReturnFields = await reviewer
      .post(`/api/v1/reports/${reportId}/review`)
      .set(csrf)
      .send({ decision: "RETURN" });
    expect(forbiddenReview.status).toBe(403);
    expect(missingReturnFields.status).toBe(400);

    const accepted = await reviewer
      .post(`/api/v1/reports/${reportId}/review`)
      .set(csrf)
      .send({ decision: "ACCEPT" });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.status).toBe("ACCEPTED");
    expect(accepted.body.data.review.reason).toBeNull();
    expect((await Work.findOne({ appId: work.appId })).progress).toBe(reportInput.progress);
    const assigned = await engineer.get("/api/v1/field/assignments");
    expect(assigned.body.data[0].dueThisWeek).toBe(false);

    const reportAgain = makeReport(work.appId, {
      progress: 30,
      capturedAt: new Date(Date.now() - 1000).toISOString(),
    });
    const submittedAgain = await postReport(engineer, reportAgain, [await makeImage(5)]);
    const returned = await reviewer
      .post(`/api/v1/reports/${submittedAgain.body.data.id}/review`)
      .set(csrf)
      .send({
        decision: "RETURN",
        reason: "TEST photo needs another angle",
        deadline: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      });
    expect(submittedAgain.status).toBe(201);
    expect(returned.status).toBe(200);
    expect(returned.body.data.status).toBe("RETURNED");
    expect(returned.body.data.review.reason).toBe("TEST photo needs another angle");
    expect(await ReviewDecision.countDocuments()).toBe(2);
    expect(await AuditLog.countDocuments({ entity: "WeeklyReport" })).toBe(4);
  });

  it("flags prior-week near duplicates and asks for another angle for duplicates within a visit", async () => {
    mockStorage();
    const { engineer, reviewer, work } = await setupAssignedWork();
    const currentWeekStart = isoWeekStart(new Date());
    const priorCaptureAt = new Date(currentWeekStart.getTime() - (60 * 60 * 1000)).toISOString();
    const priorReport = makeReport(work.appId, { capturedAt: priorCaptureAt });
    const prior = await postReport(engineer, priorReport, [await makeImage()]);
    const accepted = await reviewer
      .post(`/api/v1/reports/${prior.body.data.id}/review`)
      .set(csrf)
      .send({ decision: "ACCEPT" });
    expect(prior.status).toBe(201);
    expect(accepted.status).toBe(200);
    const fieldQueue = await engineer.get("/api/v1/field/assignments");
    const previousStartPhoto = fieldQueue.body.data[0].viewpoints
      .find((viewpoint) => viewpoint.key === "start").previousPhoto;
    expect(previousStartPhoto.url).toContain("TEST-photo");
    expect(fieldQueue.body.data[0].dueThisWeek).toBe(true);

    const nextWeekCaptureAt = new Date(currentWeekStart.getTime() + (60 * 60 * 1000)).toISOString();
    const nextWeek = makeReport(work.appId, { capturedAt: nextWeekCaptureAt, progress: 30 });
    const nearDuplicate = await postReport(engineer, nextWeek, [await makeImage(1)]);
    expect(nearDuplicate.status).toBe(201);
    expect(nearDuplicate.body.data.photos[0].flags).toContain("NEAR_DUPLICATE");

    const sameVisit = makeReport(work.appId, {
      progress: 40,
      capturedAt: new Date(Date.now() + 3000).toISOString(),
      photos: [
        {
          clientPhotoId: "TEST-NEAR-PHOTO-A",
          viewpoint: "start",
          capturedAt: new Date(Date.now() + 3000).toISOString(),
          gps: { lat: 18.08, lng: 82.56, accuracyM: 5 },
        },
        {
          clientPhotoId: "TEST-NEAR-PHOTO-B",
          viewpoint: "end",
          capturedAt: new Date(Date.now() + 3000).toISOString(),
          gps: { lat: 18.08, lng: 82.56, accuracyM: 5 },
        },
      ],
    });
    const rejected = await postReport(engineer, sameVisit, [
      await makeImage(4),
      await makeImage(5),
    ]);
    expect(rejected.status).toBe(409);
    expect(rejected.body.error.message).toMatch(/another side/);
  });

  it("migrates the former global clientReportId index without touching report data", async () => {
    await WeeklyReport.collection.createIndex({ clientReportId: 1 }, { unique: true });
    execFileSync(process.execPath, ["src/scripts/migrateReportClientIdIndex.js"], {
      cwd: process.cwd(),
      env: { ...process.env, MONGODB_URI: env.TEST_MONGODB_URI },
    });
    const indexes = await WeeklyReport.collection.indexes();
    expect(indexes.some((index) => (
      index.unique
      && Object.keys(index.key).length === 1
      && index.key.clientReportId === 1
    ))).toBe(false);
    expect(indexes.some((index) => (
      index.unique
      && index.key.engineer === 1
      && index.key.clientReportId === 1
    ))).toBe(true);
  });

  it("serves scoped AI comparison, retry, decision and admin usage APIs", async () => {
    const adminUser = await createTestUser("ADMIN");
    const reviewerUser = await createTestUser("REVIEWER");
    const engineerUser = await createTestUser("ENGINEER");
    const work = await addTestWork("TEST-AI-WORK");
    await addActiveAssignment(work.appId, engineerUser._id);
    const photo = await Photo.create({
      workAppId: work.appId,
      clientPhotoId: "TEST-AI-PHOTO",
      sha256: "a".repeat(64),
      perceptualHash: "0".repeat(16),
      viewpoint: "start",
      capturedAt: new Date(),
      gps: {
        lat: 18.08, lng: 82.56, accuracyM: 5,
        location: { type: "Point", coordinates: [82.56, 18.08] },
      },
      storageKey: "TEST/AI-PHOTO.jpg",
    });
    await WeeklyReport.create({
      clientReportId: "TEST-AI-REPORT",
      workAppId: work.appId,
      capturedAt: new Date(),
      engineer: engineerUser._id,
      photos: [photo._id],
    });
    const ai = await AiComparison.create({
      photoId: photo._id,
      status: "DONE",
      result: "visible_progress",
      component: "road",
      visibleEvidence: ["TEST visible change"],
      region: { type: "polygon" },
      notVisible: [],
      uncertainty: "low",
      reason: "TEST reason",
      quantityMismatch: null,
      gapDays: 7,
      provider: "gemini",
      model: "TEST-model",
      version: "1",
      comparedAt: new Date(),
    });
    await AiUsage.create({
      provider: "gemini", model: "TEST-model", calls: 1, failures: 0, estimatedCost: 0.001,
    });
    const [admin, reviewer, engineer] = await Promise.all([
      loginAs("ADMIN"), loginAs("REVIEWER"), loginAs("ENGINEER"),
    ]);

    const getAi = await admin.get(`/api/v1/photos/${photo.id}/ai`);
    const forbiddenGet = await request(app).get(`/api/v1/photos/${photo.id}/ai`);
    const badGet = await admin.get("/api/v1/photos/not-an-id/ai");
    expect(getAi.status).toBe(200);
    expect(getAi.body.data.result).toBe("visible_progress");
    expect(forbiddenGet.status).toBe(401);
    expect(badGet.status).toBe(400);

    const retried = await admin.post(`/api/v1/photos/${photo.id}/ai-retry`).set(csrf).send({});
    const forbiddenRetry = await engineer.post(`/api/v1/photos/${photo.id}/ai-retry`).set(csrf).send({});
    const badRetry = await admin.post("/api/v1/photos/not-an-id/ai-retry").set(csrf).send({});
    expect(retried.status).toBe(200);
    expect(retried.body.data.status).toBe("PENDING");
    expect(forbiddenRetry.status).toBe(403);
    expect(badRetry.status).toBe(400);
    expect(await AiJob.countDocuments({ photoId: photo._id })).toBe(1);

    const decided = await reviewer.post(`/api/v1/photos/${photo.id}/ai-decision`).set(csrf).send({
      agree: true,
      note: "TEST reviewer agrees",
    });
    const forbiddenDecision = await admin.post(`/api/v1/photos/${photo.id}/ai-decision`).set(csrf).send({
      agree: true,
      note: "TEST denied",
    });
    const badDecision = await reviewer.post(`/api/v1/photos/${photo.id}/ai-decision`).set(csrf).send({
      agree: "yes",
      note: "TEST bad",
    });
    expect(decided.status).toBe(200);
    expect(decided.body.data.decision.note).toBe("TEST reviewer agrees");
    expect(forbiddenDecision.status).toBe(403);
    expect(badDecision.status).toBe(400);

    const usage = await admin.get("/api/v1/admin/ai-usage");
    const forbiddenUsage = await reviewer.get("/api/v1/admin/ai-usage");
    const badUsage = await admin.get("/api/v1/admin/ai-usage?extra=true");
    expect(usage.status).toBe(200);
    expect(usage.body.data[0]).toMatchObject({ provider: "gemini", calls: 1 });
    expect(forbiddenUsage.status).toBe(403);
    expect(badUsage.status).toBe(400);
    expect(adminUser.role).toBe("ADMIN");
    expect(reviewerUser.role).toBe("REVIEWER");
    expect(ai.status).toBe("DONE");
  });
});
