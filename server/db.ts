/**
 * The database connection (Postgres: Neon serverless or standard Postgres).
 * Set DATABASE_URL to use it; without it the app keeps data in memory
 * (development and tests only; production refuses to start without it).
 *
 * Neon: use the pooled (-pooler.*.neon.tech) URL in DATABASE_URL for runtime
 * queries and optional DATABASE_DIRECT_URL for schema migrations.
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

export function databaseUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return env.DATABASE_URL?.trim() || undefined;
}

/** Direct (unpooled) Postgres URL for DDL migrations when Neon PgBouncer pooling is used. */
export function directDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return env.DATABASE_DIRECT_URL?.trim() || env.DIRECT_URL?.trim() || databaseUrl(env);
}

/** True when a Postgres URL points to a Neon transaction pooler (-pooler.*.neon.tech). */
export function isNeonPoolerUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.hostname.includes("-pooler.") && parsed.hostname.endsWith(".neon.tech");
  } catch {
    return url.includes("-pooler.") && url.includes(".neon.tech");
  }
}

/** Builds cold-start-safe pg.Pool settings for Neon serverless & standard Postgres. */
export function resolvePoolOptions(url: string, env: NodeJS.ProcessEnv = process.env): pg.PoolConfig {
  return {
    connectionString: url,
    max: Number(env.DATABASE_POOL_MAX) || 5,
    idleTimeoutMillis: Number(env.DATABASE_IDLE_TIMEOUT_MS) || 30_000,
    connectionTimeoutMillis: Number(env.DATABASE_CONNECT_TIMEOUT_MS) || 10_000,
    keepAlive: true,
  };
}

/** The shared connection pool, opened on first use. */
export function getPool(url = databaseUrl()): pg.Pool {
  if (!url) throw new Error("DATABASE_URL is not set.");
  if (!pool) {
    pool = new pg.Pool(resolvePoolOptions(url));
    pool.on("error", (e) => console.error("[db] idle connection error:", e.message));
  }
  return pool;
}

export function getDb(url?: string): Db {
  if (!db) db = drizzle(getPool(url), { schema });
  return db;
}

/** Applies any new migrations. Uses DATABASE_DIRECT_URL when set so Neon poolers aren't used for DDL. */
export async function migrateDatabase(url?: string): Promise<void> {
  const migrationsFolder = join(process.cwd(), "migrations");
  const runtimeUrl = databaseUrl();
  const migrationUrl = url ?? directDatabaseUrl();
  if (!url && migrationUrl && migrationUrl !== runtimeUrl) {
    const migrationPool = new pg.Pool({ ...resolvePoolOptions(migrationUrl), max: 1 });
    try {
      const migrationDb = drizzle(migrationPool, { schema });
      await migrate(migrationDb, { migrationsFolder });
    } finally {
      await migrationPool.end();
    }
    return;
  }
  await migrate(getDb(url), { migrationsFolder });
}

export async function closeDatabase(): Promise<void> {
  await pool?.end();
  pool = null;
  db = null;
}
