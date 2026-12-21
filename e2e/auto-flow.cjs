/**
 * Browser check of the main flow, run by CI on every pull request (and by
 * hand: `node e2e/auto-flow.cjs`). No secrets, no paid services: a stand-in
 * AI answers the drafts, voices are silent, the demo clips are made here with
 * ffmpeg, and the app runs on its in-memory storage.
 *
 * Flow: sign in -> Library -> Add a demo project -> Auto on Tears of Steel ->
 * Open the cast -> Save and approve -> Start Auto (progress on the Library
 * card; the editor stays closed meanwhile) -> the editor opens with take 1 of
 * every line ready -> Play uses it -> Approve moves on. Screenshots go to e2e-output/ (CI keeps them for 14 days).
 */
const { spawn, execFileSync } = require("child_process");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const keyboard = process.argv.includes("--keyboard");
const language = process.env.E2E_LANGUAGE || "en";
if (keyboard && !["en", "es"].includes(language)) throw new Error("Unsupported E2E_LANGUAGE");
const pair = keyboard && process.env.E2E_VISION === "pair";
const brows = keyboard && process.env.E2E_VISION === "brows";
const detector = keyboard && process.env.E2E_VISION === "detector";
const objects = detector || (keyboard && process.env.E2E_VISION === "objects");
const OUT = path.join(ROOT, "e2e-output", keyboard ? `${detector ? "detector" : objects ? "objects" : brows ? "brows" : pair ? "pair" : "keyboard"}-${language}` : "");
const PORT = Number(process.env.E2E_PORT || 5079);
const AI_PORT = PORT + 100;
const BASE = `http://127.0.0.1:${PORT}`;
const CLIPS = ["tears-of-steel_demo-clip_5min.mp4", "sintel_demo-clip_5min.mp4", "night-of-the-living-dead_demo-clip_5min.mp4"];
const PASSWORD = "e2e owner password";

function log(...a) { console.log("[e2e]", ...a); }

function makeClips(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const first = path.join(dir, CLIPS[0]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error",
    "-f", "lavfi", "-i", "testsrc=size=320x180:rate=24", "-f", "lavfi", "-i", "sine=frequency=330:sample_rate=48000",
    // A cut every 10 s (a full-frame colour switches on and off) and a short loud sound every 15 s,
    // so the editor finds moments to offer (cuts and sound hits).
    "-vf", "drawbox=x=0:y=0:w=iw:h=ih:color=navy:t=fill:enable='lt(mod(t,20),10)'",
    "-af", "volume='if(lt(mod(t,15),0.3),10,0.3)':eval=frame",
    "-t", "300", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "35", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", first]);
  for (const c of CLIPS.slice(1)) fs.copyFileSync(first, path.join(dir, c));
}

/** A stand-in for the AI: answers every draft request with a short description, and every review with a score. */
function fakeAi() {
  const lines = ["She glances over her shoulder.", "Rain streaks the window.", "He grips the railing.", "Sparks rain down."];
  const reviews = ['{"score": 96, "reasons": []}', '{"score": 72, "reasons": ["The frames don\'t show the railing."]}'];
  let n = 0, r = 0;
  return http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => { body += d; });
    req.on("end", () => {
      const content = body.includes("JSON only") ? reviews[r++ % reviews.length] : lines[n++ % lines.length];
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ id: "e2e", object: "chat.completion", created: 0, model: "gpt-4o",
        choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
        usage: { prompt_tokens: 6000, completion_tokens: 12, total_tokens: 6012 } }));
    });
  }).listen(AI_PORT, "127.0.0.1");
}

function startApp(clipsDir) {
  const env = { ...process.env };
  for (const k of ["S3_BUCKET_NAME", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN", "DATABASE_URL",
    "ANTHROPIC_API_KEY", "AIAD_ANTHROPIC_API_KEY", "GEMINI_API_KEY"]) delete env[k];
  Object.assign(env, {
    NODE_ENV: "development", PORT: String(PORT), DATABASE_URL: "",
    OPENAI_API_KEY: "sk-e2e-dummy", OPENAI_BASE_URL: `http://127.0.0.1:${AI_PORT}/v1`, AI_DESCRIPTION_PROVIDER: "openai",
    TTS_ENGINE: "silent", AIAD_OWNER_USERNAME: "studio-owner", AIAD_OWNER_PASSWORD: PASSWORD,
    DEMO_CLIPS_DIR: clipsDir, NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost",
  });
  if (detector) env.NARRATECUE_OBJECT_DETECTOR = "yolox-tiny";
  const app = spawn(process.execPath, [path.join(ROOT, "node_modules/tsx/dist/cli.mjs"), "server/index.ts"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  const logFile = fs.createWriteStream(path.join(OUT, "server.log"));
  app.stdout.pipe(logFile); app.stderr.pipe(logFile);
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("The app didn't start within 90 s (see e2e-output/server.log)")), 90_000);
    app.stdout.on("data", (d) => { if (String(d).includes("serving on")) { clearTimeout(t); resolve(app); } });
    app.on("exit", (code) => { clearTimeout(t); reject(new Error(`The app stopped (code ${code}); see e2e-output/server.log`)); });
  });
}

