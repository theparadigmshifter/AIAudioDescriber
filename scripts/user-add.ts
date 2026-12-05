/**
 * Adds a tester (or resets their password) and prints a new password once.
 *
 *   npm run user:add -- <name>            add a new account
 *   npm run user:add -- <name> --reset    give an existing account a new password
 *
 * Needs DATABASE_URL (accounts kept in memory would vanish when this ends).
 * The password is shown only here; the database keeps only its hash.
 */
import { eq } from "drizzle-orm";
import { users } from "@shared/schema";
import { generatePassword, hashPassword } from "../server/auth/passwords";
import { closeDatabase, databaseUrl, getDb, migrateDatabase } from "../server/db";

const NAME = /^[A-Za-z0-9._-]{3,40}$/;

async function main() {
  const args = process.argv.slice(2);
  const reset = args.includes("--reset");
  const name = args.find((a) => !a.startsWith("--"))?.trim();
  if (!name || !NAME.test(name)) {
    console.error("Usage: npm run user:add -- <name> [--reset]\nName: 3-40 letters, digits, dot, dash or underscore.");
    process.exit(2);
  }
  if (!databaseUrl()) {
    console.error("DATABASE_URL is not set, so there is no database to add the account to.");
    process.exit(2);
  }

  await migrateDatabase();
  const db = getDb();
  const password = generatePassword();
  const hash = await hashPassword(password);
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.username, name));

  if (existing && !reset) {
    console.error(`"${name}" already exists. Add --reset to give them a new password.`);
    process.exit(1);
  }
  if (!existing && reset) {
    console.error(`"${name}" does not exist yet. Leave out --reset to add them.`);
    process.exit(1);
  }
  if (existing) await db.update(users).set({ password: hash }).where(eq(users.id, existing.id));
  else await db.insert(users).values({ username: name, password: hash });

  console.log(`${existing ? "New password for" : "Added"} "${name}".`);
  console.log(`Password (shown once, send it privately): ${password}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
