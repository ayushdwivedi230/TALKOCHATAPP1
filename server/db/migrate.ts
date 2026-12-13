import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { getPool, closeDatabasePool } from "./index";
import { logger } from "../config/logger";

export async function runMigrations(migrationsDir?: string): Promise<string[]> {
  const resolvedDir =
    migrationsDir ?? path.resolve(import.meta.dirname, "..", "..", "drizzle");
  const pool = getPool();
  const client = await pool.connect();
  const appliedNow: string[] = [];

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        id serial PRIMARY KEY,
        filename varchar(255) NOT NULL UNIQUE,
        checksum varchar(64) NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const files = (await fs.readdir(resolvedDir))
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const filename of files) {
      const fullPath = path.join(resolvedDir, filename);
      const sqlContent = await fs.readFile(fullPath, "utf8");
      const checksum = crypto.createHash("sha256").update(sqlContent).digest("hex");

      const existing = await client.query<{ checksum: string }>(
        "SELECT checksum FROM public.schema_migrations WHERE filename = $1",
        [filename],
      );

      if (existing.rows.length > 0) {
        if (existing.rows[0].checksum !== checksum) {
          throw new Error(
            `Migration checksum mismatch for ${filename}. Expected ${existing.rows[0].checksum}, got ${checksum}.`,
          );
        }
        continue;
      }

      await client.query("BEGIN");
      try {
        await client.query(sqlContent);
        await client.query(
          "INSERT INTO public.schema_migrations (filename, checksum) VALUES ($1, $2)",
          [filename, checksum],
        );
        await client.query("COMMIT");
        appliedNow.push(filename);
        logger.info("db.migration_applied", { filename });
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }

    return appliedNow;
  } finally {
    client.release();
  }
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  runMigrations()
    .then(async (applied) => {
      console.log(
        applied.length > 0
          ? `Applied migrations: ${applied.join(", ")}`
          : "Database schema is already up to date.",
      );
      await closeDatabasePool();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error("Migration failed:", err);
      await closeDatabasePool();
      process.exit(1);
    });
}
