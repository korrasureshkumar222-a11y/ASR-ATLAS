import { execFileSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { EJSON } from "bson";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import * as models from "../src/models/index.js";
import { hashPassword } from "../src/services/authService.js";

const {
  AuditLog, Bill, Notification, Payment, User, WeeklyReport, Work,
} = models;
const csrf = { "X-Requested-With": "asr-atlas" };
const passwords = {
  ADMIN: process.env.TEST_PASSWORD_ADMIN,
  ENGINEER: process.env.TEST_PASSWORD_ENGINEER,
};

async function createUser(role) {
  const password = passwords[role];
  if (!password || password.length < 12) throw new Error(`TEST_PASSWORD_${role} missing`);
  return User.create({
    name: `TEST B7 ${role}`, username: `test_b7_${role.toLowerCase()}`,
    passwordHash: await hashPassword(password), role,
    mandals: ["Paderu"], department: "TEST Department",
  });
}

async function login(role) {
  const agent = request.agent(app);
  const response = await agent.post("/api/v1/auth/login").set(csrf).send({
    username: `test_b7_${role.toLowerCase()}`, password: passwords[role],
  });
  expect(response.status).toBe(200);
  return agent;
}

async function setup() {
  await createUser("ADMIN");
  await createUser("ENGINEER");
  const work = await Work.create({
    appId: "TEST-B7-WORK", assetType: "road", name: "TEST B7 road",
    mandal: "Paderu", department: "TEST Department", status: "IN_PROGRESS",
    progress: 10, location: { type: "LineString", coordinates: [[82.56, 18.08], [82.57, 18.09]] },
  });
  await WeeklyReport.create({
    clientReportId: "TEST-B7-RETURNED", workAppId: work.appId,
    status: "RETURNED", capturedAt: new Date(), engineer: (await User.findOne({ role: "ENGINEER" }))._id,
  });
  const bill = await Bill.create({
    workAppId: work.appId, billNo: "TEST-B7-BILL", netPassed: 100,
    desk: "TEST", date: new Date(),
  });
  await Payment.create({ billId: bill._id, amount: 20, date: new Date(), reference: "TEST" });
  await AuditLog.create({
    entity: "Work", entityId: work.appId, action: "TEST",
    at: new Date(), mandal: "Paderu", department: "TEST Department",
  });
  const [admin, engineer] = await Promise.all([login("ADMIN"), login("ENGINEER")]);
  return { admin, engineer, work };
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

describe("B7 dashboard, notifications, audit and backup", () => {
  it("serves queue, notification, audit and backup APIs with role and input checks", async () => {
    const { admin, engineer, work } = await setup();
    const notification = await Notification.create({
      userId: (await User.findOne({ role: "ENGINEER" }))._id,
      type: "TEST", text: "TEST notification", link: "/test",
    });

    const queues = await admin.get("/api/v1/dashboard/queues");
    const badQueues = await admin.get("/api/v1/dashboard/queues?extra=true");
    const noCookieQueues = await request(app).get("/api/v1/dashboard/queues");
    expect(queues.status).toBe(200);
    expect(queues.body.data.map((item) => item.key)).toEqual([
      "missing_reports", "delayed", "stalled", "unpaid_certified", "returned", "awaiting_handover",
    ]);
    expect(badQueues.status).toBe(400);
    expect(noCookieQueues.status).toBe(401);

    const queue = await admin.get("/api/v1/dashboard/queues/returned?page=1");
    const badQueue = await admin.get("/api/v1/dashboard/queues/not_a_queue");
    const noCookieQueue = await request(app).get("/api/v1/dashboard/queues/returned");
    expect(queue.status).toBe(200);
    expect(queue.body.data).toHaveLength(1);
    expect(badQueue.status).toBe(400);
    expect(noCookieQueue.status).toBe(401);

    const csv = await admin.get("/api/v1/dashboard/queues/returned/export.csv");
    const forbiddenCsv = await engineer.get("/api/v1/dashboard/queues/returned/export.csv");
    const badCsv = await admin.get("/api/v1/dashboard/queues/not_a_queue/export.csv");
    expect(csv.status).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(forbiddenCsv.status).toBe(403);
    expect(badCsv.status).toBe(400);

    const notifications = await engineer.get("/api/v1/notifications");
    const badNotifications = await engineer.get("/api/v1/notifications?extra=true");
    const noCookieNotifications = await request(app).get("/api/v1/notifications");
    expect(notifications.status).toBe(200);
    expect(notifications.body.data).toHaveLength(1);
    expect(badNotifications.status).toBe(400);
    expect(noCookieNotifications.status).toBe(401);

    const read = await engineer.post(`/api/v1/notifications/${notification.id}/read`).set(csrf).send({});
    const badRead = await engineer.post("/api/v1/notifications/not-an-id/read").set(csrf).send({});
    const noCookieRead = await request(app)
      .post(`/api/v1/notifications/${notification.id}/read`)
      .set(csrf)
      .send({});
    expect(read.status).toBe(200);
    expect(read.body.data.ok).toBe(true);
    expect(badRead.status).toBe(400);
    expect(noCookieRead.status).toBe(401);

    const audit = await admin.get("/api/v1/audit-log?entity=Work");
    const forbiddenAudit = await engineer.get("/api/v1/audit-log");
    const badAudit = await admin.get("/api/v1/audit-log?userId=bad");
    expect(audit.status).toBe(200);
    expect(audit.body.data).toHaveLength(1);
    expect(forbiddenAudit.status).toBe(403);
    expect(badAudit.status).toBe(400);

    const backup = await admin.post("/api/v1/admin/backups").set(csrf).send({});
    const forbiddenBackup = await engineer.post("/api/v1/admin/backups").set(csrf).send({});
    const badBackup = await admin.post("/api/v1/admin/backups").set(csrf).send({ extra: true });
    expect(backup.status).toBe(201);
    expect(backup.body.data.status).toBe("PENDING");
    expect(forbiddenBackup.status).toBe(403);
    expect(badBackup.status).toBe(400);

    const backups = await admin.get("/api/v1/admin/backups");
    const forbiddenBackups = await engineer.get("/api/v1/admin/backups");
    const badBackups = await admin.get("/api/v1/admin/backups?extra=true");
    expect(backups.status).toBe(200);
    expect(backups.body.data).toHaveLength(1);
    expect(forbiddenBackups.status).toBe(403);
    expect(badBackups.status).toBe(400);
    expect(work.appId).toBe("TEST-B7-WORK");
  });

  it("restores database collections into a fresh database", async () => {
    const source = path.resolve(process.cwd(), "TEST-RESTORE-SOURCE");
    const database = path.join(source, "database");
    await mkdir(database, { recursive: true });
    await mkdir(path.join(source, "photos"), { recursive: true });
    await writeFile(
      path.join(database, "works.ejson"),
      EJSON.stringify([{ _id: new mongoose.Types.ObjectId(), appId: "TEST-RESTORE-WORK" }], { relaxed: false }),
    );
    await writeFile(path.join(source, "photos", "TEST-RESTORE-PHOTO.jpg"), Buffer.from("TEST-photo"));
    const bucketDir = path.join(source, "restored-bucket");
    const target = `${env.TEST_MONGODB_URI.replace(/\/[^/?]+(\?|$)/, "/asr_atlas_restore$1")}`;
    execFileSync(process.execPath, [
      "src/scripts/restore.js", "--source", source, "--target-uri", target,
      "--bucket-dir", bucketDir,
    ], { cwd: process.cwd(), env: { ...process.env, MONGODB_URI: env.TEST_MONGODB_URI } });
    const targetConnection = await mongoose.createConnection(target).asPromise();
    expect(await targetConnection.db.collection("works").countDocuments({ appId: "TEST-RESTORE-WORK" })).toBe(1);
    expect(await readFile(path.join(bucketDir, "TEST-RESTORE-PHOTO.jpg"), "utf8")).toBe("TEST-photo");
    await targetConnection.db.dropDatabase();
    await targetConnection.close();
    await rm(source, { recursive: true, force: true });
  });
});
