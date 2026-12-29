import { defineConfig } from "drizzle-kit";

const migrationUrl =
  process.env.DATABASE_DIRECT_URL?.trim() ||
  process.env.DIRECT_URL?.trim() ||
  process.env.DATABASE_URL?.trim();

if (!migrationUrl) {
  throw new Error("DATABASE_URL (or DATABASE_DIRECT_URL), ensure the database is provisioned");
}

export default defineConfig({
  out: "./migrations",
  schema: "./shared/schema.ts",
  dialect: "postgresql",
  dbCredentials: {
    url: migrationUrl,
  },
});
