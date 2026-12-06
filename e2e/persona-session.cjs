/**
 * Persona beta tests (roadmap: "Persona beta tests", owner, Dec 6, 2026).
 * Starts the app the same way the browser check does (stand-in AI, silent
 * voices, demo clips made here, in-memory storage: no real data, no S3, no
 * paid calls) and a Chromium the persona agents drive step by step with
 * e2e/persona-drive.cjs. Runs until stopped (Ctrl+C or kill).
 *
 *   node e2e/persona-session.cjs            # laptop-sized window
 *   node e2e/persona-session.cjs --phone    # a phone-sized window
 *
 * Writes e2e-output/persona/session.json once ready. Each persona gets its own
 * session (fresh app, nothing carried over).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const { makeClips, fakeAi, startApp, ROOT, BASE, PASSWORD } = require("./auto-flow.cjs");

const OUT = path.join(ROOT, "e2e-output", "persona");
const CDP_PORT = Number(process.env.PERSONA_CDP_PORT || 9333);

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) fs.rmSync(path.join(OUT, f), { recursive: true, force: true });
  const clipsDir = fs.mkdtempSync(path.join(os.tmpdir(), "persona-clips-"));
  console.log("[persona] making demo clips"); makeClips(clipsDir);
  const ai = fakeAi();
  console.log("[persona] starting the app"); const app = await startApp(clipsDir);
  const phone = process.argv.includes("--phone");
  const browser = await chromium.launch({ args: [`--remote-debugging-port=${CDP_PORT}`] });
  const context = await browser.newContext(phone
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }
    : { viewport: { width: 1366, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto(BASE + "/");
  // Signed in as the test owner ("studio-owner"), as a new user who was given an account would be.
  await page.fill("input[type=password]", PASSWORD);
  await page.locator("input").first().fill("studio-owner");
  await Promise.all([page.waitForResponse((r) => r.url().includes("/api/auth/login")), page.keyboard.press("Enter")]);
  await page.waitForTimeout(1500);
  fs.writeFileSync(path.join(OUT, "session.json"), JSON.stringify({ cdp: `http://127.0.0.1:${CDP_PORT}`, base: BASE, device: phone ? "phone" : "laptop", started: new Date().toISOString() }, null, 1));
  console.log(`[persona] ready: ${BASE} (${phone ? "phone" : "laptop"}); drive it with node e2e/persona-drive.cjs`);

  const stop = async () => {
    try { await browser.close(); } catch {}
    try { process.kill(-app.pid, "SIGKILL"); } catch { app.kill("SIGKILL"); }
    ai.close();
    fs.rmSync(clipsDir, { recursive: true, force: true });
    fs.rmSync(path.join(OUT, "session.json"), { force: true });
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  await new Promise(() => {});
}

main().catch((e) => { console.error("[persona] FAILED:", e.message); process.exit(1); });
