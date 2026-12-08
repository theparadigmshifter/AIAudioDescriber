/**
 * The sign-in limit kept in Postgres (H2 item 4): it holds across a restart
 * (a new throttle object on the same table) and across two server copies.
 * Runs only with TEST_DATABASE_URL (a throwaway database).
 */
import { sql } from "drizzle-orm";
import { PgLoginThrottle } from "../auth";
import { closeDatabase, getDb, getPool, migrateDatabase } from "../db";

const url = process.env.TEST_DATABASE_URL;
const maybe = url ? describe : describe.skip;

maybe("sign-in limit in Postgres", () => {
  const limit = { attempts: 3, windowMs: 60_000 };
  let now = 1_800_000_000_000;
  const clock = () => now;

  beforeAll(async () => { await migrateDatabase(url); });
  beforeEach(async () => { await getDb(url).execute(sql`TRUNCATE login_fails`); now = 1_800_000_000_000; });
  afterAll(async () => { await closeDatabase(); });

  it("blocks after the limit, even after a restart, and frees the key when the window ends", async () => {
    const before = new PgLoginThrottle(getPool(url), limit, clock);
    await before.fail("user:studio-owner");
    await before.fail("user:studio-owner");
    expect(await before.blocked("user:studio-owner")).toBe(0);
    const afterRestart = new PgLoginThrottle(getPool(url), limit, clock);
    await afterRestart.fail("user:studio-owner");
    expect(await afterRestart.blocked("user:studio-owner")).toBe(60_000);
    now += 59_000;
    expect(await afterRestart.blocked("user:studio-owner")).toBe(1_000);
    now += 1_000;
    expect(await afterRestart.blocked("user:studio-owner")).toBe(0);
    await afterRestart.fail("user:studio-owner"); // a new window starts at 1
    expect(await afterRestart.blocked("user:studio-owner")).toBe(0);
  });

  it("two server copies count together; a good sign-in clears the count", async () => {
    const a = new PgLoginThrottle(getPool(url), limit, clock), b = new PgLoginThrottle(getPool(url), limit, clock);
    await Promise.all([a.fail("ip:1.2.3.4"), b.fail("ip:1.2.3.4"), a.fail("ip:1.2.3.4")]);
    expect(await b.blocked("ip:1.2.3.4")).toBeGreaterThan(0);
    expect(await a.blocked("ip:5.6.7.8")).toBe(0);
    await a.clear("ip:1.2.3.4");
    expect(await b.blocked("ip:1.2.3.4")).toBe(0);
  });
});