async function run() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const clipsDir = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-clips-"));
  if (!keyboard) { log("making demo clips"); makeClips(clipsDir); }
  const ai = fakeAi();
  log("starting the app"); const app = await startApp(clipsDir);
  let browser;
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, name) });
  // Close-ups of new features for the "What's new" deck (never fail the check).
  const feature = async (loc, name) => { try { await loc.first().scrollIntoViewIfNeeded(); await loc.first().screenshot({ path: path.join(OUT, "feature-" + name) }); } catch (e) { log("no close-up", name, e.message); } };
  let page;
  try {
    browser = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM_PATH || undefined });
    page = await (await browser.newContext({ viewport: { width: 1400, height: 950 }, deviceScaleFactor: 2 })).newPage();
    page.on("pageerror", (e) => log("page error:", e.message));
    await page.goto(BASE + (keyboard ? "/?lang=" + language : "/"));
    await page.fill("input[type=password]", PASSWORD);
    await page.locator("input").first().fill("studio-owner");
    await Promise.all([page.waitForResponse((r) => r.url().includes("/api/auth/login")), page.keyboard.press("Enter")]);

    log("one drop: video + WebVTT captions + a PDF");
    const dropDir = clipsDir;
    const fixture = keyboard && process.env.E2E_VISION === "1"
      ? "nullsrc=s=1220x180:r=24:d=20,geq=lum='mod(floor(X/10)*floor(Y/10)*19,210)+20':cb='128':cr='128',crop=320:180:'t*44':0"
      : "testsrc=size=320x180:rate=24";
    // Optional local interaction check. Intel IoT DevKit sample videos, CC BY 4.0.
    // Mask the lead-in through 7s so the first selectable cut precedes the paired turn.
    const input = ["-f", "lavfi", "-i", fixture];
    if (pair || brows || objects) {
      const [name, sha] = require("../golden/vision/labels.json").files[objects ? "d" : "c"];
      const source = path.join(ROOT, "golden/.cache/vision", name);
      if (require("node:crypto").createHash("sha256").update(fs.readFileSync(source)).digest("hex") !== sha)
        throw new Error("Unexpected visual review sample");
      input.splice(0, input.length, "-ss", objects ? "58.5" : brows ? "64" : "115", "-i", source);
    }
    const mask = pair || brows || objects ? "lt(t,7)" : "lt(mod(t,2),1)";
    // Stress fixture only. Overlay separate recorded speech for the local timing check.
    let sound = ["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000"];
    if (detector) {
      const [name, sha] = require("../golden/vision/detector.json").files.i;
      const source = path.join(ROOT, "golden/.cache/vision", name);
      if (require("node:crypto").createHash("sha256").update(fs.readFileSync(source)).digest("hex") !== sha)
        throw new Error("Unexpected speech sample");
      sound = ["-i", source];
    }
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...input, ...sound,
      ...(pair || brows || objects ? ["-map", "0:v:0", "-map", "1:a:0"] : []),
      ...(keyboard ? ["-vf", `${objects ? "scale=720:406," : ""}drawbox=color=white:t=fill:enable='${mask}'`] : []),
      "-t", "20", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(dropDir, "drop-test.mp4")]);
    fs.writeFileSync(path.join(dropDir, "drop-test.vtt"), "WEBVTT\n\n00:01.000 --> 00:03.000\n<v Ana>Are you coming?\n\n00:08.000 --> 00:10.000\n<v Ben>In a minute.\n\n00:14.000 --> 00:16.000\n<v Ana>We're late.\n");
    fs.writeFileSync(path.join(dropDir, "drop-test notes.pdf"), "%PDF-1.4 notes");
    if (keyboard) {
      const files = ["drop-test.mp4", "drop-test.vtt"].map(n => path.join(dropDir, n));
      return await require("./keyboard-review.cjs")(page, files, OUT, language);
    }
    const takeAudioCalls = [], listenCalls = [];
    page.on("request", (r) => {
      if (/\/takes\/\d+\/audio$/.test(r.url())) takeAudioCalls.push(r.url());
      if (/\/listen$/.test(r.url())) listenCalls.push(r.url());
    });
    const transcribeCalls = [];
    page.on("request", (r) => { if (/\/api\/files\/\d+\/transcribe/.test(r.url())) transcribeCalls.push(r.url()); });
    await page.getByLabel("Choose a video and its files").setInputFiles(["drop-test.mp4", "drop-test.vtt", "drop-test notes.pdf"].map((n) => path.join(dropDir, n)));
    await page.getByText(/WebVTT captions/).waitFor({ timeout: 30_000 });
    await feature(page.locator("ul, ol").filter({ hasText: "drop-test.vtt" }).filter({ hasText: "drop-test notes.pdf" }).last(), "one-drop-checklist.png");
    // Preview from this computer while it uploads (Update 97): opens by itself for one video.
    await page.getByRole("button", { name: "Add to library" }).click();
    {
      const pv = page.getByTestId("local-preview"), no = page.getByTestId("local-preview-cant-play");
      await Promise.race([pv.waitFor({ timeout: 20_000 }), no.waitFor({ timeout: 20_000 })]);
      const state = (await no.count()) ? "this browser can't play it (message shown)"
        : await pv.evaluate((v) => new Promise((r) => { if (v.readyState >= 1) return r("playable, " + Math.round(v.duration) + " s"); v.onloadedmetadata = () => r("playable, " + Math.round(v.duration) + " s"); v.onerror = () => r("error"); setTimeout(() => r("no metadata yet"), 8000); }));
      log("local preview:", state);
      await feature(page.locator("li").filter({ has: page.getByTestId("local-preview-toggle") }).first(), "ingest-preview.png");
    }
    await page.getByText(/Its captions are its transcript/).waitFor({ timeout: 60_000 });
    await page.getByText("Kept with the project.").waitFor({ timeout: 60_000 });
    await shot(page, "0-one-drop.png");
    await feature(page.getByRole("dialog"), "cast-from-subtitles.png");
    if (transcribeCalls.length) throw new Error("Captions came with the video, yet it was sent for paid transcription");
    await page.keyboard.press("Escape"); // the cast window opens by itself for one ready video
    await page.waitForTimeout(500);
    await page.keyboard.press("Escape");
    await page.getByText("1 attachment").first().waitFor({ timeout: 30_000 });
    await feature(page.locator("div.rounded-lg, [class*=card]").filter({ hasText: "1 attachment" }).filter({ hasText: "drop-test" }).last(), "attachment-on-card.png");

    log("picking a demo project");
    await page.getByRole("button", { name: "Add a demo project" }).first().click();
    await page.getByRole("radio", { name: "Tears of Steel" }).waitFor({ timeout: 30_000 });
    await feature(page.getByRole("dialog"), "demo-picker.png");
    await page.getByRole("radio", { name: "Tears of Steel" }).click();
    await page.getByRole("button", { name: "Add this demo" }).click();
    await page.getByRole("button", { name: "Auto for Tears of Steel (demo)" }).waitFor({ timeout: 60_000 });
    if (await page.getByRole("button", { name: "Auto for Sintel (demo)" }).count()) throw new Error("Picking one demo added the others too");
    // Picked once: it shows as already in the library, and the next free film is chosen.
    await page.getByRole("button", { name: "Add a demo project" }).first().click();
    await page.getByRole("dialog").getByText("In your library").waitFor({ timeout: 30_000 });
    if ((await page.getByRole("radio", { name: "Sintel" }).getAttribute("aria-checked")) !== "true") throw new Error("The picker didn't move on to the next free demo");
    await page.keyboard.press("Escape");
    await shot(page, "1-library.png");

    log("Auto -> cast");
    await page.getByRole("button", { name: "Auto for Tears of Steel (demo)" }).click();
    await page.getByRole("button", { name: "Open the cast" }).click({ timeout: 60_000 });
    await page.getByRole("button", { name: "Save and approve" }).waitFor({ timeout: 60_000 });
    await shot(page, "2-cast.png");
    await page.getByRole("button", { name: "Save and approve" }).click();

    log("starting Auto (in the Library)");
    await page.getByRole("button", { name: "Start Auto" }).waitFor({ timeout: 60_000 });
    await feature(page.getByRole("dialog"), "auto-quality-in-window.png");
    const editorOpened = page.waitForURL(/\/enhanced-script-editor\/\d+/, { timeout: 300_000 });
    await page.getByRole("button", { name: "Start Auto" }).click({ timeout: 60_000 });
    // Auto works on the Library card; the editor isn't shown half-filled.
    await page.getByText("Preparing the editor…").first().waitFor({ timeout: 60_000 });
    await page.getByText(/^Drafting \d+ of \d+$/).waitFor({ timeout: 60_000 });
    await shot(page, "3-progress.png");
    await feature(page.getByTestId("auto-progress").first().locator("xpath=.."), "preparing-editor-card.png");
    // Opening the editor meanwhile (a second tab) shows the progress, not the editor.
    const projectId = await page.locator("[id^=project-]").filter({ hasText: "Tears of Steel" }).first().getAttribute("id");
    const other = await page.context().newPage();
    await other.setViewportSize({ width: 1400, height: 950 });
    await other.goto(`${BASE}/enhanced-script-editor/${projectId.replace("project-", "")}`);
    await other.getByText("Preparing the editor…").waitFor({ timeout: 30_000 });
    if (await other.getByRole("button", { name: "Approve", exact: true }).count()) throw new Error("The editor showed while Auto was still working");
    await other.screenshot({ path: path.join(OUT, "feature-editor-gate.png") });
    await other.close();
    // Done and checked (every line voiced, AD track built): the editor opens by itself.
    await editorOpened;
    await page.getByRole("button", { name: "Take 1", exact: true }).first().waitFor({ timeout: 60_000 });
    if (await page.getByText("Not voiced yet").count()) throw new Error("The editor opened with lines not voiced yet");
    await page.waitForTimeout(1000);
    await shot(page, "4-done.png");
    // Close-up: the Fast / Best switch beside Auto in the toolbar.
    try {
      const a = await page.getByRole("button", { name: "Auto", exact: true }).first().boundingBox();
      const q = await page.getByRole("radiogroup", { name: "AI quality for drafts" }).first().boundingBox();
      if (a && q) {
        const x = Math.max(0, Math.min(a.x, q.x) - 12), y = Math.max(0, Math.min(a.y, q.y) - 12);
        await page.screenshot({ path: path.join(OUT, "feature-quality-beside-auto.png"),
          clip: { x, y, width: Math.max(a.x + a.width, q.x + q.width) - x + 12, height: Math.max(a.y + a.height, q.y + q.height) - y + 12 } });
      }
    } catch (e) { log("no close-up", "quality-beside-auto", e.message); }
    // Nothing plays by itself when the editor opens.
    if (!(await page.locator("video").first().evaluate((v) => v.paused))) throw new Error("The video started playing by itself");

    // Auto voiced take 1 of every line: the badge says so, and Play uses it without making a new take.
    await page.getByRole("button", { name: "Take 1", exact: true }).first().waitFor({ timeout: 30_000 });
    await feature(page.getByRole("button", { name: "Approve", exact: true }).first().locator("xpath=.."), "take-badge-and-approve.png");
    const firstCard = page.locator("[data-segment-id]").filter({ has: page.getByRole("button", { name: "Approve", exact: true }) }).first();
    const firstId = await firstCard.getAttribute("data-segment-id");
    // Playback speed (PR 61): Play fetches take 1 from its own cacheable address (or already has it,
    // fetched ahead when the editor opened), and never asks Listen to voice anything.
    const listenBefore = listenCalls.length;
    await firstCard.getByRole("button", { name: "Play", exact: true }).click();
    await firstCard.getByRole("button", { name: "Stop", exact: true }).waitFor({ timeout: 60_000 });
    log("play: take audio fetched", takeAudioCalls.length, "times; listen calls", listenCalls.length - listenBefore);
    if (listenCalls.length > listenBefore) throw new Error("Play asked Listen for a line that already has take 1");
    if (takeAudioCalls.length === 0) throw new Error("Play didn't use the take's own audio address");
    await page.waitForTimeout(500);
    // One voice at a time: while a line previews, the AD track under the video stays silent.
    const adPlaying = await page.evaluate(() => [...document.querySelectorAll("audio")].some((a) => !a.paused));
    if (adPlaying) throw new Error("The AD track played along with the line preview");
    // Approve moves on to the next line to review.
    await firstCard.getByRole("button", { name: "Approve", exact: true }).click();
    await page.waitForFunction((id) => {
      const el = document.activeElement;
      return !!el && el.hasAttribute("data-segment-id") && el.getAttribute("data-segment-id") !== id;
    }, firstId, { timeout: 15_000 });
    // Approving a line further down moves to the NEXT line to review, not back to the top.
    {
      const pending = page.locator("[data-segment-id]").filter({ has: page.getByRole("button", { name: "Approve", exact: true }) });
      await page.waitForTimeout(1500); // the first approval has refreshed the list
      const ids = await pending.evaluateAll((els) => els.map((e) => e.getAttribute("data-segment-id")));
      if (ids.length >= 4) {
        const mid = page.locator(`[data-segment-id="${ids[2]}"]`); // by id: the list shrinks as lines are approved
        await mid.scrollIntoViewIfNeeded();
        await mid.getByRole("button", { name: "Approve", exact: true }).click();
        await page.waitForTimeout(2500);
        const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-segment-id"));
        const inView = await page.evaluate(() => {
          const box = document.querySelector("[data-segment-id]")?.closest(".overflow-y-auto");
          const r = box.getBoundingClientRect();
          return [...document.querySelectorAll("[data-segment-id]")].filter((e) => { const b = e.getBoundingClientRect(); return b.top >= r.top && b.bottom <= r.bottom; }).map((e) => e.getAttribute("data-segment-id"));
        });
        log("approve mid:", ids[2], "-> focused", focused, "expected", ids[3], "in view", inView.join(","));
        if (focused !== ids[3] || !inView.includes(ids[3])) throw new Error(`Approve went to line ${focused} (in view: ${inView.join(",")}), not the next one to review (${ids[3]})`);
      }
    }

    // Review navigator: "To review: n of N" with next / previous.
    {
      const counter = page.getByTestId("review-counter");
      await page.getByRole("button", { name: "Next line to review" }).click();
      await page.waitForFunction(() => /To review: \d+ of \d+/.test(document.querySelector("[data-testid=review-counter]")?.textContent ?? ""), null, { timeout: 10_000 });
      log("navigator:", await counter.innerText());
      await feature(page.getByRole("toolbar", { name: "Review" }), "review-row.png");
      // The panels fill the screen below the two-row header, without running off the bottom.
      const fits = async () => page.evaluate(() => {
        const g = document.querySelector("[data-panel-group]");
        return g ? (window.scrollTo(0, 0), Math.round(g.getBoundingClientRect().bottom) - window.innerHeight) : 999;
      });
      await page.waitForTimeout(500);
      if (Math.abs(await fits()) > 2) {
        const why = await page.evaluate(() => {
          const g = document.querySelector("[data-panel-group]"), h = document.querySelector(".sticky.top-0.z-50");
          return { group: g.getBoundingClientRect().toJSON(), header: h.getBoundingClientRect().toJSON(), style: g.getAttribute("style"), scrollY: window.scrollY, inner: window.innerHeight, docH: document.documentElement.scrollHeight };
        });
        throw new Error(`The editor panels don't fit the screen (off by ${await fits()} px): ${JSON.stringify(why)}`);
      }
      // View filter: AD only hides dialogue; Dialogue only hides AD; Both shows all.
      const filter = page.getByRole("radiogroup", { name: "Show lines" });
      await filter.getByRole("radio", { name: "AD", exact: true }).click();
      if (await page.locator("[data-segment-id]").filter({ hasText: "You're a jerk, Thom." }).count()) throw new Error("AD only still shows dialogue");
      await filter.getByRole("radio", { name: "Dialogue", exact: true }).click();
      if (await page.getByRole("button", { name: "Approve", exact: true }).count()) throw new Error("Dialogue only still shows AD lines");
      await filter.getByRole("radio", { name: "Both", exact: true }).click();
      // Each AD line shows its rule score.
      await page.locator("[data-segment-id]").getByText(/^\d+%/).first().waitFor({ timeout: 10_000 });
      await feature(page.locator("[data-segment-id]").filter({ has: page.getByRole("button", { name: "Approve", exact: true }) }).first(), "score-on-line.png");
      // Optional AI review: the cost is shown first; each line then gets an AI score.
      await page.getByRole("button", { name: "AI review", exact: true }).click();
      await page.getByRole("alertdialog").waitFor({ timeout: 10_000 });
      const costText = await page.getByRole("alertdialog").innerText();
      if (!/paid AI: about \d+ cents for \d+ lines/.test(costText)) throw new Error("The AI review doesn't show its cost first: " + costText);
      await feature(page.getByRole("alertdialog"), "ai-review-cost.png");
      await page.getByRole("alertdialog").getByRole("button", { name: "Run the AI review" }).click();
      await page.getByText(/^AI review done: \d+ lines scored$/).first().waitFor({ timeout: 60_000 });
      await page.getByTestId("ai-score").first().waitFor({ timeout: 10_000 });
      log("AI scores:", await page.getByTestId("ai-score").count());
      await feature(page.locator("[data-segment-id]").filter({ has: page.getByTestId("ai-score") }).first(), "ai-score-on-line.png");
      // Approve all at or above the level (the stricter of rule and AI score): lines below it stay to review.
      const before = await page.getByRole("button", { name: "Approve", exact: true }).count();
      await page.getByRole("button", { name: "Approve all ≥" }).click();
      await page.getByRole("alertdialog").waitFor({ timeout: 10_000 });
      await feature(page.getByRole("alertdialog"), "approve-all-confirm.png");
      await page.getByRole("alertdialog").getByRole("button", { name: /^Approve \d+ lines$/ }).click();
      await page.getByText(/^\d+ lines approved$/).first().waitFor({ timeout: 15_000 });
      await page.waitForTimeout(1500);
      const after = await page.getByRole("button", { name: "Approve", exact: true }).count();
      const below = await page.locator("[data-segment-id]").filter({ hasText: /below your level/ }).count();
      log("approve all:", before, "->", after, "left; below level:", below);
      if (after >= before) throw new Error("Approve all approved nothing");
      if (after !== below) throw new Error(`Lines left to review (${after}) should be exactly those below the level (${below})`);
    }
    // Timing to the action (PR 69): cuts and sound hits in the film are offered as places to start a line.
    {
      const pidM = projectId.replace("project-", "");
      for (let t = 0; t < 60; t++) {
        const m = await page.evaluate(async (id) => (await fetch(`/api/script/${id}/moments`)).json(), pidM);
        if (m.ready) { log("moments:", m.cutsMs.length, "cuts,", m.hitsMs.length, "sound hits"); if (!m.cutsMs.length || !m.hitsMs.length) throw new Error("No cuts or sound hits found in the test clip"); break; }
        if (m.failed || t === 59) throw new Error("Looking for cuts and sounds didn't finish");
        await page.waitForTimeout(1000);
      }
      await page.reload();
      const adCard = page.locator("[data-segment-id]").filter({ has: page.getByTitle("Change the timing of this line") }).first();
      await adCard.getByTitle("Change the timing of this line").click();
      const chips = adCard.getByTestId("line-moments");
      await chips.locator("[data-testid^=moment-]").first().waitFor({ timeout: 20_000 });
      await feature(chips.locator("xpath=.."), "timing-moments.png");
      // Sounds under dialogue (PR 70): hidden until the writer ticks the switch; remembered in the browser.
      {
        const all = chips.getByTestId("moments-under-dialogue");
        if (await all.isChecked()) throw new Error("Sounds under dialogue should be hidden by default");
        const shown = await chips.locator("[data-testid^=moment-]").count();
        await all.check();
        const withAll = await chips.locator("[data-testid^=moment-]").count();
        log("moments near the line:", shown, "-> with sounds under dialogue:", withAll);
        if (withAll < shown) throw new Error("Ticking sounds under dialogue hid moments");
        await feature(chips, "moments-under-dialogue.png");
        await all.uncheck();
      }
      const before = await adCard.getByTitle("Change the timing of this line").innerText();
      const chip = chips.locator("[data-testid^=moment-]:not([disabled])").first();
      const label = await chip.innerText();
      await chip.click();
      for (let t = 0; t < 20 && (await adCard.getByTitle("Change the timing of this line").innerText()) === before; t++) await page.waitForTimeout(250);
      const after = await adCard.getByTitle("Change the timing of this line").innerText();
      log("snap to", label.trim(), ":", before, "->", after);
      if (after === before && !(await adCard.getByRole("alert").count())) throw new Error("Starting the line at a moment didn't move it or say why");
    }
    // "+" between lines (Update 96): a new description line opens ready to type, or the app says why not.
    {
      const before = await page.locator("[data-segment-id]").count();
      await page.getByTestId("insert-line-button").first().click({ force: true });
      const box = page.locator("textarea");
      const grew = () => page.waitForFunction((n) => document.querySelectorAll("[data-segment-id]").length > n, before, { timeout: 20_000 });
      await Promise.race([grew(), page.getByTestId("insert-line-no-room").first().waitFor({ timeout: 20_000 })]);
      if (await page.getByTestId("insert-line-no-room").count()) {
        log("+ at the top: no room —", (await page.getByTestId("insert-line-no-room").first().innerText()).split("\n")[0]);
        await feature(page.getByTestId("insert-line-no-room"), "insert-line-no-room.png");
        const borrow = page.locator("[data-testid^=insert-line-borrow-]");
        if (await borrow.count()) { await borrow.first().click(); await grew(); }
      }
      const after = await page.locator("[data-segment-id]").count();
      log("+ at the top: lines", before, "->", after);
      if (after <= before && !(await page.getByTestId("insert-line-no-room").count())) throw new Error("+ added no line and said nothing");
      if (after > before) await feature(page.locator("[data-segment-id]").filter({ has: box }).first(), "insert-line-new.png");
      await page.keyboard.press("Escape");
    }
    // Subtitles to Netflix rules (PR 71): the dialog checks the cues and lists what still breaks the rules.
    {
      await page.getByRole("button", { name: "More exports" }).click();
      await page.getByRole("menuitem", { name: /Subtitles to Netflix rules/ }).click();
      const check = page.getByTestId("subtitle-check");
      await check.getByText(/\d+ subtitles/).waitFor({ timeout: 20_000 });
      await page.getByRole("button", { name: "Dialogue + AD" }).click();
      await check.getByText(/\d+ subtitles/).waitFor({ timeout: 20_000 });
      log("subtitles:", (await check.innerText()).split("\n")[0]);
      await feature(page.getByRole("dialog"), "subtitles-netflix.png");
      const dl = page.waitForEvent("download", { timeout: 15_000 });
      await page.getByTestId("subtitle-download").click();
      const name = (await dl).suggestedFilename();
      if (!/Subtitles with AD - Netflix EN - DRAFT\.srt$/.test(name)) throw new Error("Unexpected subtitle file name: " + name);
      // Languages as data (rules engine S2): Spanish (Latin America) SDH reads at 17 a second; the file says so.
      await page.getByTestId("subtitle-language").selectOption("es-419");
      await page.getByTestId("subtitle-kind-sdh").click();
      await page.getByRole("button", { name: "Adults (17 a second)" }).waitFor();
      await check.getByText(/\d+ subtitles/).waitFor({ timeout: 20_000 });
      await feature(page.getByRole("dialog"), "subtitles-languages.png");
      const dlEs = page.waitForEvent("download", { timeout: 15_000 });
      await page.getByTestId("subtitle-download").click();
      const esName = (await dlEs).suggestedFilename();
      if (!/Subtitles with AD - Netflix es-419 SDH - DRAFT\.srt$/.test(esName)) throw new Error("Unexpected Spanish subtitle file name: " + esName);
      log("subtitles es-419 SDH:", esName);
      await page.getByTestId("subtitle-language").selectOption("en-US");
      // Broadcast captions (Update 88): SCC on CC1, checked and downloaded.
      await page.getByTestId("subtitle-format-scc").click();
      await check.getByText(/\d+ subtitles/).waitFor({ timeout: 20_000 });
      await feature(page.getByRole("dialog"), "subtitles-scc.png");
      const dl2 = page.waitForEvent("download", { timeout: 15_000 });
      await page.getByTestId("subtitle-download").click();
      const scc = await dl2;
      if (!/Broadcast CC1 - DRAFT\.scc$/.test(scc.suggestedFilename())) throw new Error("Unexpected SCC file name: " + scc.suggestedFilename());
      const sccText = require("fs").readFileSync(await scc.path(), "utf8");
      if (!sccText.startsWith("Scenario_V1.0")) throw new Error("SCC file doesn't start with Scenario_V1.0");
      log("scc:", sccText.split("\n").filter((l) => /^\d/.test(l)).length, "timed lines");
      await page.keyboard.press("Escape");
    }
    // Split dialogue (Update 89): the window explains the free background split and offers the button.
    {
      await page.getByRole("button", { name: "More exports" }).click();
      await page.getByTestId("menu-split-dialogue").click();
      await page.getByTestId("dialogue-stem-start").waitFor({ timeout: 10_000 });
      await feature(page.getByRole("dialog"), "split-dialogue.png");
      await page.keyboard.press("Escape");
    }
    // Finalize (owner, Dec 6, 2026): Lock all approved and Fix in the Final export window, then Finalize
    // in the top bar opens +AD and AD only in the Library. Lines Approve all left are approved here
    // through the app's own route, as a person would after reviewing them.
    const pid = projectId.replace("project-", "");
    let finalized = false;
    {
      await page.getByTestId("finalize").click();
      await page.getByText("Not ready to finalize").first().waitFor({ timeout: 15_000 });
      await page.getByRole("dialog").waitFor({ timeout: 10_000 }); // Finalize opened Final export with what's left
      await page.evaluate((id) => fetch(`/api/script/${id}/approve-all`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ min: 0 }) }), pid);
      await page.getByRole("dialog").getByRole("button", { name: "Check again" }).click();
      const lockAll = page.getByTestId("lock-all-approved");
      await lockAll.waitFor({ timeout: 15_000 });
      await feature(lockAll.locator("xpath=.."), "final-export-lock-all.png");
      await lockAll.click();
      await page.getByText(/^\d+ lines? locked$/).first().waitFor({ timeout: 30_000 });
      const fix = page.getByTestId("fix-lead-in");
      for (let i = 0; i < 5 && (await fix.count()); i++) {
        if (i === 0) await feature(fix.first().locator("xpath=.."), "final-export-fix-lead-in.png");
        await fix.first().click();
        await page.getByText("Moved to 0.5 s").first().waitFor({ timeout: 15_000 });
        await page.waitForTimeout(800);
      }
      let check = await page.evaluate((id) => fetch(`/api/script/${id}/final-check`, { credentials: "include" }).then((r) => r.json()), pid);
      log("final check after Lock all approved:", check.readyAudio ? "ready" : check.items.filter((i) => i.severity === "block").map((i) => i.code).join(", "));
      // Test data only: a demo line that's still too long for its time is emptied (unlocked first), so
      // the rest of the flow can be checked. A person would shorten it instead.
      if (!check.readyAudio) {
        const ids = [...new Set(check.items.filter((i) => i.severity === "block" && i.segmentId).map((i) => i.segmentId))];
        await page.evaluate(async ({ id, ids }) => {
          for (const s of ids) {
            await fetch(`/api/script/${id}/segments/${s}/unlock`, { method: "POST", credentials: "include" });
            await fetch(`/api/script/${id}/segments/${s}`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ description: "" }) });
          }
        }, { id: pid, ids });
        check = await page.evaluate((id) => fetch(`/api/script/${id}/final-check`, { credentials: "include" }).then((r) => r.json()), pid);
        log("after emptying", ids.length, "test line(s):", check.readyAudio ? "ready" : check.items.filter((i) => i.severity === "block").map((i) => i.code).join(", "));
      }
      await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
      await page.getByRole("dialog").waitFor({ state: "hidden", timeout: 10_000 });
      if (check.readyAudio) {
        await page.getByTestId("finalize").click();
        await page.getByText("Finalized", { exact: true }).first().waitFor({ timeout: 15_000 });
        await page.waitForFunction(() => document.querySelector("[data-testid=finalize]")?.getAttribute("aria-pressed") === "true", null, { timeout: 30_000 });
        await feature(page.getByTestId("finalize"), "finalize-button.png");
        finalized = true;
      } else log("not finalized: the Library checks the greyed buttons only");
    }
    // The video plays in the page on phones, never full screen.
    if (!(await page.locator("video").first().evaluate((v) => v.playsInline))) throw new Error("The editor's video isn't set to play inline");
    // The editor on a phone: video on top, lines below.
    let phoneOff = 0;
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(1000);
      await page.screenshot({ path: path.join(OUT, "feature-phone-editor.png") });
      phoneOff = await page.evaluate(() => {
        const g = document.querySelector("[data-panel-group]");
        return g ? (window.scrollTo(0, 0), Math.round(g.getBoundingClientRect().bottom) - window.innerHeight) : 999;
      });
      log("phone: panels off by", phoneOff, "px");
    } catch (e) { log("no close-up", "phone-editor", e.message); }
    if (Math.abs(phoneOff) > 2) throw new Error(`On a phone the editor panels don't fit the screen (off by ${phoneOff} px)`);
    // Phone fixes (owner, Dec 6, 2026): nothing wider than the screen, the account bar folded,
    // the toolbar on its own row with its arrows beside it.
    const wider = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const editorWider = await wider();
    log("phone: editor wider than the screen by", editorWider, "px");
    // Positioned elements (screen-reader labels too) can poke out of a sideways-scrolling row.
    if (editorWider > 1) log("past the edge:", await page.evaluate(() => [...document.body.querySelectorAll("*")]
      .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && ["absolute", "fixed"].includes(getComputedStyle(e).position))
      .slice(0, 8).map((e) => e.tagName + "." + String(e.className).slice(0, 60))));
    if (editorWider > 1) throw new Error(`On a phone the editor is wider than the screen (by ${editorWider} px)`);
    if (await page.getByTestId("account-bar").isVisible()) throw new Error("On a phone the account bar should be folded into its button");
    await page.addStyleTag({ content: "ol[tabindex='-1'].fixed { display: none !important; }" }); // hide toasts for the close-up
    await feature(page.locator("div.sticky.z-50").first(), "phone-editor-header.png");
    // iPhone fixes (PR 67): the video can be folded away on a phone, and it comes back.
    const fold = page.getByTestId("video-fold");
    await feature(fold.locator("xpath=.."), "phone-video-fold.png");
    const videoH = () => page.locator("video").first().evaluate((v) => Math.round((v.closest("[data-panel]") ?? v).getBoundingClientRect().height));
    const before = await videoH();
    await fold.click();
    await page.waitForTimeout(400);
    const folded = await videoH();
    log("phone: video panel height", before, "→ folded", folded);
    if (!(folded < before / 4)) throw new Error(`Hide video didn't fold the video (${before} → ${folded} px)`);
    await fold.click();
    await page.waitForTimeout(400);
    if ((await videoH()) < before / 2) throw new Error("Show video didn't bring the video back");
    await page.goto(BASE + "/");
    await page.getByRole("button", { name: /^Cast for Tears of Steel/ }).waitFor({ timeout: 30_000 });
    const homeWider = await wider();
    log("phone: home wider than the screen by", homeWider, "px");
    if (homeWider > 1) throw new Error(`On a phone the home page is wider than the screen (by ${homeWider} px)`);
    await page.screenshot({ path: path.join(OUT, "feature-phone-home-header.png"), clip: { x: 0, y: 0, width: 390, height: 120 } });
    // The brand stripe stays on top while the page scrolls (PR 67).
    const stripeTop = await page.evaluate(async () => {
      window.scrollTo(0, 600); await new Promise((r) => setTimeout(r, 200));
      const t = document.querySelector(".brand-stripe")?.getBoundingClientRect().top ?? 999;
      window.scrollTo(0, 0); return Math.round(t);
    });
    log("phone: brand stripe top after scrolling", stripeTop);
    if (stripeTop !== 0) throw new Error(`The brand stripe scrolled away (top ${stripeTop} px)`);
    await feature(page.locator("[id^=project-]").filter({ hasText: "Tears of Steel" }), "phone-library-card.png");
    // Sound choice on the card (owner, Dec 6, 2026): Original / +AD / AD only; the last two open after Finalize.
    const tosCard = page.locator("[id^=project-]").filter({ hasText: "Tears of Steel" }).first();
    if (await tosCard.locator("video").count()) {
      await tosCard.getByTestId("library-sound").waitFor({ timeout: 30_000 });
      // Subtitles on the card's player (owner, Dec 7, 2026): one switch under each sound; one track at a time,
      // so the player's own menu shows just Off / Subtitles.
      await tosCard.getByTestId("library-subtitles-original").click();
      await tosCard.locator("video track").waitFor({ state: "attached", timeout: 10_000 });
      const tracks = await tosCard.locator("video track").evaluateAll((ts) => ts.map((t) => t.getAttribute("src")));
      log("library subtitles (Original):", tracks.join(", "));
      if (tracks.length !== 1 || !/mode=dialogue/.test(tracks[0])) throw new Error(`Original's subtitles should be the dialogue: ${tracks}`);
      await feature(tosCard.getByTestId("library-subtitles").locator("xpath=.."), "library-subtitles-switches.png");
      const adSrc = tracks[0].replace("mode=dialogue", "mode=ad");
      const adVtt = await page.evaluate(async (src) => (await fetch(src)).text(), adSrc);
      const firstCue = /(\d\d):(\d\d):(\d\d)\.(\d{3}) --> (\d\d):(\d\d):(\d\d)\.(\d{3})\n(\[.+\])/.exec(adVtt);
      if (!adVtt.startsWith("WEBVTT") || !firstCue) throw new Error("The AD only captions have no descriptions");
      log("library AD caption:", firstCue[0].replace("\n", " "));
      const longest = Math.max(...adVtt.split("\n").filter((l) => l.startsWith("[")).map((l) => l.length));
      if (longest > 90) throw new Error(`An AD caption is ${longest} characters long: long descriptions should be split`);
      await tosCard.getByTestId("library-subtitles-original").click();
      await tosCard.locator("video track").waitFor({ state: "detached", timeout: 5_000 }).catch(() => { throw new Error("Subtitles off should remove the track"); });
      if (!finalized) {
        if (!(await tosCard.getByTestId("library-sound-with_ad").isDisabled())) throw new Error("+AD should be off until the project is finalized");
        await tosCard.getByTestId("library-sound-not-ready").waitFor({ timeout: 10_000 });
        await feature(tosCard.getByTestId("library-sound").locator("xpath=.."), "library-sound-not-ready.png");
      } else {
        // The track is built again from the locked takes after Finalize.
        for (let t = 0; t < 120 && (await tosCard.getByTestId("library-sound-ad_only").isDisabled()); t++) await page.waitForTimeout(1000);
        if (await tosCard.getByTestId("library-sound-ad_only").isDisabled()) throw new Error("+AD and AD only didn't open after Finalize");
        await tosCard.getByTestId("library-sound-ad_only").click();
        if (!(await tosCard.locator("video").evaluate((v) => v.muted))) throw new Error("AD only should mute the video's own sound");
        await tosCard.getByTestId("library-sound-original").click();
        if (await tosCard.locator("video").evaluate((v) => v.muted)) throw new Error("Original should play the video's own sound");
        // AD only's Subtitles switch picks AD only and shows the descriptions, split to follow the voice.
        await tosCard.getByTestId("library-subtitles-ad_only").click();
        const src = await tosCard.locator("video track").getAttribute("src");
        if (!/mode=ad\b/.test(src)) throw new Error("AD only's subtitles should be the descriptions: " + src);
        if (!(await tosCard.locator("video").evaluate((v) => v.muted))) throw new Error("AD only's Subtitles switch should pick AD only");
        try {
          const vtt = await page.evaluate(async (u) => (await fetch(u)).text(), src);
          const m = /(\d\d):(\d\d):(\d\d)\.(\d{3}) -->/.exec(vtt);
          const at = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / 1000 + 0.3;
          await tosCard.locator("video").evaluate(async (v, t) => { v.currentTime = t; await new Promise((r) => setTimeout(r, 1500)); }, at);
          await feature(tosCard.locator("video"), "library-captions-ad-only.png");
          await tosCard.locator("video").evaluate((v) => { v.currentTime = 0; });
        } catch (e) { log("no close-up", "library-captions", e.message); }
        await tosCard.getByTestId("library-subtitles-ad_only").click();
        await tosCard.getByTestId("library-sound-with_ad").click();
        await feature(tosCard.getByTestId("library-sound").locator("xpath=.."), "library-sound-choice.png");
        await tosCard.getByTestId("library-mixer-toggle").click();
        await tosCard.getByTestId("library-mixer").waitFor({ timeout: 10_000 });
        if (await tosCard.getByText("Build AD track").count()) throw new Error("The Library mixer shouldn't offer Build AD track");
        await feature(tosCard.getByTestId("library-mixer").locator("xpath=.."), "library-mixer.png");
        await tosCard.getByTestId("library-mixer-toggle").click();
      }
    } else log("no video preview on the card here: sound choice not checked");
    // Project progress on the card (owner, Dec 7, 2026): bar, Done mark after Finalize, All / In progress / Done.
    {
      const card = page.locator("[id^=project-]").filter({ hasText: "Tears of Steel" }).first();
      await card.getByTestId("project-progress").waitFor({ timeout: 15_000 });
      log("progress:", (await card.getByTestId("project-progress").innerText()).replace(/\n/g, " "));
      const done = await card.getByTestId("project-done-mark").count();
      if (finalized && !done) throw new Error("A finalized project should show the Done mark");
      await feature(card.getByTestId("project-progress").locator("xpath=../.."), "library-progress.png");
      await page.getByTestId(done ? "library-filter-done" : "library-filter-in_progress").click();
      if (!(await card.isVisible())) throw new Error("The filter hid the project it should show");
      await page.getByTestId(done ? "library-filter-in_progress" : "library-filter-done").click();
      if (await card.isVisible()) throw new Error("The filter showed a project it should hide");
      await feature(page.getByTestId("library-filter"), "library-filter.png");
      await page.getByTestId("library-filter-all").click();
      if (done) await feature(card.locator("video").locator("xpath=../.."), "library-done-mark.png");
      // Publish pack (Described Classics, Phase 0): only on finished projects; film + podcast with chapters.
      if (done) {
        await card.getByTestId("library-publish-pack").click();
        const dlg = page.getByTestId("publish-pack-dialog");
        await dlg.locator("#pack-intro").fill("You're listening to [TITLE], with audio description.");
        await dlg.getByTestId("pack-make").click();
        await dlg.getByTestId("publish-pack-ready").waitFor({ timeout: 180_000 });
        const chapters = await dlg.getByTestId("pack-chapters").innerText();
        if (!chapters.startsWith("0:00 ")) throw new Error(`YouTube chapters should start at 0:00: ${chapters}`);
        for (const id of ["pack-film", "pack-podcast"]) {
          const href = await dlg.getByTestId(id).getAttribute("href");
          const r = await page.request.get(BASE + href);
          if (r.status() !== 200) throw new Error(`${id} download: ${r.status()}`);
          log("publish pack", id, r.headers()["content-disposition"], (await r.body()).length, "bytes");
        }
        log("publish pack chapters:", chapters.split("\n").length);
        await feature(dlg, "publish-pack.png");
        await page.keyboard.press("Escape");
      } else if (await card.getByTestId("library-publish-pack").count()) throw new Error("Publish pack should wait for a finished project");
    }
    // Cast, then Auto, then the editor, in that order on the card.
    const order = await page.locator("[id^=project-]").filter({ hasText: "Tears of Steel" }).first().evaluate((card) =>
      ["Cast for", "Auto for", "Open editor for"].map((n) => [...card.querySelectorAll("button")].findIndex((b) => (b.getAttribute("aria-label") || "").startsWith(n))));
    log("card button order (Cast, Auto, Editor):", order.join(", "));
    // Auto may show its last result instead of its button; then only Cast before the editor is checked.
    if (!(order[0] >= 0 && order[0] < order[2] && (order[1] < 0 || (order[0] < order[1] && order[1] < order[2])))) throw new Error(`Card buttons aren't in workflow order: ${order}`);
    await page.getByTestId("account-toggle").click();
    await page.getByTestId("account-bar").waitFor({ state: "visible" });
    await feature(page.getByTestId("account-bar"), "phone-account-open.png");
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1400, height: 950 });

    log("PASSED");
  } catch (e) {
    if (page) await shot(page, "failed.png").catch(() => {});
    throw e;
  } finally {
    await browser?.close();
    try { process.kill(-app.pid, "SIGKILL"); } catch { app.kill("SIGKILL"); } // tsx starts a child: stop the whole group
    ai.close();
    fs.rmSync(clipsDir, { recursive: true, force: true });
  }
}

// The persona runs (e2e/persona-session.cjs) reuse the same stand-in AI, clips and app start.
module.exports = { makeClips, fakeAi, startApp, ROOT, PORT, AI_PORT, BASE, PASSWORD };

if (require.main === module) {
  run().then(() => process.exit(0), (e) => { console.error("[e2e] FAILED:", e.message); process.exit(1); });
}
