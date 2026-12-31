import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { Assignment } from "../models/Assignment.js";
import { Work } from "../models/Work.js";
import { WorkHabitation } from "../models/WorkHabitation.js";
import { User } from "../models/User.js";
import { AppError } from "../utils/AppError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const COOKIE_NAME = "asr_atlas_token";
export const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;

export function sessionCookieOptions({ clear = false } = {}) {
  const options = {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1",
  };
  if (!clear) {
    options.maxAge = SESSION_MAX_AGE_MS;
  }
  return options;
}

export const requireAuth = asyncHandler(async (request, _response, next) => {
  const token = request.cookies[COOKIE_NAME];
  if (!token) {
    throw new AppError(401, "UNAUTHENTICATED", "Authentication is required");
  }

  let claims;
  try {
    claims = jwt.verify(token, env.JWT_SECRET, { issuer: "asr-atlas" });
  } catch {
    throw new AppError(401, "UNAUTHENTICATED", "Authentication is required");
  }

  const user = await User.findById(claims.sub).select("+passwordVersion");
  if (!user || !user.active || user.passwordVersion !== claims.passwordVersion) {
    throw new AppError(401, "UNAUTHENTICATED", "Authentication is required");
  }

  const scopeUser = user.toObject();
  scopeUser.id = user.id;
  scopeUser.assignedWorkAppIds = [];
  scopeUser.assignedHabitationAppIds = [];
  scopeUser.assignedMandals = [];
  if (user.role === "ENGINEER") {
    const now = new Date();
    const assignments = await Assignment.find({
      engineerId: user._id,
      from: { $lte: now },
      $or: [{ to: null }, { to: { $gt: now } }],
    }).select("workAppId").lean();
    scopeUser.assignedWorkAppIds = [...new Set(assignments.map((item) => item.workAppId))];
    if (scopeUser.assignedWorkAppIds.length) {
      const [links, works] = await Promise.all([
        WorkHabitation.find({ workAppId: { $in: scopeUser.assignedWorkAppIds } })
          .select("habitationAppId")
          .lean(),
        Work.find({ appId: { $in: scopeUser.assignedWorkAppIds } })
          .select("mandal linkedHabitations habitationAppId")
          .lean(),
      ]);
      scopeUser.assignedHabitationAppIds = [...new Set([
        ...links.map((item) => item.habitationAppId),
        ...works.flatMap((item) => [
          item.habitationAppId,
          ...(item.linkedHabitations ?? []),
        ]),
      ].filter(Boolean))];
      scopeUser.assignedMandals = [...new Set(works.map((item) => item.mandal).filter(Boolean))];
    }
  }

  request.user = user;
  request.scopeUser = scopeUser;
  next();
});
