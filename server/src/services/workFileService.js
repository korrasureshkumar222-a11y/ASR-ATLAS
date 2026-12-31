import { createHash, randomUUID } from "node:crypto";
import { Action } from "../models/Action.js";
import { Agreement } from "../models/Agreement.js";
import { AuditLog } from "../models/AuditLog.js";
import { Bill } from "../models/Bill.js";
import { Contractor } from "../models/Contractor.js";
import { DamageRecord } from "../models/DamageRecord.js";
import { Document } from "../models/Document.js";
import { Extension } from "../models/Extension.js";
import { Handover } from "../models/Handover.js";
import { OfficerAssignment } from "../models/OfficerAssignment.js";
import { Payment } from "../models/Payment.js";
import { Photo } from "../models/Photo.js";
import { User } from "../models/User.js";
import { WeeklyReport } from "../models/WeeklyReport.js";
import { Work } from "../models/Work.js";
import { WorkHabitation } from "../models/WorkHabitation.js";
import { logger } from "../config/logger.js";
import { objectStorage } from "../config/objectStorage.js";
import { AppError } from "../utils/AppError.js";
import { appendAudit, withTransaction } from "../utils/transactions.js";
import { completionStatus, pendingCertified } from "../utils/workStatus.js";
import { sumUniqueWorkCosts } from "../utils/workCost.js";
import { buildWorkFilter } from "./workFilterService.js";

