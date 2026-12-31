import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { Assignment } from "../models/Assignment.js";
import { User } from "../models/User.js";
import { Work } from "../models/Work.js";

let io;

function cookieValue(header, name) {
  const match = (header ?? "").split(";").map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

export function attachSocketServer(httpServer) {
  io = new Server(httpServer, { cors: { origin: false } });
  io.use(async (socket, next) => {
    try {
      const token = cookieValue(socket.handshake.headers.cookie, "asr_atlas_token");
      if (!token) return next(new Error("Authentication required"));
      const claims = jwt.verify(token, env.JWT_SECRET, { issuer: "asr-atlas" });
      const user = await User.findById(claims.sub).select("+passwordVersion");
      if (!user || !user.active || user.passwordVersion !== claims.passwordVersion) {
        return next(new Error("Authentication required"));
      }
      socket.data.user = user;
      return next();
    } catch {
      return next(new Error("Authentication required"));
    }
  });
  io.on("connection", async (socket) => {
    const user = socket.data.user;
    if (user.role === "ADMIN" || user.role === "DISTRICT_OFFICER") {
      socket.join("mandal:*");
    } else if (user.role === "ENGINEER") {
      const assignments = await Assignment.find({
        engineerId: user._id,
        from: { $lte: new Date() },
        $or: [{ to: null }, { to: { $gt: new Date() } }],
      }).select("workAppId").lean();
      const works = await Work.find({ appId: { $in: assignments.map((item) => item.workAppId) } })
        .select("mandal").lean();
      for (const mandal of new Set(works.map((item) => item.mandal).filter(Boolean))) {
        socket.join(`mandal:${mandal}`);
      }
    } else {
      for (const mandal of user.mandals ?? []) socket.join(`mandal:${mandal}`);
    }
  });
  return io;
}

export async function emitDashboardForWork(workAppId, event, payload) {
  if (!io) return;
  const work = await Work.findOne({ appId: workAppId }).select("mandal").lean();
  if (!work?.mandal) return;
  io.to(`mandal:${work.mandal}`).emit(event, payload);
  io.to("mandal:*").emit(event, payload);
}
