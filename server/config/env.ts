import dotenv from "dotenv";
import { z } from "zod";

// In development, allow .env to override stale shell variables; in production/test, respect platform env vars (Render/Docker/CI).
dotenv.config({
  override: process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test",
});

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  APP_NAME: z.string().min(1).default("Talko"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DB_SSL: z
    .enum(["true", "false", "1", "0"])
    .default("true")
    .transform((v) => v === "true" || v === "1"),
  REDIS_URL: z.string().trim().optional().default(""),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  CORS_ORIGIN: z.string().default("http://localhost:5000"),
  COOKIE_SECURE: z
    .enum(["true", "false", "1", "0"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true" || v === "1")),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  UPLOAD_DIR: z.string().trim().min(1).default("uploads"),
  MAX_UPLOAD_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(100 * 1024 * 1024)
    .default(25 * 1024 * 1024),
  STUN_URLS: z.string().optional().default("stun:stun.l.google.com:19302"),
  TURN_URL: z.string().trim().optional().default(""),
  TURN_USERNAME: z.string().trim().optional().default(""),
  TURN_CREDENTIAL: z.string().trim().optional().default(""),
  FRIEND_REQUEST_COOLDOWN_SECONDS: z.coerce.number().int().min(0).max(86400 * 30).default(300),
});

export type AppEnv = Omit<
  z.infer<typeof envSchema>,
  "COOKIE_SECURE" | "CORS_ORIGIN" | "STUN_URLS"
> & {
  COOKIE_SECURE: boolean;
  ALLOWED_ORIGINS: string[];
  STUN_SERVER_LIST: string[];
  FRIEND_REQUEST_COOLDOWN_SECONDS: number;
};

let cachedEnv: AppEnv | null = null;

export function loadEnv(rawEnv: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const data = parsed.data;
  if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
    throw new Error("JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct");
  }

  const allowedOrigins = data.CORS_ORIGIN.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const stunServerList = data.STUN_URLS.split(",")
    .map((url) => url.trim())
    .filter(Boolean);

  return {
    NODE_ENV: data.NODE_ENV,
    PORT: data.PORT,
    APP_NAME: data.APP_NAME,
    LOG_LEVEL: data.LOG_LEVEL,
    DATABASE_URL: data.DATABASE_URL,
    DB_SSL: data.DB_SSL,
    REDIS_URL: data.REDIS_URL,
    JWT_ACCESS_SECRET: data.JWT_ACCESS_SECRET,
    JWT_REFRESH_SECRET: data.JWT_REFRESH_SECRET,
    ACCESS_TOKEN_TTL_MINUTES: data.ACCESS_TOKEN_TTL_MINUTES,
    REFRESH_TOKEN_TTL_DAYS: data.REFRESH_TOKEN_TTL_DAYS,
    BCRYPT_SALT_ROUNDS: data.BCRYPT_SALT_ROUNDS,
    TRUST_PROXY: data.TRUST_PROXY,
    COOKIE_SECURE: data.COOKIE_SECURE ?? data.NODE_ENV === "production",
    ALLOWED_ORIGINS: allowedOrigins,
    UPLOAD_DIR: data.UPLOAD_DIR,
    MAX_UPLOAD_BYTES: data.MAX_UPLOAD_BYTES,
    STUN_SERVER_LIST: stunServerList,
    TURN_URL: data.TURN_URL,
    TURN_USERNAME: data.TURN_USERNAME,
    TURN_CREDENTIAL: data.TURN_CREDENTIAL,
    FRIEND_REQUEST_COOLDOWN_SECONDS: data.FRIEND_REQUEST_COOLDOWN_SECONDS,
  };
}

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = loadEnv();
  }
  return cachedEnv;
}

export function resetEnvCacheForTest(): void {
  cachedEnv = null;
}
