import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  MONGODB_URI: z.string().min(1),
  TEST_MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  STORAGE_HEALTH_URL: z.string().url(),
  MINIO_BUCKET: z.string().min(1),
  S3_ENDPOINT: z.string().url().default(process.env.S3_ENDPOINT ?? "http://127.0.0.1:9000"),
  S3_BUCKET: z.string().min(1).optional(),
  S3_KEY: z.string().optional(),
  S3_SECRET: z.string().optional(),
  MINIO_ROOT_USER: z.string().optional(),
  MINIO_ROOT_PASSWORD: z.string().optional(),
  DATA_DIR: z.string().min(1).default("./data"),
  AI_GEMINI_APPROVED: z.enum(["true", "false"]).default("false"),
  AI_CLOUDFLARE_APPROVED: z.enum(["true", "false"]).default("false"),
  AI_XAI_APPROVED: z.enum(["true", "false"]).default("false"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
  GEMINI_PAID_TIER: z.enum(["true", "false"]).default("false"),
  CLOUDFLARE_ACCOUNT_ID: z.string().optional(),
  CLOUDFLARE_AUTH_TOKEN: z.string().optional(),
  CLOUDFLARE_AI_MODEL: z.string().optional(),
  XAI_API_KEY: z.string().optional(),
  XAI_MODEL: z.string().optional(),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30_000),
  AI_BACKOFF_BASE_MS: z.coerce.number().int().min(1000).default(60_000),
  AI_WORKER_INTERVAL_MS: z.coerce.number().int().min(1000).default(5_000),
  GEMINI_COST_PER_CALL: z.coerce.number().min(0).default(0.001),
  CLOUDFLARE_COST_PER_CALL: z.coerce.number().min(0).default(0.0005),
  XAI_COST_PER_CALL: z.coerce.number().min(0).default(0.001),
  TLS_CERT_PATH: z.string().optional(),
  TLS_KEY_PATH: z.string().optional(),
  BACKUP_DIR: z.string().min(1).default("./backups"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid environment configuration: ${details.join("; ")}`);
}

export const env = Object.freeze({
  ...parsed.data,
  AI_GEMINI_APPROVED: parsed.data.AI_GEMINI_APPROVED === "true",
  AI_CLOUDFLARE_APPROVED: parsed.data.AI_CLOUDFLARE_APPROVED === "true",
  AI_XAI_APPROVED: parsed.data.AI_XAI_APPROVED === "true",
  GEMINI_PAID_TIER: parsed.data.GEMINI_PAID_TIER === "true",
  S3_BUCKET: parsed.data.S3_BUCKET ?? parsed.data.MINIO_BUCKET,
  S3_KEY: parsed.data.S3_KEY ?? parsed.data.MINIO_ROOT_USER,
  S3_SECRET: parsed.data.S3_SECRET ?? parsed.data.MINIO_ROOT_PASSWORD,
});
