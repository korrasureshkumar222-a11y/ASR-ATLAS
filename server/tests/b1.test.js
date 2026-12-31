import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import * as models from "../src/models/index.js";
import { hashPassword } from "../src/services/authService.js";
import { ROLES } from "../src/utils/roles.js";
import { scopeFilter } from "../src/utils/scopeFilter.js";

const {
  Asset,
  Correction,
  Habitation,
  Issue,
  Photo,
  User,
  WeeklyReport,
  Work,
} = models;
const PASSWORDS = {
  ADMIN: process.env.TEST_PASSWORD_ADMIN,
  ENGINEER: process.env.TEST_PASSWORD_ENGINEER,
  REVIEWER: process.env.TEST_PASSWORD_REVIEWER,
};
const csrf = { "X-Requested-With": "asr-atlas" };

async function createTestUser(role, overrides = {}) {
  const password = PASSWORDS[role];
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
    ...overrides,
  });
}

async function loginAs(role) {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/v1/auth/login")
    .set(csrf)
    .send({ username: `test_${role.toLowerCase()}`, password: PASSWORDS[role] });
  expect(response.status).toBe(200);
  return agent;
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

describe("B1 health APIs", () => {
  it("reports healthy API dependencies and exposes the basic health route", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true });

    const detailed = await request(app).get("/api/v1/health");
    expect(detailed.status).toBe(200);
    expect(detailed.body).toEqual({
      data: { ok: true, db: "ok", storage: "ok", queue: "mongo" },
    });
    const badInput = await request(app).get("/api/v1/health?unexpected=true");
    const badBasicInput = await request(app).get("/health?unexpected=true");

    const basic = await request(app).get("/health");
    expect(basic.status).toBe(200);
    expect(basic.body).toEqual({ ok: true });
    expect(badInput.status).toBe(400);
    expect(badBasicInput.status).toBe(400);
  });
});

describe("B1 authentication APIs", () => {
  it("logs in with a valid user and never returns password fields", async () => {
    await createTestUser("ADMIN");
    const response = await request(app)
      .post("/api/v1/auth/login")
      .set(csrf)
      .send({ username: "test_admin", password: PASSWORDS.ADMIN });

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      id: expect.any(String),
      name: "TEST ADMIN",
      username: "test_admin",
      role: "ADMIN",
      mandals: ["Paderu"],
      department: null,
    });
    expect(response.body.data).not.toHaveProperty("password");
    expect(response.body.data).not.toHaveProperty("passwordHash");
    expect(response.headers["set-cookie"][0]).toContain("HttpOnly");
  });

  it("rejects a wrong password and invalid login input", async () => {
    await createTestUser("ADMIN");
    const noCsrf = await request(app)
      .post("/api/v1/auth/login")
      .send({ username: "test_admin", password: PASSWORDS.ADMIN });
    const wrongPassword = await request(app)
      .post("/api/v1/auth/login")
      .set(csrf)
      .send({ username: "test_admin", password: "TEST-wrong-password" });
    const badInput = await request(app)
      .post("/api/v1/auth/login")
      .set(csrf)
      .send({ username: "", password: "" });

    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe("FORBIDDEN");
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body.error.code).toBe("UNAUTHENTICATED");
    expect(badInput.status).toBe(400);
    expect(badInput.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("requires authentication for logout and me, and clears a valid session", async () => {
    await createTestUser("ADMIN");
    const unauthenticatedMe = await request(app).get("/api/v1/auth/me");
    const unauthenticatedLogout = await request(app)
      .post("/api/v1/auth/logout")
      .set(csrf);
    const agent = await loginAs("ADMIN");
    const badLogoutInput = await agent
      .post("/api/v1/auth/logout")
      .set(csrf)
      .send({ unexpected: true });
    const badMeInput = await agent.get("/api/v1/auth/me?unexpected=true");
    const me = await agent.get("/api/v1/auth/me");
    const logout = await agent.post("/api/v1/auth/logout").set(csrf);
    const expiredMe = await agent.get("/api/v1/auth/me");

    expect(unauthenticatedMe.status).toBe(401);
    expect(unauthenticatedLogout.status).toBe(401);
    expect(badLogoutInput.status).toBe(400);
    expect(badMeInput.status).toBe(400);
    expect(me.status).toBe(200);
    expect(me.body.data.role).toBe("ADMIN");
    expect(logout.body).toEqual({ data: { ok: true } });
    expect(logout.headers["set-cookie"][0]).not.toContain("Max-Age=");
    expect(expiredMe.status).toBe(401);
  });

  it("changes password, requires current password, and invalidates the old session", async () => {
    await createTestUser("ADMIN");
    const agent = await loginAs("ADMIN");
    const wrongCurrent = await agent
      .post("/api/v1/auth/change-password")
      .set(csrf)
      .send({ currentPassword: "TEST-wrong-current-password", newPassword: "TEST-new-password-2026" });
    const badInput = await agent
      .post("/api/v1/auth/change-password")
      .set(csrf)
      .send({ currentPassword: PASSWORDS.ADMIN, newPassword: "short" });
    const changed = await agent
      .post("/api/v1/auth/change-password")
      .set(csrf)
      .send({ currentPassword: PASSWORDS.ADMIN, newPassword: "TEST-new-password-2026" });
    const staleSession = await agent.get("/api/v1/auth/me");
    const newLogin = await request(app)
      .post("/api/v1/auth/login")
      .set(csrf)
      .send({ username: "test_admin", password: "TEST-new-password-2026" });

    expect(wrongCurrent.status).toBe(401);
    expect(badInput.status).toBe(400);
    expect(changed.body).toEqual({ data: { ok: true } });
    expect(staleSession.status).toBe(401);
    expect(newLogin.status).toBe(200);
  });
});

