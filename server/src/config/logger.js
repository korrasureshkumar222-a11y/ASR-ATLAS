import pino from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  redact: {
    paths: [
      "password",
      "passwordHash",
      "currentPassword",
      "newPassword",
      "req.headers.authorization",
      "req.headers.cookie",
      "JWT_SECRET",
      "MONGODB_URI",
      "MINIO_ROOT_PASSWORD",
      "S3_KEY",
      "S3_SECRET",
    ],
    censor: "[REDACTED]",
  },
});
