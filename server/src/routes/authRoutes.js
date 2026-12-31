import { Router } from "express";
import { z } from "zod";
import {
  currentUser,
  getCurrentUser,
  login,
  logout,
  me,
  updatePassword,
} from "../controllers/authController.js";
import { loginRateLimiter } from "../middleware/rateLimiters.js";
import { requireRole } from "../middleware/requireRole.js";
import { validateRequest } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";

const router = Router();

const loginSchema = z.object({
  username: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(128),
}).strict();

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12).max(128),
}).strict();
const emptySchema = z.object({}).strict();
const optionalEmptySchema = emptySchema.optional();

const authenticatedRoles = [...ROLES];

router.post(
  "/login",
  loginRateLimiter,
  validateRequest({ body: loginSchema, query: emptySchema, params: emptySchema }),
  login,
);
router.post(
  "/logout",
  currentUser,
  requireRole(...authenticatedRoles),
  validateRequest({ body: optionalEmptySchema, query: emptySchema, params: emptySchema }),
  logout,
);
router.get(
  "/me",
  currentUser,
  requireRole(...authenticatedRoles),
  validateRequest({ query: emptySchema, params: emptySchema }),
  getCurrentUser,
  me,
);
router.post(
  "/change-password",
  currentUser,
  requireRole(...authenticatedRoles),
  validateRequest({
    body: changePasswordSchema,
    query: emptySchema,
    params: emptySchema,
  }),
  updatePassword,
);

export default router;