describe("B1 user APIs", () => {
  it("lists users only for ADMIN, validates filters, and applies the shared scope filter", async () => {
    await createTestUser("ADMIN");
    await createTestUser("ENGINEER");
    const admin = await loginAs("ADMIN");
    const engineer = await loginAs("ENGINEER");
    const users = await admin.get("/api/v1/users?role=ENGINEER&q=TEST");
    const wrongRole = await engineer.get("/api/v1/users");
    const badInput = await admin.get("/api/v1/users?role=not-a-role");

    expect(users.status).toBe(200);
    expect(users.body.data).toHaveLength(1);
    expect(users.body.meta).toMatchObject({ page: 1, total: 1 });
    expect(users.body.data[0].role).toBe("ENGINEER");
    expect(wrongRole.status).toBe(403);
    expect(badInput.status).toBe(400);
    expect(scopeFilter({ role: "EE", mandals: ["Paderu"], department: "Roads" })).toEqual({
      mandal: { $in: ["Paderu"] },
      department: "Roads",
    });
    expect(scopeFilter({ role: "ENGINEER" })).toEqual({ appId: { $in: [] } });
  });

  it("creates a user, rejects wrong roles and bad input, and keeps secrets private", async () => {
    await createTestUser("ADMIN");
    await createTestUser("ENGINEER");
    const admin = await loginAs("ADMIN");
    const engineer = await loginAs("ENGINEER");
    const input = {
      name: "TEST New User",
      username: "test_new_user",
      password: "TEST-created-password",
      role: "REVIEWER",
      mandals: ["Paderu"],
      department: "TEST Department",
      phone: null,
    };
    const created = await admin.post("/api/v1/users").set(csrf).send(input);
    const wrongRole = await engineer.post("/api/v1/users").set(csrf).send(input);
    const badInput = await admin.post("/api/v1/users").set(csrf).send({ ...input, role: "UNKNOWN" });

    expect(created.status).toBe(201);
    expect(created.body.data).toEqual({
      id: expect.any(String),
      name: input.name,
      username: input.username,
      role: input.role,
      mandals: input.mandals,
      department: input.department,
    });
    expect(created.body.data).not.toHaveProperty("passwordHash");
    expect(wrongRole.status).toBe(403);
    expect(badInput.status).toBe(400);
  });

  it("updates users for ADMIN and returns 404 for missing users", async () => {
    const adminUser = await createTestUser("ADMIN");
    const engineerUser = await createTestUser("ENGINEER");
    const admin = await loginAs("ADMIN");
    const engineer = await loginAs("ENGINEER");
    const changed = await admin
      .patch(`/api/v1/users/${adminUser.id}`)
      .set(csrf)
      .send({ name: "TEST Updated Admin" });
    const wrongRole = await engineer
      .patch(`/api/v1/users/${adminUser.id}`)
      .set(csrf)
      .send({ name: "TEST Unauthorized" });
    const badInput = await admin
      .patch(`/api/v1/users/${adminUser.id}`)
      .set(csrf)
      .send({});
    const usernameMutation = await admin
      .patch(`/api/v1/users/${adminUser.id}`)
      .set(csrf)
      .send({ username: "test_changed_username" });
    const missing = await admin
      .patch("/api/v1/users/000000000000000000000000")
      .set(csrf)
      .send({ active: false });
    const resetPassword = await admin
      .patch(`/api/v1/users/${engineerUser.id}`)
      .set(csrf)
      .send({ password: "TEST-reset-password-2026" });
    const staleEngineerSession = await engineer.get("/api/v1/auth/me");
    const resetPasswordLogin = await request(app)
      .post("/api/v1/auth/login")
      .set(csrf)
      .send({ username: "test_engineer", password: "TEST-reset-password-2026" });

    expect(changed.status).toBe(200);
    expect(changed.body.data.name).toBe("TEST Updated Admin");
    expect(wrongRole.status).toBe(403);
    expect(badInput.status).toBe(400);
    expect(usernameMutation.status).toBe(400);
    expect(missing.status).toBe(404);
    expect(resetPassword.status).toBe(200);
    expect(staleEngineerSession.status).toBe(401);
    expect(resetPasswordLogin.status).toBe(200);
  });
});

