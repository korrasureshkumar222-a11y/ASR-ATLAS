import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import authRoutes from "./routes/authRoutes.js";
import healthRoutes from "./routes/healthRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import reconciliationRoutes from "./routes/reconciliationRoutes.js";
import dataQualityRoutes from "./routes/dataQualityRoutes.js";
import correctionRoutes from "./routes/correctionRoutes.js";
import atlasRoutes from "./routes/atlasRoutes.js";
import exportRoutes from "./routes/exportRoutes.js";
import workRoutes from "./routes/workRoutes.js";
import fieldRoutes from "./routes/fieldRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";
import b7Routes from "./routes/b7Routes.js";
import b9Routes from "./routes/b9Routes.js";
import { basicHealth } from "./controllers/healthController.js";
import { csrfProtection } from "./middleware/csrf.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { apiRateLimiter } from "./middleware/rateLimiters.js";
import { logger } from "./config/logger.js";
import { AppError } from "./utils/AppError.js";
import { validateRequest } from "./middleware/validate.js";
import { z } from "zod";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import "./models/index.js";

export const app = express();
app.locals.logger = logger;

app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.get("/health", validateRequest({ query: z.object({}).strict() }), basicHealth);
app.use("/api/v1", apiRateLimiter, csrfProtection);
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/users", userRoutes);
app.use("/api/v1/health", healthRoutes);
app.use("/api/v1/admin/reconciliation", reconciliationRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/data-quality", dataQualityRoutes);
app.use("/api/v1/corrections", correctionRoutes);
app.use("/api/v1/export", exportRoutes);
app.use("/api/v1", workRoutes);
app.use("/api/v1", fieldRoutes);
app.use("/api/v1", aiRoutes);
app.use("/api/v1", b7Routes);
app.use("/api/v1", b9Routes);
app.use("/api/v1", atlasRoutes);

const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");
if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.use((request, response, next) => {
    if (request.method === "GET" && !request.path.startsWith("/api") && request.accepts("html")) {
      return response.sendFile(path.join(clientDist, "index.html"));
    }
    return next();
  });
}

app.use((_request, _response, next) => {
  next(new AppError(404, "NOT_FOUND", "Route not found"));
});
app.use(errorHandler);
