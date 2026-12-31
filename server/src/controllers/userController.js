import { listUsers, createUser, updateUser } from "../services/userService.js";
import { AppError } from "../utils/AppError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { scopeFilter } from "../utils/scopeFilter.js";

export const getUsers = asyncHandler(async (request, response) => {
  const users = await listUsers(request.validated.query, scopeFilter(request.user, "user"));
  return response.json({
    data: users,
    meta: { page: 1, limit: users.length, total: users.length },
  });
});

export const postUser = asyncHandler(async (request, response) => {
  const user = await createUser(request.validated.body);
  return response.status(201).json({ data: user });
});

export const patchUser = asyncHandler(async (request, response) => {
  const user = await updateUser(
    request.validated.params.id,
    request.validated.body,
    scopeFilter(request.user, "user"),
  );
  if (!user) {
    throw new AppError(404, "NOT_FOUND", "User not found");
  }
  return response.json({ data: user });
});