describe("B2 model and import APIs", () => {
  it("registers the requested models and required geospatial/unique indexes", async () => {
    const modelNames = Object.values(models).map((model) => model.modelName);
    expect(modelNames).toEqual(expect.arrayContaining([
      "Mandal",
      "GramPanchayat",
      "Habitation",
      "HabitationProposal",
      "Asset",
      "Work",
      "WorkHabitation",
      "DamageRecord",
      "User",
      "Assignment",
      "OfficerAssignment",
      "Contractor",
      "Grant",
      "Agreement",
      "Extension",
      "Bill",
      "Payment",
      "Handover",
      "Viewpoint",
      "WeeklyReport",
      "Photo",
      "AiComparison",
      "ReviewDecision",
      "Issue",
      "Action",
      "ImportBatch",
      "Correction",
      "AuditLog",
    ]));

    const [habitationIndexes, assetIndexes, workIndexes, reportIndexes, photoIndexes] = await Promise.all([
      Habitation.collection.indexes(),
      Asset.collection.indexes(),
      Work.collection.indexes(),
      WeeklyReport.collection.indexes(),
      Photo.collection.indexes(),
    ]);
    const uniqueIndex = (indexes, field) => indexes.some(
      (index) => index.key[field] === 1 && index.unique === true,
    );
    expect(uniqueIndex(habitationIndexes, "appId")).toBe(true);
    expect(uniqueIndex(assetIndexes, "appId")).toBe(true);
    expect(uniqueIndex(workIndexes, "appId")).toBe(true);
    expect(uniqueIndex(reportIndexes, "clientReportId")).toBe(true);
    expect(uniqueIndex(photoIndexes, "sha256")).toBe(true);
    expect(habitationIndexes.some((index) => index.key.location === "2dsphere")).toBe(true);
    expect(assetIndexes.some((index) => index.key.location === "2dsphere")).toBe(true);
    expect(workIndexes.some((index) => index.key.location === "2dsphere")).toBe(true);
    expect(photoIndexes.some((index) => index.key["gps.location"] === "2dsphere")).toBe(true);
  });

  it("imports TEST GeoJSON idempotently and keeps the recon counts honest", async () => {
    await createTestUser("ADMIN");
    await createTestUser("ENGINEER");
    const admin = await loginAs("ADMIN");
    const engineer = await loginAs("ENGINEER");
    const importInput = {
      release: "TEST-release-1",
      cutoffDate: "2026-12-31",
    };
    const badInput = await admin.post("/api/v1/admin/imports").set(csrf).send({
      release: "",
    });
    const wrongRole = await engineer
      .post("/api/v1/admin/imports")
      .set(csrf)
      .send(importInput);
    const first = await admin
      .post("/api/v1/admin/imports")
      .set(csrf)
      .send(importInput);

    expect(badInput.status).toBe(400);
    expect(wrongRole.status).toBe(403);
    expect(first.status).toBe(201);
    expect(first.body.data.counts).toMatchObject({
      habitations: 1,
      gramPanchayats: 1,
      roads: 3,
      structures: 1,
      assets: 4,
      works: 4,
    });
    expect(first.body.data.errors).toEqual([]);

    const firstWork = await Work.findOne({ appId: "TEST-ROAD-001" }).lean();
    const firstCounts = {
      habitations: await Habitation.countDocuments({}),
      assets: await Asset.countDocuments({}),
      works: await Work.countDocuments({}),
    };
    const second = await admin
      .post("/api/v1/admin/imports")
      .set(csrf)
      .send(importInput);
    const secondWork = await Work.findOne({ appId: "TEST-ROAD-001" }).lean();

    expect(second.status).toBe(201);
    expect(second.body.data.counts).toEqual(first.body.data.counts);
    expect({
      habitations: await Habitation.countDocuments({}),
      assets: await Asset.countDocuments({}),
      works: await Work.countDocuments({}),
    }).toEqual(firstCounts);
    expect(secondWork.updatedAt.toISOString()).toBe(firstWork.updatedAt.toISOString());
    expect(await Work.countDocuments({ duplicateLine: true })).toBe(2);
    expect(await Work.countDocuments({ status: "IN_PROGRESS" })).toBe(1);
    expect(await Work.countDocuments({ status: "HALTED" })).toBe(2);
    expect(await Issue.countDocuments({ type: "unmapped", appId: "TEST-ROAD-003" })).toBe(1);
    expect(await Work.countDocuments({ status: "NOT_GROUNDED" })).toBe(1);

    const batches = await admin.get("/api/v1/admin/imports");
    const badListInput = await admin.get("/api/v1/admin/imports?unexpected=true");
    const wrongListRole = await engineer.get("/api/v1/admin/imports");
    expect(batches.status).toBe(200);
    expect(batches.body.data).toHaveLength(2);
    expect(batches.body.data[0]).toHaveProperty("id");
    expect(badListInput.status).toBe(400);
    expect(wrongListRole.status).toBe(403);

    const reconciliation = await admin.get("/api/v1/admin/reconciliation");
    const badReconciliationInput = await admin.get("/api/v1/admin/reconciliation?unexpected=true");
    const wrongReconciliationRole = await engineer.get("/api/v1/admin/reconciliation");
    const paderuHabitationRow = reconciliation.body.data.rows.find(
      (row) => row.mandal === "Paderu" && row.metric === "habitations",
    );
    expect(reconciliation.status).toBe(200);
    expect(reconciliation.body.data.allMatch).toBe(false);
    expect(paderuHabitationRow).toMatchObject({ expected: 300, actual: 1, match: false });
    expect(badReconciliationInput.status).toBe(400);
    expect(wrongReconciliationRole.status).toBe(403);
  });

  it("filters and resolves quality issues without changing source records", async () => {
    await createTestUser("ADMIN");
    await createTestUser("ENGINEER");
    await createTestUser("REVIEWER");
    const admin = await loginAs("ADMIN");
    const engineer = await loginAs("ENGINEER");
    const reviewer = await loginAs("REVIEWER");
    await admin
      .post("/api/v1/admin/imports")
      .set(csrf)
      .send({ release: "TEST-release-1", cutoffDate: "2026-12-31" });
    await Issue.create({
      type: "needs_check",
      appId: "TEST-OUTSIDE-001",
      detail: "TEST out-of-scope issue",
      status: "OPEN",
      mandal: "Ananthagiri",
      department: "TEST Department",
      sourceKey: "TEST-out-of-scope-issue",
    });

    const filtered = await reviewer.get("/api/v1/data-quality?type=unmatched_village");
    const wrongRole = await engineer.get("/api/v1/data-quality");
    const badInput = await reviewer.get("/api/v1/data-quality?type=not-a-type");
    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0]).toMatchObject({
      type: "unmatched_village",
      appId: "TEST-ROAD-002",
      status: "OPEN",
    });
    expect(filtered.body.data[0].suggestion).toContain("TEST-HAB-001");
    expect(wrongRole.status).toBe(403);
    expect(badInput.status).toBe(400);
    const reviewerIssues = await reviewer.get("/api/v1/data-quality?type=needs_check");
    expect(reviewerIssues.body.data.some((issue) => issue.appId === "TEST-OUTSIDE-001")).toBe(false);

    const issue = await Issue.findOne({ type: "unmatched_village", appId: "TEST-ROAD-002" });
    const wrongResolver = await reviewer
      .post(`/api/v1/data-quality/${issue.id}/resolve`)
      .set(csrf)
      .send({ action: "CONFIRM", habitationAppId: "TEST-HAB-001", note: "TEST confirmation" });
    const badAction = await admin
      .post(`/api/v1/data-quality/${issue.id}/resolve`)
      .set(csrf)
      .send({ action: "UNKNOWN", note: "TEST invalid action" });
    const missingHabitationId = await admin
      .post(`/api/v1/data-quality/${issue.id}/resolve`)
      .set(csrf)
      .send({ action: "CONFIRM", note: "TEST missing habitation id" });
    const resolved = await admin
      .post(`/api/v1/data-quality/${issue.id}/resolve`)
      .set(csrf)
      .send({
        action: "CONFIRM",
        habitationAppId: "TEST-HAB-001",
        note: "TEST officer confirmation",
      });
    const repeatedResolution = await admin
      .post(`/api/v1/data-quality/${issue.id}/resolve`)
      .set(csrf)
      .send({
        action: "CONFIRM",
        habitationAppId: "TEST-HAB-001",
        note: "TEST officer confirmation",
      });
    const sourceWork = await Work.findOne({ appId: "TEST-ROAD-002" }).lean();

    expect(wrongResolver.status).toBe(403);
    expect(badAction.status).toBe(400);
    expect(missingHabitationId.status).toBe(400);
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.status).toBe("RESOLVED");
    expect(repeatedResolution.status).toBe(200);
    expect(sourceWork.habitationAppId).toBeNull();
  });

  it("returns scoped correction history to authorized officers", async () => {
    await createTestUser("ADMIN");
    await createTestUser("ENGINEER");
    const reviewer = await createTestUser("REVIEWER");
    const admin = await loginAs("ADMIN");
    const engineerAgent = await loginAs("ENGINEER");
    await Correction.create({
      appId: "TEST-ROAD-001",
      field: "estimateCost",
      oldValue: null,
      newValue: 100,
      by: reviewer._id,
      at: new Date("2026-12-31T00:00:00.000Z"),
      reason: "TEST correction",
      mandal: "Paderu",
      department: "TEST Department",
    });

    const corrections = await admin.get("/api/v1/corrections?appId=TEST-ROAD-001");
    const wrongRole = await engineerAgent.get("/api/v1/corrections");
    const badInput = await admin.get("/api/v1/corrections?appId=");
    expect(corrections.status).toBe(200);
    expect(corrections.body.data).toEqual([
      expect.objectContaining({
        field: "estimateCost",
        oldValue: null,
        newValue: 100,
        reason: "TEST correction",
      }),
    ]);
    expect(wrongRole.status).toBe(403);
    expect(badInput.status).toBe(400);
  });
});

it("defines the complete contract role set", () => {
  expect(ROLES).toEqual([
    "ADMIN",
    "DISTRICT_OFFICER",
    "EE",
    "DEE",
    "REVIEWER",
    "ENGINEER",
  ]);
});