const WORK_SUMMARY_FIELDS = [
  "appId", "assetType", "name", "type", "sourceId", "mandal", "gp", "habitation",
  "department", "status", "grant", "estimateCost", "needsCheck", "progress", "lastReportAt",
];
const FILE_SIGNATURES = {
  "application/pdf": (buffer) => buffer.subarray(0, 5).toString() === "%PDF-",
  "image/jpeg": (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
  "image/png": (buffer) => buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
};

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toId(value) {
  return value ? value.toString() : null;
}

function serializeWorkSummary(work) {
  return Object.fromEntries(WORK_SUMMARY_FIELDS.map((field) => [field, work[field] ?? null]));
}

function serializeDocument(document) {
  return document ? {
    id: toId(document._id),
    originalName: document.originalName,
    contentType: document.contentType,
    size: document.size,
    createdAt: document.createdAt,
  } : null;
}

function serializePayment(payment) {
  return {
    id: toId(payment._id),
    amount: payment.amount,
    date: payment.date,
    reference: payment.reference,
  };
}

function serializeBill(bill, payments) {
  const paid = payments.reduce((total, payment) => total + payment.amount, 0);
  return {
    id: toId(bill._id),
    billNo: bill.billNo,
    netPassed: bill.netPassed,
    paid,
    pendingCertified: pendingCertified(bill.netPassed, paid),
    desk: bill.desk,
    date: bill.date,
    payments: payments.map(serializePayment),
    history: bill.history ?? [],
  };
}

function serializeAction(action, owner = null) {
  return {
    id: toId(action._id),
    workAppId: action.workAppId,
    bottleneck: action.bottleneck,
    ownerId: toId(action.ownerId),
    owner: owner ? { id: toId(owner._id), name: owner.name } : null,
    dueDate: action.dueDate,
    note: action.note,
    status: action.status,
    closedAt: action.closedAt,
    closureNote: action.closureNote,
    proof: toId(action.proof),
  };
}

function serializeDamage(record) {
  return {
    id: toId(record._id),
    workAppId: record.workAppId,
    stretch: record.stretch,
    location: record.location ?? null,
    passability: record.passability,
    ownerId: toId(record.ownerId),
    deadline: record.deadline,
    note: record.note,
    status: record.status,
    verifiedRepair: record.verifiedRepair ?? null,
  };
}

async function findScopedWork(appId, user, session = null) {
  const scope = await buildWorkFilter({}, user);
  let query = Work.findOne({ $and: [scope, { appId }] });
  if (session) query = query.session(session);
  const work = await query;
  if (!work) {
    throw new AppError(404, "NOT_FOUND", "Work not found");
  }
  return work;
}

async function findScopedDamage(id, user, session = null) {
  let query = DamageRecord.findById(id);
  if (session) query = query.session(session);
  const record = await query;
  if (!record) throw new AppError(404, "NOT_FOUND", "Damage record not found");
  await findScopedWork(record.workAppId, user, session);
  return record;
}

async function requireActiveUser(id, message = "User not found") {
  const user = await User.findOne({ _id: id, active: true }).select("name role mandals department");
  if (!user) throw new AppError(404, "NOT_FOUND", message);
  return user;
}

async function auditWork(session, user, work, action, summary, changes = {}) {
  return appendAudit(session, user, {
    entity: "Work",
    entityId: work.appId,
    action,
    changes: { summary, ...changes },
    mandal: work.mandal,
    department: work.department,
  });
}

async function auditRecord(session, user, entity, entityId, action, changes) {
  return appendAudit(session, user, { entity, entityId, action, changes });
}

function validateFile(file) {
  if (!file?.buffer || !FILE_SIGNATURES[file.mimetype]?.(file.buffer)) {
    throw new AppError(400, "VALIDATION_ERROR", "File content does not match its PDF, JPEG, or PNG type");
  }
}

async function removeUploadedObject(storageKey) {
  try {
    await objectStorage.deletePrivateObject(storageKey);
  } catch (error) {
    logger.error({
      code: "OBJECT_STORAGE_CLEANUP_FAILED",
      errorType: error?.name ?? "Error",
    }, "Could not remove an unreferenced private upload");
  }
}

async function scopedWorkAppIds(user, query = {}) {
  const filter = await buildWorkFilter(query, user);
  return Work.find(filter).distinct("appId");
}

export async function getWorkDetail(appId, user) {
  const work = await findScopedWork(appId, user);
  const [agreement, officers, bills, extensions, handover, actions, links] = await Promise.all([
    work.agreement ? Agreement.findById(work.agreement).lean() : null,
    OfficerAssignment.find({ workAppId: appId }).sort({ from: 1, _id: 1 }).lean(),
    Bill.find({ workAppId: appId }).sort({ date: 1, _id: 1 }).lean(),
    Extension.find({ workAppId: appId }).sort({ newDate: 1, _id: 1 }).lean(),
    Handover.findOne({ workAppId: appId }).lean(),
    Action.find({ workAppId: appId }).sort({ createdAt: 1, _id: 1 }).lean(),
    WorkHabitation.find({ workAppId: appId }).select("habitationAppId").lean(),
  ]);
  const contractorId = work.contractor ?? agreement?.contractorId;
  const [contractor, paymentRows, owners, handoverDocument] = await Promise.all([
    contractorId ? Contractor.findById(contractorId).lean() : null,
    bills.length
      ? Payment.find({ billId: { $in: bills.map((bill) => bill._id) } }).sort({ date: 1, _id: 1 }).lean()
      : [],
    actions.length
      ? User.find({ _id: { $in: actions.map((action) => action.ownerId) } }).select("name").lean()
      : [],
    handover?.documentId ? Document.findById(handover.documentId).lean() : null,
  ]);
  const ownerById = new Map(owners.map((owner) => [owner._id.toString(), owner]));
  const paymentsByBill = new Map();
  for (const payment of paymentRows) {
    const key = payment.billId.toString();
    const group = paymentsByBill.get(key) ?? [];
    group.push(payment);
    paymentsByBill.set(key, group);
  }
  const uniqueLinks = [...new Set([
    ...(work.linkedHabitations ?? []),
    work.habitationAppId,
    ...links.map((link) => link.habitationAppId),
  ].filter(Boolean))];
  return {
    ...serializeWorkSummary(work),
    sourceStatus: work.sourceStatus ?? null,
    fieldNotes: work.fieldNotes ?? null,
    location: work.location ?? null,
    lengthKm: work.lengthKm ?? null,
    duplicateLine: work.duplicateLine ?? false,
    estimateCost: sumUniqueWorkCosts([work]),
    linkedHabitations: uniqueLinks,
    sanction: work.sanction ?? null,
    agreement: agreement ? {
      id: toId(agreement._id),
      number: agreement.number,
      value: agreement.value,
      date: agreement.date,
      contractorId: toId(agreement.contractorId),
    } : null,
    contractor: contractor ? {
      id: toId(contractor._id),
      name: contractor.name,
      phone: contractor.phone ?? null,
      registrationNo: contractor.registrationNo ?? null,
    } : null,
    officers: officers.map((officer) => ({
      name: officer.name,
      designation: officer.designation,
      phone: officer.phone ?? null,
      from: officer.from,
      to: officer.to ?? null,
    })),
    targetDate: work.targetDate ?? null,
    extensionDate: extensions.at(-1)?.newDate ?? work.extensionDate ?? null,
    bills: bills.map((bill) => serializeBill(
      bill,
      paymentsByBill.get(bill._id.toString()) ?? [],
    )),
    uncertifiedClaims: work.uncertifiedClaims ?? [],
    bottleneck: work.bottleneck ?? null,
    actions: actions.map((action) => serializeAction(action, ownerById.get(action.ownerId.toString()))),
    handover: handover ? {
      id: toId(handover._id),
      date: handover.date,
      takenOverBy: handover.takenOverBy,
      document: serializeDocument(handoverDocument),
    } : null,
  };
}

export async function updateWork(appId, input, user) {
  const fields = ["grant", "estimateCost", "expenditure", "needsCheck", "progress", "targetDate", "bottleneck"];
  return withTransaction(async (session) => {
    const work = await findScopedWork(appId, user, session);
    const changes = {};
    const oldStatus = work.status;
    for (const field of fields) {
      if (Object.hasOwn(input, field) && input[field] !== work[field]) {
        changes[field] = { oldValue: work[field] ?? null, newValue: input[field] };
        work[field] = input[field];
      }
    }
    if (!Object.keys(changes).length) {
      throw new AppError(400, "VALIDATION_ERROR", "At least one Work field must change");
    }
    if (Object.hasOwn(changes, "progress")) {
      if (work.handover && input.progress !== 100) {
        throw new AppError(409, "CONFLICT", "Progress cannot be lowered after handover");
      }
      if (input.progress === 100) {
        if (!["COMPLETED_HANDOVER_PENDING", "HANDED_OVER"].includes(work.status)) {
          work.completionPriorStatus = work.status;
        }
        const handoverExists = await Handover.exists({
          workAppId: appId,
          documentId: { $ne: null },
        }).session(session);
        work.status = completionStatus(input.progress, Boolean(handoverExists));
      } else if (work.status === "COMPLETED_HANDOVER_PENDING") {
        work.status = work.completionPriorStatus ?? "IN_PROGRESS";
        work.completionPriorStatus = null;
      }
    }
    if (oldStatus !== work.status) {
      changes.status = { oldValue: oldStatus, newValue: work.status };
    }
    await work.save({ session });
    await auditWork(session, user, work, "WORK_UPDATED", input.reason, { fields: changes });
    return work.appId;
  }).then(() => getWorkDetail(appId, user));
}

export async function getWorkHistory(appId, user) {
  await findScopedWork(appId, user);
  const rows = await AuditLog.find({ entity: "Work", entityId: appId })
    .sort({ at: 1, _id: 1 })
    .populate("by", "name")
    .lean();
  return rows.map((row) => ({
    type: row.action,
    at: row.at,
    by: row.by?.name ?? toId(row.by),
    summary: row.changes?.summary ?? row.action,
  }));
}

export async function putSanction(appId, input, user) {
  await withTransaction(async (session) => {
    const work = await findScopedWork(appId, user, session);
    const oldSanction = work.sanction ?? null;
    work.sanction = {
      reference: input.reference,
      date: input.date,
      grant: input.grant,
      amount: input.amount,
      startDate: input.startDate,
      targetDate: input.targetDate,
    };
    work.grant = input.grant;
    work.targetDate = input.targetDate;
    await work.save({ session });
    await auditWork(session, user, work, "SANCTION_UPDATED", "Sanction recorded", {
      oldSanction,
      sanction: work.sanction,
    });
  });
  return getWorkDetail(appId, user);
}

export async function createAgreement(appId, input, user) {
  await withTransaction(async (session) => {
    const work = await findScopedWork(appId, user, session);
    if (input.contractorId) await requireActiveUserOrContractor(input.contractorId);
    const [agreement] = await Agreement.create([{
      workAppId: appId,
      number: input.number,
      value: input.value,
      date: input.date,
      contractorId: input.contractorId ?? null,
    }], { session });
    work.agreement = agreement._id;
    work.contractor = input.contractorId ?? null;
    await work.save({ session });
    await auditWork(session, user, work, "AGREEMENT_CREATED", "Agreement recorded", {
      agreementId: agreement._id.toString(),
      number: agreement.number,
      value: agreement.value,
    });
  });
  return getWorkDetail(appId, user);
}

async function requireActiveUserOrContractor(id) {
  const contractor = await Contractor.findById(id).select("_id");
  if (!contractor) throw new AppError(404, "NOT_FOUND", "Contractor not found");
}

export async function listContractors({ q }, user) {
  const workIds = await scopedWorkAppIds(user);
  const [directIds, agreements] = await Promise.all([
    Work.find({ appId: { $in: workIds } }).distinct("contractor"),
    Agreement.find({ workAppId: { $in: workIds } }).distinct("contractorId"),
  ]);
  const ids = [...new Set([...directIds, ...agreements].filter(Boolean).map(String))];
  const filter = user.role === "ADMIN" || user.role === "DISTRICT_OFFICER"
    ? {}
    : { _id: { $in: ids } };
  if (q) filter.name = { $regex: escapeRegex(q), $options: "i" };
  const rows = await Contractor.find(filter).sort({ name: 1 }).lean();
  return rows.map((item) => ({
    id: toId(item._id),
    name: item.name,
    phone: item.phone ?? null,
    registrationNo: item.registrationNo ?? null,
  }));
}

export async function createContractor(input, user) {
  return withTransaction(async (session) => {
    const [contractor] = await Contractor.create([input], { session });
    await auditRecord(session, user, "Contractor", contractor._id.toString(), "CONTRACTOR_CREATED", {
      summary: "Contractor created",
      name: contractor.name,
    });
    return {
      id: toId(contractor._id),
      name: contractor.name,
      phone: contractor.phone ?? null,
      registrationNo: contractor.registrationNo ?? null,
    };
  });
}

export async function updateContractor(id, input, user) {
  return withTransaction(async (session) => {
    const contractor = await Contractor.findById(id).session(session);
    if (!contractor) throw new AppError(404, "NOT_FOUND", "Contractor not found");
    const changes = {};
    for (const field of ["name", "phone"]) {
      if (Object.hasOwn(input, field) && input[field] !== contractor[field]) {
        changes[field] = { oldValue: contractor[field] ?? null, newValue: input[field] };
        contractor[field] = input[field];
      }
    }
    if (!Object.keys(changes).length) {
      throw new AppError(400, "VALIDATION_ERROR", "At least one contractor field must change");
    }
    await contractor.save({ session });
    await auditRecord(session, user, "Contractor", id, "CONTRACTOR_UPDATED", {
      summary: "Contractor updated",
      fields: changes,
    });
    return {
      id: toId(contractor._id),
      name: contractor.name,
      phone: contractor.phone ?? null,
      registrationNo: contractor.registrationNo ?? null,
    };
  });
}

export async function addOfficerAssignment(appId, input, user) {
  await withTransaction(async (session) => {
    const work = await findScopedWork(appId, user, session);
    if (input.userId) await requireActiveUser(input.userId);
    const [officer] = await OfficerAssignment.create([{
      workAppId: appId,
      ...input,
      phone: input.phone ?? null,
      to: input.to ?? null,
    }], { session });
    await auditWork(session, user, work, "OFFICER_ASSIGNED", "Officer assignment added", {
      officerAssignmentId: officer._id.toString(),
      name: officer.name,
      designation: officer.designation,
      from: officer.from,
      to: officer.to,
    });
  });
  const rows = await OfficerAssignment.find({ workAppId: appId }).sort({ from: 1, _id: 1 }).lean();
  return rows.map((officer) => ({
    name: officer.name,
    designation: officer.designation,
    phone: officer.phone ?? null,
    from: officer.from,
    to: officer.to ?? null,
  }));
}

export async function addExtension(appId, input, user) {
  await withTransaction(async (session) => {
    const work = await findScopedWork(appId, user, session);
    const [extension] = await Extension.create([{
      workAppId: appId,
      ...input,
    }], { session });
    if (!work.extensionDate || input.newDate > work.extensionDate) {
      work.extensionDate = input.newDate;
    }
    await work.save({ session });
    await auditWork(session, user, work, "EXTENSION_ADDED", "Target date extension added", {
      extensionId: extension._id.toString(),
      newDate: extension.newDate,
      orderRef: extension.orderRef,
      reason: extension.reason,
    });
  });
  const rows = await Extension.find({ workAppId: appId }).sort({ newDate: 1, _id: 1 }).lean();
  return rows.map((extension) => ({
    id: toId(extension._id),
    newDate: extension.newDate,
    approvedBy: extension.approvedBy,
    orderRef: extension.orderRef,
    reason: extension.reason,
  }));
}

export async function createBill(appId, input, user) {
  const billId = await withTransaction(async (session) => {
    const work = await findScopedWork(appId, user, session);
    const [bill] = await Bill.create([{
      workAppId: appId,
      ...input,
      history: [{
        type: "CREATED",
        at: new Date(),
        by: user._id,
        desk: input.desk,
        note: "Bill created",
      }],
    }], { session });
    work.bills.push(bill._id);
    await work.save({ session });
    await auditWork(session, user, work, "BILL_CREATED", "Certified bill recorded", {
      billId: bill._id.toString(),
      billNo: bill.billNo,
      netPassed: bill.netPassed,
    });
    return bill._id;
  });
  return getBill(billId, user);
}

async function findScopedBill(id, user, session = null) {
  let query = Bill.findById(id);
  if (session) query = query.session(session);
  const bill = await query;
  if (!bill) throw new AppError(404, "NOT_FOUND", "Bill not found");
  await findScopedWork(bill.workAppId, user, session);
  return bill;
}

async function getBill(id, user) {
  const bill = await findScopedBill(id, user);
  const payments = await Payment.find({ billId: bill._id }).sort({ date: 1, _id: 1 }).lean();
  return serializeBill(bill.toObject ? bill.toObject() : bill, payments);
}

export async function updateBill(id, input, user) {
  await withTransaction(async (session) => {
    const bill = await findScopedBill(id, user, session);
    const work = await findScopedWork(bill.workAppId, user, session);
    const previousDesk = bill.desk;
    bill.desk = input.desk;
    bill.history.push({
      type: "DESK_UPDATED",
      at: new Date(),
      by: user._id,
      oldDesk: previousDesk,
      desk: input.desk,
      note: input.note,
    });
    await bill.save({ session });
    await auditWork(session, user, work, "BILL_DESK_UPDATED", input.note, {
      billId: bill._id.toString(),
      oldDesk: previousDesk,
      desk: input.desk,
    });
  });
  return getBill(id, user);
}

export async function createPayment(id, input, user) {
  await withTransaction(async (session) => {
    const bill = await findScopedBill(id, user, session);
    const work = await findScopedWork(bill.workAppId, user, session);
    const paidRows = await Payment.find({ billId: bill._id }).session(session).lean();
    const paid = paidRows.reduce((total, payment) => total + payment.amount, 0);
    if (input.amount > bill.netPassed - paid) {
      throw new AppError(409, "CONFLICT", "Payment would exceed the certified bill amount");
    }
    const [payment] = await Payment.create([{
      billId: bill._id,
      amount: input.amount,
      date: input.date,
      reference: input.reference,
    }], { session });
    bill.history.push({
      type: "PAYMENT_RECORDED",
      at: new Date(),
      by: user._id,
      paymentId: payment._id,
      amount: payment.amount,
      date: payment.date,
      reference: payment.reference,
    });
    await bill.save({ session });
    await auditWork(session, user, work, "PAYMENT_RECORDED", "Payment recorded against certified bill", {
      billId: bill._id.toString(),
      paymentId: payment._id.toString(),
      amount: payment.amount,
      reference: payment.reference,
    });
  });
  return getBill(id, user);
}

export async function addClaim(appId, input, user) {
  return withTransaction(async (session) => {
    const work = await findScopedWork(appId, user, session);
    const claim = {
      id: randomUUID(),
      amount: input.amount,
      description: input.description,
      date: input.date,
      status: "UNCERTIFIED",
      by: user._id.toString(),
      at: new Date(),
    };
    work.uncertifiedClaims.push(claim);
    await work.save({ session });
    await auditWork(session, user, work, "CLAIM_ADDED", "Uncertified claim recorded", {
      claimId: claim.id,
      amount: claim.amount,
    });
    return claim;
  });
}

export async function recordHandover(appId, input, file, user) {
  if (!file) throw new AppError(400, "VALIDATION_ERROR", "Handover document is required");
  const scope = await buildWorkFilter({}, user);
  const workSnapshot = await Work.findOne({ $and: [scope, { appId }] }).lean();
  if (!workSnapshot) throw new AppError(404, "NOT_FOUND", "Work not found");
  const existing = await Handover.findOne({ workAppId: appId }).select("_id").lean();
  if (existing) throw new AppError(409, "CONFLICT", "Handover has already been recorded");
  const storageKey = `handover/${randomUUID()}`;
  validateFile(file);
  const sha256 = createHash("sha256").update(file.buffer).digest("hex");
  await objectStorage.uploadPrivateObject(storageKey, file);
  try {
    await withTransaction(async (session) => {
      const work = await findScopedWork(appId, user, session);
      if (await Handover.exists({ workAppId: appId }).session(session)) {
        throw new AppError(409, "CONFLICT", "Handover has already been recorded");
      }
      const originalName = file.originalname.split(/[\\/]/).pop().slice(0, 255);
      const [document] = await Document.create([{
        workAppId: appId,
        storageKey,
        kind: "handover",
        originalName,
        contentType: file.mimetype,
        size: file.size,
        sha256,
        uploadedBy: user._id,
      }], { session });
      const [handover] = await Handover.create([{
        workAppId: appId,
        date: input.date,
        takenOverBy: input.takenOverBy,
        documentId: document._id,
      }], { session });
      const oldStatus = work.status;
      work.handover = {
        id: handover._id,
        date: handover.date,
        takenOverBy: handover.takenOverBy,
        documentId: document._id,
      };
      if (work.progress === 100) work.status = completionStatus(work.progress, true);
      await work.save({ session });
      await auditWork(session, user, work, "HANDOVER_RECORDED", "Handover document recorded", {
        handoverId: handover._id.toString(),
        documentId: document._id.toString(),
        oldStatus,
        status: work.status,
      });
    });
  } catch (error) {
    await removeUploadedObject(storageKey);
    throw error;
  }
  const handover = await Handover.findOne({ workAppId: appId }).lean();
  const document = await Document.findById(handover.documentId).lean();
  return {
    id: toId(handover._id),
    workAppId: handover.workAppId,
    date: handover.date,
    takenOverBy: handover.takenOverBy,
    document: serializeDocument(document),
  };
}

export async function createAction(appId, input, user) {
  return withTransaction(async (session) => {
    const work = await findScopedWork(appId, user, session);
    await requireActiveUser(input.ownerId, "Action owner not found");
    const [action] = await Action.create([{
      workAppId: appId,
      ...input,
    }], { session });
    work.actions.push(action._id);
    work.bottleneck = input.bottleneck;
    await work.save({ session });
    await auditWork(session, user, work, "ACTION_CREATED", "Action created", {
      actionId: action._id.toString(),
      ownerId: action.ownerId.toString(),
      dueDate: action.dueDate,
      bottleneck: action.bottleneck,
    });
    return serializeAction(action);
  });
}

export async function listActions(query, user) {
  const workIds = await scopedWorkAppIds(user);
  const conditions = [{ workAppId: { $in: workIds } }];
  if (query.status) conditions.push({ status: query.status });
  if (query.ownerId) conditions.push({ ownerId: query.ownerId });
  if (query.overdue === true) {
    conditions.push({ status: "OPEN", dueDate: { $lt: new Date() } });
  } else if (query.overdue === false) {
    conditions.push({ $or: [{ status: "CLOSED" }, { dueDate: { $gte: new Date() } }] });
  }
  const filter = { $and: conditions };
  const actions = await Action.find(filter).sort({ dueDate: 1, _id: 1 }).lean();
  const owners = actions.length
    ? await User.find({ _id: { $in: actions.map((action) => action.ownerId) } }).select("name").lean()
    : [];
  const ownerById = new Map(owners.map((owner) => [owner._id.toString(), owner]));
  return actions.map((action) => serializeAction(action, ownerById.get(action.ownerId.toString())));
}

export async function closeAction(id, note, file, user) {
  if (!file) throw new AppError(400, "VALIDATION_ERROR", "Action proof file is required");
  const snapshot = await Action.findById(id).lean();
  if (!snapshot) throw new AppError(404, "NOT_FOUND", "Action not found");
  await findScopedWork(snapshot.workAppId, user);
  if (snapshot.status !== "OPEN") throw new AppError(409, "CONFLICT", "Action is already closed");
  const storageKey = `action-proof/${randomUUID()}`;
  validateFile(file);
  const sha256 = createHash("sha256").update(file.buffer).digest("hex");
  await objectStorage.uploadPrivateObject(storageKey, file);
  try {
    return await withTransaction(async (session) => {
      const action = await Action.findById(id).session(session);
      if (!action) throw new AppError(404, "NOT_FOUND", "Action not found");
      const work = await findScopedWork(action.workAppId, user, session);
      if (action.status !== "OPEN") throw new AppError(409, "CONFLICT", "Action is already closed");
      const originalName = file.originalname.split(/[\\/]/).pop().slice(0, 255);
      const [document] = await Document.create([{
        workAppId: work.appId,
        storageKey,
        kind: "action-proof",
        originalName,
        contentType: file.mimetype,
        size: file.size,
        sha256,
        uploadedBy: user._id,
      }], { session });
      action.status = "CLOSED";
      action.closedAt = new Date();
      action.closureNote = note;
      action.proof = document._id;
      await action.save({ session });
      await auditWork(session, user, work, "ACTION_CLOSED", "Action closed with proof", {
        actionId: action._id.toString(),
        documentId: document._id.toString(),
        note,
      });
      return serializeAction(action);
    });
  } catch (error) {
    await removeUploadedObject(storageKey);
    throw error;
  }
}

export async function getDocumentUrl(id, user) {
  const document = await Document.findById(id).lean();
  if (!document) throw new AppError(404, "NOT_FOUND", "Document not found");
  await findScopedWork(document.workAppId, user);
  const url = await objectStorage.signPrivateObjectUrl(document.storageKey);
  return {
    url,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  };
}

export async function listDamageRecords(query, user) {
  const workFilter = await buildWorkFilter(
    query.mandal ? { mandal: query.mandal } : {},
    user,
  );
  const workIds = await Work.find(workFilter).distinct("appId");
  const conditions = [{ workAppId: { $in: workIds } }];
  if (query.workAppId) conditions.push({ workAppId: query.workAppId });
  if (query.status) conditions.push({ status: query.status });
  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };
  const records = await DamageRecord.find(filter).sort({ deadline: 1, _id: 1 }).lean();
  return records.map(serializeDamage);
}

