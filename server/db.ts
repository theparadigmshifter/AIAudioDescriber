/**
 * The database connection (Postgres: Neon now, any Postgres later, e.g. AWS
 * RDS). Set DATABASE_URL to use it; without it the app keeps data in memory
 * (development and tests only; production refuses to start without it).
 *
 * Neon: use its connection string as given (it includes sslmode=require).
 * Migrations in ./migrations are applied at start-up, in order, once each.
 */
import pg from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { join } from "path";
import * as schema from "@shared/schema";

export type Db = NodePgDatabase<typeof schema>;

let pool: pg.Pool | null = null;
let db: Db | null = null;

export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL?.trim() || undefined;
}

/** The shared connection pool, opened on first use. */
export function getPool(url = databaseUrl()): pg.Pool {
  if (!url) throw new Error("DATABASE_URL is not set.");
  if (!pool) {
    pool = new pg.Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL_MAX) || 5, idleTimeoutMillis: 30_000 });
    pool.on("error", (e) => console.error("[db] idle connection error:", e.message));
  }
  return pool;
}

export function getDb(url?: string): Db {
  if (!db) db = drizzle(getPool(url), { schema });
  return db;
}

/** Applies any new migrations. Safe to run at every start. */
export async function migrateDatabase(url?: string): Promise<void> {
  await migrate(getDb(url), { migrationsFolder: join(process.cwd(), "migrations") });
}

export async function closeDatabase(): Promise<void> {
  await pool?.end();
  pool = null;
  db = null;
}
