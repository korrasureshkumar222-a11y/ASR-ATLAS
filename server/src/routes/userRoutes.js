import { Router } from "express";
import { z } from "zod";
import { getUsers, patchUser, postUser } from "../controllers/userController.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { validateRequest } from "../middleware/validate.js";
import { MANDALS } from "../utils/mandals.js";
import { ROLES } from "../utils/roles.js";

const userBody = z.object({
  name: z.string().trim().min(1).max(120),
  username: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9._-]+$/),
  password: z.string().min(12).max(128),
  role: z.enum(ROLES),
  mandals: z.array(z.enum(MANDALS)).max(MANDALS.length),
  department: z.string().trim().min(1).max(120).nullable(),
  phone: z.string().trim().min(1).max(32).nullable(),
}).strict();

const patchBody = userBody.omit({ username: true }).partial().extend({
  active: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "At least one field is required",
});

const querySchema = z.object({
  role: z.enum(ROLES).optional(),
  q: z.string().trim().max(100).optional(),
}).strict();

const idParams = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, "Must be a valid user id"),
}).strict();
const emptySchema = z.object({}).strict();

const router = Router();
router.use(requireAuth, requireRole("ADMIN"));

router.get("/", validateRequest({ query: querySchema, params: emptySchema }), getUsers);
router.post(
  "/",
  validateRequest({ body: userBody, query: emptySchema, params: emptySchema }),
  postUser,
);
router.patch(
  "/:id",
  validateRequest({ params: idParams, body: patchBody, query: emptySchema }),
  patchUser,
);

export default router;
