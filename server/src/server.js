import { app } from "./app.js";
import { connectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { createServer as createHttpsServer } from "node:https";
import { startAiWorker } from "./services/aiService.js";
import { runEscalationJob } from "./services/b9Service.js";
import { attachSocketServer } from "./services/socketService.js";

await connectDatabase();
const aiWorker = startAiWorker();
const escalationTimer = setInterval(() => void runEscalationJob(), 24 * 60 * 60 * 1000);
const server = env.TLS_CERT_PATH && env.TLS_KEY_PATH
  ? createHttpsServer({
    cert: readFileSync(env.TLS_CERT_PATH),
    key: readFileSync(env.TLS_KEY_PATH),
  }, app)
  : createServer(app);
attachSocketServer(server);
server.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, "ASR Atlas API listening");
});

async function shutdown(signal) {
  logger.info({ signal }, "Shutting down");
  server.close(async () => {
    clearInterval(aiWorker);
    clearInterval(escalationTimer);
    await import("mongoose").then(({ default: mongoose }) => mongoose.disconnect());
    process.exit(0);
  });
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
