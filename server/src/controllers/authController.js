import { authenticate, changePassword, serializeUser } from "../services/authService.js";
import {
  COOKIE_NAME,
  requireAuth,
  sessionCookieOptions,
} from "../middleware/auth.js";
import { AppError } from "../utils/AppError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { User } from "../models/User.js";
import { scopeFilter } from "../utils/scopeFilter.js";

export const login = asyncHandler(async (request, response) => {
  const { user, token } = await authenticate(
    request.validated.body.username,
    request.validated.body.password,
  );
  response.cookie(COOKIE_NAME, token, sessionCookieOptions());
  return response.json({ data: serializeUser(user) });
});

export function logout(_request, response) {
  response.clearCookie(COOKIE_NAME, sessionCookieOptions({ clear: true }));
  return response.json({ data: { ok: true } });
}

export function me(request, response) {
  return response.json({ data: serializeUser(request.user) });
}

export const updatePassword = asyncHandler(async (request, response) => {
  await changePassword(
    request.user,
    request.validated.body.currentPassword,
    request.validated.body.newPassword,
  );
  response.clearCookie(COOKIE_NAME, sessionCookieOptions({ clear: true }));
  return response.json({ data: { ok: true } });
});

export const currentUser = requireAuth;

export const getCurrentUser = asyncHandler(async (request, _response, next) => {
  const user = await User.findOne({
    _id: request.user.id,
    ...scopeFilter(request.user, "user"),
  }).select("+passwordVersion");
  if (!user) {
    throw new AppError(404, "NOT_FOUND", "User not found");
  }
  request.user = user;
  next();
});
