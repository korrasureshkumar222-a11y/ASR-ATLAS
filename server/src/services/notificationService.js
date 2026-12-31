import { Notification } from "../models/Notification.js";
import { AppError } from "../utils/AppError.js";

function serialize(item) {
  return {
    id: item._id.toString(), type: item.type, text: item.text,
    link: item.link, readAt: item.readAt ?? null,
  };
}

export async function listNotifications(user) {
  const rows = await Notification.find({ userId: user._id }).sort({ createdAt: -1 }).limit(100).lean();
  return rows.map(serialize);
}

export async function readNotification(id, user) {
  const row = await Notification.findOneAndUpdate(
    { _id: id, userId: user._id },
    { $set: { readAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!row) throw new AppError(404, "NOT_FOUND", "Notification not found");
  return { ok: true };
}

export async function createNotification(userId, type, text, link) {
  return Notification.create({ userId, type, text, link });
}