export async function createDamageRecord(input, user) {
  return withTransaction(async (session) => {
    const work = await findScopedWork(input.workAppId, user, session);
    await requireActiveUser(input.ownerId, "Damage-record owner not found");
    const [record] = await DamageRecord.create([input], { session });
    await auditWork(session, user, work, "DAMAGE_RECORDED", "Road damage recorded", {
      damageRecordId: record._id.toString(),
      stretch: record.stretch,
      passability: record.passability,
      ownerId: record.ownerId.toString(),
      deadline: record.deadline,
      note: record.note,
      status: record.status,
    });
    return serializeDamage(record);
  });
}

export async function updateDamageRecord(id, input, user) {
  return withTransaction(async (session) => {
    const record = await findScopedDamage(id, user, session);
    const work = await findScopedWork(record.workAppId, user, session);
    const fields = ["passability", "ownerId", "deadline"];
    const changes = {};
    for (const field of fields) {
      if (Object.hasOwn(input, field) && input[field] !== record[field]) {
        changes[field] = { oldValue: record[field] ?? null, newValue: input[field] };
        record[field] = input[field];
      }
    }
    if (!Object.keys(changes).length) {
      throw new AppError(400, "VALIDATION_ERROR", "At least one damage-record field must change");
    }
    if (input.ownerId) await requireActiveUser(input.ownerId, "Damage-record owner not found");
    await record.save({ session });
    await auditWork(session, user, work, "DAMAGE_UPDATED", input.reason, {
      damageRecordId: record._id.toString(),
      fields: changes,
    });
    return serializeDamage(record);
  });
}

export async function verifyDamageRepair(id, input, user) {
  return withTransaction(async (session) => {
    const record = await findScopedDamage(id, user, session);
    const work = await findScopedWork(record.workAppId, user, session);
    const photo = await Photo.findById(input.photoId).session(session);
    if (!photo) throw new AppError(404, "NOT_FOUND", "Repair photo not found");
    const report = await WeeklyReport.findOne({
      workAppId: work.appId,
      photos: photo._id,
    }).session(session);
    if (!report) throw new AppError(404, "NOT_FOUND", "Repair photo is not associated with this work");
    if (record.status === "REPAIRED") {
      throw new AppError(409, "CONFLICT", "Damage record is already verified as repaired");
    }
    record.status = "REPAIRED";
    record.verifiedRepair = {
      photoId: photo._id,
      note: input.note,
      by: user._id,
      at: new Date(),
    };
    await record.save({ session });
    await auditWork(session, user, work, "DAMAGE_REPAIR_VERIFIED", "Repair verified from work photo", {
      damageRecordId: record._id.toString(),
      photoId: photo._id.toString(),
      note: input.note,
    });
    return serializeDamage(record);
  });
}
