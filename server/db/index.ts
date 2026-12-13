import pkg from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "@shared/schema";
import { getEnv } from "../config/env";
import { logger } from "../config/logger";

const { Pool } = pkg;

export type AppDatabase = NodePgDatabase<typeof schema>;

let poolInstance: pkg.Pool | null = null;
let dbInstance: AppDatabase | null = null;

export function normalizeDatabaseConnectionString(rawUrl: string, useSsl: boolean): string {
  try {
    const parsed = new URL(rawUrl);
    const sslMode = parsed.searchParams.get("sslmode");
    const libpqCompat = parsed.searchParams.get("uselibpqcompat");

    if (
      useSsl &&
      libpqCompat !== "true" &&
      (sslMode === "prefer" || sslMode === "require" || sslMode === "verify-ca")
    ) {
      // Explicitly promote legacy sslmode aliases to verify-full so pg-connection-string uses strict TLS without warnings
      parsed.searchParams.set("sslmode", "verify-full");
      return parsed.toString();
    }

    if (useSsl && !sslMode && libpqCompat !== "true") {
      parsed.searchParams.set("sslmode", "verify-full");
      return parsed.toString();
    }

    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function getPool(): pkg.Pool {
  if (!poolInstance) {
    const env = getEnv();
    const isLocalHost =
      env.DATABASE_URL.includes("localhost") || env.DATABASE_URL.includes("127.0.0.1");
    const requiresSsl =
      env.DATABASE_URL.includes("sslmode=require") ||
      env.DATABASE_URL.includes("sslmode=verify-full");
    const useSsl = env.DB_SSL && (!isLocalHost || requiresSsl);
    const connectionString = normalizeDatabaseConnectionString(env.DATABASE_URL, useSsl);

    poolInstance = new Pool({
      connectionString,
      ...(useSsl ? {} : { ssl: false }),
      max: 20,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 20_000,
    });

    poolInstance.on("error", (err) => {
      logger.error("db.pool_error", { error: err });
    });

    const sanitizedHost = env.DATABASE_URL.includes("@")
      ? env.DATABASE_URL.split("@")[1]?.split("?")[0]
      : "configured";
    logger.info("db.pool_initialized", { host: sanitizedHost });
  }
  return poolInstance;
}

export function getDb(): AppDatabase {
  if (!dbInstance) {
    dbInstance = drizzle(getPool(), { schema });
  }
  return dbInstance;
}

export async function checkDatabaseHealth(): Promise<boolean> {
  try {
    const pool = getPool();
    await pool.query("SELECT 1");
    return true;
  } catch (err) {
    logger.error("db.health_check_failed", { error: err });
    return false;
  }
}

export async function closeDatabasePool(): Promise<void> {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
    dbInstance = null;
    logger.info("db.pool_closed");
  }
}
