/**
 * One step in a persona run: connects to the browser that
 * e2e/persona-session.cjs keeps open, does one thing, and prints what the
 * persona would perceive. Persona agents call it again and again.
 *
 *   node e2e/persona-drive.cjs look                    sighted view: screenshot + page outline
 *   node e2e/persona-drive.cjs listen                  screen-reader view: accessibility tree only, no picture
 *   node e2e/persona-drive.cjs focus                   what a screen reader says for the focused element
 *   node e2e/persona-drive.cjs press <key>             e.g. Tab, Shift+Tab, Enter, Space, Escape, ArrowDown
 *   node e2e/persona-drive.cjs click <role> <name>     e.g. click button "Approve all ≥"
 *   node e2e/persona-drive.cjs clicktext <text>        click visible text (sighted personas only)
 *   node e2e/persona-drive.cjs fill <label> <text>     type into a field found by its label
 *   node e2e/persona-drive.cjs type <text>             type into the focused field
 *   node e2e/persona-drive.cjs wait <seconds>          let time pass (jobs, audio)
 *   node e2e/persona-drive.cjs url                     where the page is
 *
 * After every action it prints the screen-reader announcements (live regions,
 * alerts, toasts) and the focused element, as a screen reader would speak them.
 * Screenshots go to e2e-output/persona/step-N.png.
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const OUT = path.join(__dirname, "..", "e2e-output", "persona");

async function announcements(page) {
  return page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('[aria-live]:not([aria-live="off"]), [role=status], [role=alert], [role=log]'));
    return Array.from(new Set(els.map((e) => (e.textContent || "").replace(/\s+/g, " ").trim()).filter(Boolean))).slice(0, 12);
  });
}

async function focused(page) {
  const loc = page.locator(":focus");
  if (!(await loc.count())) return "(nothing focused: the page itself)";
  try { return (await loc.first().ariaSnapshot()).split("\n").slice(0, 6).join("\n"); } catch { return "(focused element has no accessible description)"; }
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmd) { console.log(fs.readFileSync(__filename, "utf8").split("*/")[0]); return; }
  const session = JSON.parse(fs.readFileSync(path.join(OUT, "session.json"), "utf8"));
  const browser = await chromium.connectOverCDP(session.cdp);
  const page = browser.contexts()[0].pages().slice(-1)[0];
  const n = fs.readdirSync(OUT).filter((f) => f.startsWith("step-")).length + 1;
  const timeout = 10_000;
  const before = await announcements(page);

  switch (cmd) {
    case "look": {
      const file = path.join(OUT, `step-${n}.png`);
      await page.screenshot({ path: file });
      console.log(`Screenshot: ${file}`);
      console.log("Page outline (headings, landmarks, buttons):\n" + (await page.locator("body").ariaSnapshot()).split("\n").slice(0, 120).join("\n"));
      break;
    }
    case "listen":
      console.log((await page.locator("body").ariaSnapshot()).split("\n").slice(0, 200).join("\n"));
      break;
    case "focus": break;
    case "url": console.log(page.url()); break;
    case "press": await page.keyboard.press(args[0]); await page.waitForTimeout(400); break;
    case "type": await page.keyboard.type(args.join(" ")); break;
    case "click": await page.getByRole(args[0], { name: args.slice(1).join(" ") }).first().click({ timeout }); await page.waitForTimeout(600); break;
    case "clicktext": await page.getByText(args.join(" ")).first().click({ timeout }); await page.waitForTimeout(600); break;
    case "fill": await page.getByLabel(args[0]).first().fill(args.slice(1).join(" "), { timeout }); break;
    case "wait": await page.waitForTimeout(Math.min(120, Number(args[0]) || 2) * 1000); break;
    default: throw new Error(`Unknown step "${cmd}". Run without arguments for the list.`);
  }

  const after = await announcements(page);
  const fresh = after.filter((a) => !before.includes(a));
  if (cmd !== "listen" && cmd !== "url") {
    console.log(`\nFocused: ${await focused(page)}`);
    console.log(`Announced: ${fresh.length ? fresh.join(" | ") : "(nothing new)"}`);
    console.log(`Page: ${page.url().replace(session.base, "") || "/"}`);
  }
  await browser.close().catch(() => {}); // disconnects only; the session's browser stays open
}

main().catch((e) => { console.error("Step failed:", e.message.split("\n")[0]); process.exit(1); });
