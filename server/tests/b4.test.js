import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { objectStorage } from "../src/config/objectStorage.js";
import * as models from "../src/models/index.js";
import { hashPassword } from "../src/services/authService.js";

const {
  Agreement,
  AuditLog,
  Document,
  Extension,
  Handover,
  OfficerAssignment,
  Payment,
  Photo,
  User,
  WeeklyReport,
  Work,
  WorkHabitation,
} = models;
const passwords = {
  ADMIN: process.env.TEST_PASSWORD_ADMIN,
  ENGINEER: process.env.TEST_PASSWORD_ENGINEER,
  REVIEWER: process.env.TEST_PASSWORD_REVIEWER,
};
const csrf = { "X-Requested-With": "asr-atlas" };
const importInput = { release: "TEST-B4", cutoffDate: "2026-12-31" };
const testPdf = Buffer.from("%PDF-1.7\nTEST ONLY FILE");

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

async function addTestWork(appId, overrides = {}) {
  return Work.create({
    appId,
    assetType: "road",
    name: `TEST ${appId}`,
    mandal: "Paderu",
    gp: "TEST GP",
    habitation: "TEST Village",
    department: "TEST Department",
    status: "IN_PROGRESS",
    grant: "TEST Grant",
    estimateCost: 250000,
    progress: 10,
    location: { type: "LineString", coordinates: [[82.56, 18.08], [82.57, 18.09]] },
    ...overrides,
  });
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

describe("B4 Work file and contracts", () => {
  it("serves scoped WorkDetail and records audited Work, sanction, agreement, officer and extension changes", async () => {
    await createTestUser("ADMIN");
    await createTestUser("REVIEWER");
    await createTestUser("ENGINEER");
    const admin = await loginAs("ADMIN");
    const reviewer = await loginAs("REVIEWER");
    const engineer = await loginAs("ENGINEER");
    await importTestData(admin);
    await addTestWork("TEST-OUTSIDE-WORK", { mandal: "Ananthagiri" });

    const detail = await reviewer.get("/api/v1/works/TEST-ROAD-001");
    const outOfScope = await reviewer.get("/api/v1/works/TEST-OUTSIDE-WORK");
    const noCookie = await request(app).get("/api/v1/works/TEST-ROAD-001");
    const badWorkId = await reviewer.get(`/api/v1/works/${"x".repeat(101)}`);
    const patched = await admin
      .patch("/api/v1/works/TEST-ROAD-001")
      .set(csrf)
      .send({ progress: 100, bottleneck: "TEST final inspection", reason: "TEST progress verified" });
    const wrongPatchRole = await reviewer
      .patch("/api/v1/works/TEST-ROAD-001")
      .set(csrf)
      .send({ grant: "TEST denied", reason: "TEST" });
    const badPatch = await admin
      .patch("/api/v1/works/TEST-ROAD-001")
      .set(csrf)
      .send({ status: "HANDED_OVER", reason: "TEST status is derived" });
    const invalidPatch = await admin
      .patch("/api/v1/works/TEST-ROAD-001")
      .set(csrf)
      .send({ needsCheck: true });

    expect(detail.status).toBe(200);
    expect(detail.body.data).toMatchObject({
      appId: "TEST-ROAD-001",
      agreement: null,
      sanction: null,
      officers: [],
      bills: [],
      uncertifiedClaims: [],
      handover: null,
    });
    expect(outOfScope.status).toBe(404);
    expect(noCookie.status).toBe(401);
    expect(badWorkId.status).toBe(400);
    expect(patched.status).toBe(200);
    expect(patched.body.data.status).toBe("COMPLETED_HANDOVER_PENDING");
    expect(wrongPatchRole.status).toBe(403);
    expect(badPatch.status).toBe(400);
    expect(invalidPatch.status).toBe(400);

    const sanctionInput = {
      reference: "TEST-SANCTION-1",
      date: "2026-01-01",
      grant: "TEST Grant",
      amount: 250000,
      startDate: "2026-01-02",
      targetDate: "2026-12-31",
    };
    const sanction = await admin
      .put("/api/v1/works/TEST-ROAD-001/sanction")
      .set(csrf)
      .send(sanctionInput);
    const wrongSanctionRole = await reviewer
      .put("/api/v1/works/TEST-ROAD-001/sanction")
      .set(csrf)
      .send(sanctionInput);
    const badSanction = await admin
      .put("/api/v1/works/TEST-ROAD-001/sanction")
      .set(csrf)
      .send({ ...sanctionInput, amount: -1 });
    expect(sanction.status).toBe(200);
    expect(sanction.body.data.sanction.amount).toBe(250000);
    expect(wrongSanctionRole.status).toBe(403);
    expect(badSanction.status).toBe(400);

    const contractor = await admin
      .post("/api/v1/contractors")
      .set(csrf)
      .send({ name: "TEST Contractor", phone: "555-TEST", registrationNo: "TEST-REG-1" });
    const badContractor = await admin
      .post("/api/v1/contractors")
      .set(csrf)
      .send({ name: "" });
    const wrongContractorRole = await reviewer
      .post("/api/v1/contractors")
      .set(csrf)
      .send({ name: "TEST forbidden" });
    expect(contractor.status).toBe(201);
    expect(badContractor.status).toBe(400);
    expect(wrongContractorRole.status).toBe(403);

    const contractorId = contractor.body.data.id;
    const contractorList = await reviewer.get("/api/v1/contractors?q=TEST");
    const badContractorList = await reviewer.get("/api/v1/contractors?unexpected=true");
    const forbiddenContractorList = await engineer.get("/api/v1/contractors");
    expect(contractorList.status).toBe(200);
    expect(contractorList.body.data).toHaveLength(0);
    expect(badContractorList.status).toBe(400);
    expect(forbiddenContractorList.status).toBe(403);

    const agreementInput = {
      number: "TEST-AGREEMENT-1",
      value: 245000,
      date: "2026-01-02",
      contractorId,
    };
    const agreement = await admin
      .post("/api/v1/works/TEST-ROAD-001/agreement")
      .set(csrf)
      .send(agreementInput);
    const wrongAgreementRole = await reviewer
      .post("/api/v1/works/TEST-ROAD-001/agreement")
      .set(csrf)
      .send(agreementInput);
    const badAgreement = await admin
      .post("/api/v1/works/TEST-ROAD-001/agreement")
      .set(csrf)
      .send({ ...agreementInput, value: 2.5 });
    expect(agreement.status).toBe(201);
    expect(agreement.body.data.agreement.number).toBe("TEST-AGREEMENT-1");
    expect(wrongAgreementRole.status).toBe(403);
    expect(badAgreement.status).toBe(400);
    expect((await reviewer.get("/api/v1/contractors?q=TEST")).body.data).toHaveLength(1);

    const changedContractor = await admin
      .patch(`/api/v1/contractors/${contractorId}`)
      .set(csrf)
      .send({ phone: "555-UPDATED", name: "TEST Contractor Updated" });
    const wrongContractorPatchRole = await reviewer
      .patch(`/api/v1/contractors/${contractorId}`)
      .set(csrf)
      .send({ name: "TEST denied" });
    const badContractorPatch = await admin
      .patch(`/api/v1/contractors/${contractorId}`)
      .set(csrf)
      .send({});
    expect(changedContractor.status).toBe(200);
    expect(changedContractor.body.data.phone).toBe("555-UPDATED");
    expect(wrongContractorPatchRole.status).toBe(403);
    expect(badContractorPatch.status).toBe(400);

    const officerInput = {
      userId: (await User.findOne({ role: "REVIEWER" })).id,
      name: "TEST Officer",
      designation: "TEST AE",
      phone: "555-001",
      from: "2026-01-01",
      to: "2026-12-31",
    };
    const officers = await admin
      .post("/api/v1/works/TEST-ROAD-001/officers")
      .set(csrf)
      .send(officerInput);
    const wrongOfficerRole = await reviewer
      .post("/api/v1/works/TEST-ROAD-001/officers")
      .set(csrf)
      .send(officerInput);
    const badOfficer = await admin
      .post("/api/v1/works/TEST-ROAD-001/officers")
      .set(csrf)
      .send({ ...officerInput, to: "2025-01-01" });
    expect(officers.status).toBe(201);
    expect(officers.body.data).toHaveLength(1);
    expect(wrongOfficerRole.status).toBe(403);
    expect(badOfficer.status).toBe(400);

    const extensionInput = {
      newDate: "2027-01-01",
      approvedBy: "TEST EE",
      orderRef: "TEST-ORDER-1",
      reason: "TEST monsoon delay",
    };
    const extensions = await admin
      .post("/api/v1/works/TEST-ROAD-001/extensions")
      .set(csrf)
      .send(extensionInput);
    const wrongExtensionRole = await reviewer
      .post("/api/v1/works/TEST-ROAD-001/extensions")
      .set(csrf)
      .send(extensionInput);
    const badExtension = await admin
      .post("/api/v1/works/TEST-ROAD-001/extensions")
      .set(csrf)
      .send({ ...extensionInput, orderRef: "" });
    expect(extensions.status).toBe(201);
    expect(extensions.body.data).toHaveLength(1);
    expect(wrongExtensionRole.status).toBe(403);
    expect(badExtension.status).toBe(400);

    const history = await reviewer.get("/api/v1/works/TEST-ROAD-001/history");
    const wrongHistoryRole = await engineer.get("/api/v1/works/TEST-ROAD-001/history");
    const badHistoryInput = await reviewer.get("/api/v1/works/TEST-ROAD-001/history?unexpected=true");
    expect(history.status).toBe(200);
    expect(history.body.data.map((item) => item.type)).toEqual(expect.arrayContaining([
      "WORK_UPDATED",
      "SANCTION_UPDATED",
      "AGREEMENT_CREATED",
      "OFFICER_ASSIGNED",
      "EXTENSION_ADDED",
    ]));
    expect(wrongHistoryRole.status).toBe(403);
    expect(badHistoryInput.status).toBe(400);
    expect(await AuditLog.countDocuments({ entity: "Work", entityId: "TEST-ROAD-001" })).toBeGreaterThanOrEqual(5);
    expect(await Agreement.countDocuments({ workAppId: "TEST-ROAD-001" })).toBe(1);
    expect(await OfficerAssignment.countDocuments({ workAppId: "TEST-ROAD-001" })).toBe(1);
    expect(await Extension.countDocuments({ workAppId: "TEST-ROAD-001" })).toBe(1);
  });

  it("tracks certified bills, payments and uncertified claims separately", async () => {
    await createTestUser("ADMIN");
    await createTestUser("REVIEWER");
    const admin = await loginAs("ADMIN");
    const reviewer = await loginAs("REVIEWER");
    await importTestData(admin);
    await addTestWork("TEST-MONEY-WORK");

    const billInput = {
      billNo: "TEST-BILL-1",
      netPassed: 1000,
      desk: "TEST Treasury",
      date: "2026-06-01",
    };
    const billResponse = await admin
      .post("/api/v1/works/TEST-MONEY-WORK/bills")
      .set(csrf)
      .send(billInput);
    const wrongBillRole = await reviewer
      .post("/api/v1/works/TEST-MONEY-WORK/bills")
      .set(csrf)
      .send(billInput);
    const badBill = await admin
      .post("/api/v1/works/TEST-MONEY-WORK/bills")
      .set(csrf)
      .send({ ...billInput, netPassed: 1.5 });
    expect(billResponse.status).toBe(201);
    expect(billResponse.body.data).toMatchObject({
      billNo: "TEST-BILL-1",
      netPassed: 1000,
      paid: 0,
      pendingCertified: 1000,
    });
    expect(wrongBillRole.status).toBe(403);
    expect(badBill.status).toBe(400);

    const billId = billResponse.body.data.id;
    const patchedBill = await admin
      .patch(`/api/v1/bills/${billId}`)
      .set(csrf)
      .send({ desk: "TEST District Office", note: "TEST desk transfer" });
    const wrongBillPatchRole = await reviewer
      .patch(`/api/v1/bills/${billId}`)
      .set(csrf)
      .send({ desk: "TEST denied", note: "TEST" });
    const badBillPatch = await admin
      .patch(`/api/v1/bills/${billId}`)
      .set(csrf)
      .send({ desk: "TEST missing note" });
    expect(patchedBill.status).toBe(200);
    expect(patchedBill.body.data.history).toHaveLength(2);
    expect(patchedBill.body.data.desk).toBe("TEST District Office");
    expect(wrongBillPatchRole.status).toBe(403);
    expect(badBillPatch.status).toBe(400);

    const paymentInput = { amount: 600, date: "2026-07-01", reference: "TEST-PAY-1" };
    const payment = await admin
      .post(`/api/v1/bills/${billId}/payments`)
      .set(csrf)
      .send(paymentInput);
    const overpayment = await admin
      .post(`/api/v1/bills/${billId}/payments`)
      .set(csrf)
      .send({ amount: 401, date: "2026-07-02", reference: "TEST-PAY-2" });
    const badPayment = await admin
      .post(`/api/v1/bills/${billId}/payments`)
      .set(csrf)
      .send({ ...paymentInput, amount: 0 });
    const wrongPaymentRole = await reviewer
      .post(`/api/v1/bills/${billId}/payments`)
      .set(csrf)
      .send(paymentInput);
    expect(payment.status).toBe(201);
    expect(payment.body.data).toMatchObject({ paid: 600, pendingCertified: 400 });
    expect(payment.body.data.history).toHaveLength(3);
    expect(overpayment.status).toBe(409);
    expect(badPayment.status).toBe(400);
    expect(wrongPaymentRole.status).toBe(403);

    const claimInput = { amount: 350, description: "TEST uncertified work", date: "2026-08-01" };
    const claim = await admin
      .post("/api/v1/works/TEST-MONEY-WORK/claims")
      .set(csrf)
      .send(claimInput);
    const badClaim = await admin
      .post("/api/v1/works/TEST-MONEY-WORK/claims")
      .set(csrf)
      .send({ ...claimInput, amount: -1 });
    const wrongClaimRole = await reviewer
      .post("/api/v1/works/TEST-MONEY-WORK/claims")
      .set(csrf)
      .send(claimInput);
    const work = await admin.get("/api/v1/works/TEST-MONEY-WORK");
    expect(claim.status).toBe(201);
    expect(claim.body.data.status).toBe("UNCERTIFIED");
    expect(badClaim.status).toBe(400);
    expect(wrongClaimRole.status).toBe(403);
    expect(work.body.data.uncertifiedClaims).toHaveLength(1);
    expect(work.body.data.bills[0].pendingCertified).toBe(400);
    expect(await Payment.countDocuments({ billId })).toBe(1);

    await WorkHabitation.create([
      { workAppId: "TEST-MONEY-WORK", habitationAppId: "TEST-HAB-001" },
      { workAppId: "TEST-MONEY-WORK", habitationAppId: "TEST-HAB-002" },
    ]);
    const linkedWork = await admin.get("/api/v1/works/TEST-MONEY-WORK");
    expect(linkedWork.body.data.estimateCost).toBe(250000);
  });

  it("records file-backed handovers and completes only after a document exists", async () => {
    await createTestUser("ADMIN");
    await createTestUser("REVIEWER");
    const admin = await loginAs("ADMIN");
    const reviewer = await loginAs("REVIEWER");
    await importTestData(admin);
    vi.spyOn(objectStorage, "uploadPrivateObject").mockResolvedValue();
    vi.spyOn(objectStorage, "deletePrivateObject").mockResolvedValue();

    const patched = await admin
      .patch("/api/v1/works/TEST-ROAD-001")
      .set(csrf)
      .send({ progress: 100, reason: "TEST completion" });
    expect(patched.body.data.status).toBe("COMPLETED_HANDOVER_PENDING");
    const missingFile = await admin
      .post("/api/v1/works/TEST-ROAD-001/handover")
      .set(csrf)
      .field("date", "2026-12-31")
      .field("takenOverBy", "TEST Panchayat");
    const wrongRole = await reviewer
      .post("/api/v1/works/TEST-ROAD-001/handover")
      .set(csrf)
      .field("date", "2026-12-31")
      .field("takenOverBy", "TEST Panchayat")
      .attach("document", testPdf, { filename: "TEST.pdf", contentType: "application/pdf" });
    const badInput = await admin
      .post("/api/v1/works/TEST-ROAD-001/handover")
      .set(csrf)
      .field("date", "not-a-date")
      .field("takenOverBy", "TEST Panchayat")
      .attach("document", testPdf, { filename: "TEST.pdf", contentType: "application/pdf" });
    const handover = await admin
      .post("/api/v1/works/TEST-ROAD-001/handover")
      .set(csrf)
      .field("date", "2026-12-31")
      .field("takenOverBy", "TEST Panchayat")
      .attach("document", testPdf, { filename: "TEST-handover.pdf", contentType: "application/pdf" });

    expect(missingFile.status).toBe(400);
    expect(wrongRole.status).toBe(403);
    expect(badInput.status).toBe(400);
    expect(handover.status).toBe(201);
    expect(handover.body.data.document.contentType).toBe("application/pdf");
    expect(await Handover.countDocuments({ workAppId: "TEST-ROAD-001" })).toBe(1);
    expect(await Document.countDocuments({ workAppId: "TEST-ROAD-001" })).toBe(1);
    const detail = await admin.get("/api/v1/works/TEST-ROAD-001");
    expect(detail.body.data.status).toBe("HANDED_OVER");
    expect(detail.body.data.handover.document.id).toBe(handover.body.data.document.id);
  });

  it("creates and closes actions with proof, serves signed URLs and scopes action access", async () => {
    await createTestUser("ADMIN");
    await createTestUser("ENGINEER");
    await createTestUser("REVIEWER");
    const admin = await loginAs("ADMIN");
    const engineer = await loginAs("ENGINEER");
    await importTestData(admin);
    vi.spyOn(objectStorage, "uploadPrivateObject").mockResolvedValue();
    vi.spyOn(objectStorage, "deletePrivateObject").mockResolvedValue();
    vi.spyOn(objectStorage, "signPrivateObjectUrl").mockResolvedValue("https://storage.invalid/TEST-signed");

    const actionInput = {
      bottleneck: "TEST pending material",
      ownerId: (await User.findOne({ role: "REVIEWER" })).id,
      dueDate: "2026-12-30",
      note: "TEST track delivery",
    };
    const action = await admin
      .post("/api/v1/works/TEST-ROAD-001/actions")
      .set(csrf)
      .send(actionInput);
    const wrongActionRole = await engineer
      .post("/api/v1/works/TEST-ROAD-001/actions")
      .set(csrf)
      .send(actionInput);
    const badAction = await admin
      .post("/api/v1/works/TEST-ROAD-001/actions")
      .set(csrf)
      .send({ ...actionInput, ownerId: "bad-id" });
    const openActions = await admin.get("/api/v1/actions?status=OPEN&overdue=true");
    const badActionFilter = await admin.get("/api/v1/actions?status=UNKNOWN");
    const contradictoryActionFilter = await admin.get("/api/v1/actions?status=CLOSED&overdue=true");
    const wrongActionListRole = await engineer.get("/api/v1/actions");
    const actionId = action.body.data.id;
    const noProof = await admin
      .post(`/api/v1/actions/${actionId}/close`)
      .set(csrf)
      .field("note", "TEST work completed");
    const wrongCloseRole = await engineer
      .post(`/api/v1/actions/${actionId}/close`)
      .set(csrf)
      .field("note", "TEST work completed")
      .attach("proof", testPdf, { filename: "TEST-proof.pdf", contentType: "application/pdf" });
    const closeBadInput = await admin
      .post(`/api/v1/actions/${actionId}/close`)
      .set(csrf)
      .field("note", "")
      .attach("proof", testPdf, { filename: "TEST-proof.pdf", contentType: "application/pdf" });
    const closed = await admin
      .post(`/api/v1/actions/${actionId}/close`)
      .set(csrf)
      .field("note", "TEST delivery confirmed")
      .attach("proof", testPdf, { filename: "TEST-proof.pdf", contentType: "application/pdf" });
    const documentUrl = await admin.get(`/api/v1/documents/${closed.body.data.proof}/url`);
    const wrongDocumentRole = await engineer.get(`/api/v1/documents/${closed.body.data.proof}/url`);
    const badDocumentId = await admin.get("/api/v1/documents/not-an-id/url");

    expect(action.status).toBe(201);
    expect(action.body.data.status).toBe("OPEN");
    expect(wrongActionRole.status).toBe(403);
    expect(badAction.status).toBe(400);
    expect(openActions.status).toBe(200);
    expect(openActions.body.data).toHaveLength(1);
    expect(badActionFilter.status).toBe(400);
    expect(contradictoryActionFilter.status).toBe(400);
    expect(wrongActionListRole.status).toBe(403);
    expect(noProof.status).toBe(400);
    expect(wrongCloseRole.status).toBe(403);
    expect(closeBadInput.status).toBe(400);
    expect(closed.status).toBe(200);
    expect(closed.body.data.status).toBe("CLOSED");
    expect(documentUrl.status).toBe(200);
    expect(documentUrl.body.data.url).toContain("TEST-signed");
    expect(documentUrl.body.data.expiresAt).toBeTruthy();
    expect(wrongDocumentRole.status).toBe(403);
    expect(badDocumentId.status).toBe(400);
    expect(await AuditLog.countDocuments({ entity: "Work", entityId: "TEST-ROAD-001" })).toBe(2);
  });

  it("scopes damage records and records repair verification only against that work's report photo", async () => {
    const adminUser = await createTestUser("ADMIN");
    await createTestUser("ENGINEER");
    await createTestUser("REVIEWER");
    const admin = await loginAs("ADMIN");
    const engineer = await loginAs("ENGINEER");
    const reviewer = await loginAs("REVIEWER");
    await importTestData(admin);
    const owner = await User.findOne({ role: "REVIEWER" });

    const damageInput = {
      workAppId: "TEST-ROAD-001",
      stretch: "TEST chainage 1-2",
      passability: "restricted",
      ownerId: owner.id,
      deadline: "2027-01-10",
      note: "TEST culvert washout",
    };
    const created = await admin.post("/api/v1/damage-records").set(csrf).send(damageInput);
    const badCreate = await admin.post("/api/v1/damage-records").set(csrf).send({
      ...damageInput,
      deadline: "invalid",
    });
    const engineerOutOfScope = await engineer.post("/api/v1/damage-records").set(csrf).send(damageInput);
    const listed = await reviewer.get("/api/v1/damage-records?mandal=Paderu&status=OPEN");
    const badList = await reviewer.get("/api/v1/damage-records?status=unknown");
    const unauthenticatedList = await request(app).get("/api/v1/damage-records");
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe("OPEN");
    expect(badCreate.status).toBe(400);
    expect(engineerOutOfScope.status).toBe(404);
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(1);
    expect(badList.status).toBe(400);
    expect(unauthenticatedList.status).toBe(401);

    const id = created.body.data.id;
    const patch = await admin
      .patch(`/api/v1/damage-records/${id}`)
      .set(csrf)
      .send({ passability: "closed", reason: "TEST road now blocked" });
    const wrongPatchRole = await engineer
      .patch(`/api/v1/damage-records/${id}`)
      .set(csrf)
      .send({ passability: "open", reason: "TEST" });
    const badPatch = await admin
      .patch(`/api/v1/damage-records/${id}`)
      .set(csrf)
      .send({ passability: "open" });
    expect(patch.status).toBe(200);
    expect(patch.body.data.passability).toBe("closed");
    expect(wrongPatchRole.status).toBe(403);
    expect(badPatch.status).toBe(400);

    const photo = await Photo.create({
      clientPhotoId: "TEST-REPAIR-PHOTO",
      sha256: "a".repeat(64),
      viewpoint: "TEST road repair",
      capturedAt: new Date("2026-12-30T00:00:00.000Z"),
      gps: {
        lat: 18.08,
        lng: 82.56,
        accuracyM: 5,
        location: { type: "Point", coordinates: [82.56, 18.08] },
      },
      storageKey: "TEST/private-photo",
    });
    await WeeklyReport.create({
      clientReportId: "TEST-REPAIR-REPORT",
      workAppId: "TEST-ROAD-001",
      capturedAt: new Date("2026-12-30T00:00:00.000Z"),
      engineer: owner._id,
      photos: [photo._id],
    });
    const repairInput = { photoId: photo.id, note: "TEST repair verified on site" };
    const wrongRepairRole = await admin
      .post(`/api/v1/damage-records/${id}/verify-repair`)
      .set(csrf)
      .send(repairInput);
    const badRepair = await reviewer
      .post(`/api/v1/damage-records/${id}/verify-repair`)
      .set(csrf)
      .send({ photoId: "bad-id", note: "TEST invalid" });
    const repaired = await reviewer
      .post(`/api/v1/damage-records/${id}/verify-repair`)
      .set(csrf)
      .send(repairInput);
    expect(wrongRepairRole.status).toBe(403);
    expect(badRepair.status).toBe(400);
    expect(repaired.status).toBe(200);
    expect(repaired.body.data.status).toBe("REPAIRED");
    expect(repaired.body.data.verifiedRepair.photoId).toBe(photo.id);
    expect(await AuditLog.countDocuments({ entity: "Work", entityId: "TEST-ROAD-001" })).toBe(3);
    expect(adminUser.role).toBe("ADMIN");
  });
});
