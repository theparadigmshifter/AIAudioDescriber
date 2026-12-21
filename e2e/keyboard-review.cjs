// Run via auto-flow.cjs --keyboard. Only the OS file chooser is simulated.
// Capture real tab traversal and live-region markup. A screen reader still
// needs to be tested by a person to assess the spoken result.
const fs = require("node:fs");
const path = require("node:path");
const es = require("../client/src/i18n/locales/es.json");

module.exports = async function keyboardReview(page, files, out, language) {
  const label = key => language === "es" ? es[key] : key;
  const button = (key, parent = page) => parent.getByRole("button", { name: label(key), exact: true });
  const trace = [];
  const start = Date.now();
  const record = (step, details) => {
    trace.push({ step, ms: Date.now() - start, ...details });
    fs.writeFileSync(path.join(out, "keyboard-" + language + ".json"), JSON.stringify(trace, null, 2));
    console.log("[keyboard]", step, details);
  };
  async function activate(step, locator, reverse = false) {
    await locator.waitFor({ timeout: 30000 });
    for (let tabs = 0; tabs <= 150; tabs++) {
      if (await locator.evaluate(el => el === document.activeElement && !el.disabled)) {
        record(step, { tabs, reverse });
        await page.keyboard.press("Enter");
        return;
      }
      await page.keyboard.press(reverse ? "Shift+Tab" : "Tab");
    }
    throw new Error("Keyboard could not reach " + step);
  }

  await page.locator(`html[lang="${language}"]`).waitFor();
  const input = page.getByLabel(label("Choose a video and its files"));
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser", { timeout: 35000 }),
    activate("Choose files", input.locator("..")),
  ]);
  await chooser.setFiles(files);
  await activate("Add to library", button("Add to library"));
  await activate("Approve cast", button("Save and approve"));
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  const auto = label("Auto for {{filename}}").replace("{{filename}}", "drop-test.mp4");
  await activate("Open Auto", page.getByRole("button", { name: auto, exact: true }));
  await activate("Start Auto", button("Start Auto"));
  const progress = page.getByTestId("auto-progress").getByRole("status").first();
  await progress.waitFor();
  record("Auto progress", { live: await progress.getAttribute("aria-live"), text: await progress.innerText() });
  await page.waitForURL(/\/enhanced-script-editor\/\d+/, { timeout: 90000 });
  const cue = page.locator("[data-segment-id]").filter({ has: button("Approve") }).first();
  await cue.waitFor();
  const firstId = await cue.getAttribute("data-segment-id");
  await activate("Skip to review", button("Skip to review"));
  await page.locator(`[data-segment-id="${firstId}"]:focus`).waitFor();
  await activate("Listen", button("Play", cue));
  await button("Stop", cue).waitFor();
  await activate("Approve", button("Approve", cue));
  await page.waitForFunction(id => {
    const next = document.activeElement?.getAttribute("data-segment-id");
    return next && next !== id;
  }, firstId);
  record("Focus after approval", {
    cue: await page.locator(":focus").getAttribute("data-segment-id"),
    live: await page.getByTestId("review-counter").getAttribute("aria-live"),
  });
  // Simulate one failed check. The app must offer recovery without a pointer.
  await page.route("**/api/script/*/final-check", route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await activate("Final export", button("Final export"), true);
  const dialog = page.getByRole("dialog", { name: label("Final export") });
  const heading = dialog.locator("#final-check-heading");
  await dialog.getByText(label("Could not check this project."), { exact: true }).waitFor();
  await activate("Retry check", button("Check again", dialog));
  const prefix = label("Go to the line at {{t}}").split("{{t}}")[0];
  const flagged = dialog.getByRole("button", { name: new RegExp("^" + prefix) }).first();
  await flagged.waitFor();
  if (await heading.getAttribute("aria-live") !== "polite") throw new Error("No live Final summary");
  if (!await dialog.evaluate(d => d.contains(document.activeElement))) throw new Error("Lost focus on retry");
  record("Final checklist", {
    text: await heading.innerText(),
    live: await heading.getAttribute("aria-live"),
    focusInside: await dialog.evaluate(d => d.contains(document.activeElement)),
  });
  await activate("Go to flagged cue", flagged);
  await page.locator("[data-segment-id]:focus").waitFor();
  record("Returned to editor", { cue: await page.locator(":focus").getAttribute("data-segment-id") });

  const target = await page.locator(":focus").getAttribute("data-segment-id");
  const line = page.locator(`[data-segment-id="${target}"]`);
  const timing = line.getByTitle(label("Change the timing of this line"));
  const before = await timing.innerText();
  await activate("Open timing", timing);
  const panel = line.getByTestId("scene-check");
  const check = button("Check scene and dialogue", panel);
  await page.route("**/segments/*/scene-check", route => route.fulfill({ status: 429 }), { times: 1 });
  await activate("Inspect scene", check);
  await panel.getByText(label("Another scene check is running. Try again shortly.")).waitFor();
  const [res] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith("/scene-check")),
    activate("Retry scene check", check),
  ]);
  if (!res.ok()) throw new Error("Scene check failed " + res.status());
  const report = await res.json();
  if (report.segmentId !== Number(target) || !report.take || !report.events.length) throw new Error("Incomplete scene evidence");
  const picture = panel.getByTestId("scene-picture");
  await page.keyboard.press("Tab");
  if (!await picture.evaluate(el => el === document.activeElement)) throw new Error("Picture menu lost focus");
  await page.keyboard.press("ArrowDown");
  await activate("Jump to picture", button("Jump to picture", panel));
  await page.waitForFunction(ms => Array.from(document.querySelectorAll("video")).some(v => Math.abs(v.currentTime * 1000 - ms) < 75), report.events[0].startMs);
  const detector = process.env.E2E_VISION === "detector";
  const windows = detector
    ? panel.getByText(label("No continuous pause fits here. Review the timing."), { exact: true })
    : panel.getByTestId("scene-windows");
  await windows.waitFor();
  if (before !== await timing.innerText()) throw new Error("Scene preview edited the line");
  record("Scene preview", { picture: report.events[0].startMs, windows: await windows.innerText(), speechSource: report.speechSource });
  const pair = process.env.E2E_VISION === "pair";
  const brows = process.env.E2E_VISION === "brows";
  const objectMode = detector || process.env.E2E_VISION === "objects";
  const vision = objectMode || pair || brows || process.env.E2E_VISION === "1";
  if (vision) {
    const visual = panel.getByTestId("visual-review");
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith("/visual-check")),
      activate("Interpret movement", visual.getByRole("button").first()),
    ]);
    if (!response.ok()) throw new Error("Visual inspection failed " + response.status());
    const { version, report: review, checks, objects } = await response.json();
    if (version !== "visual-qc-2" || !Array.isArray(objects) || checks.length !== review.hints.length || !review.reviewRequired)
      throw new Error("Missing movement quality checks");
    if (objectMode) {
      if (objects.length !== 1 || objects[0].kind !== "toward_mouth")
        throw new Error("Unexpected object observations " + JSON.stringify(objects));
      const item = visual.getByTestId("object-hints").getByRole("listitem").first();
      await item.getByText(label("Check whether an object moves toward the mouth.")).waitFor();
      if (detector) {
        const key = review.samplesMs[objects[0].focus];
        if (!report.protected.some(r => r.source === "detector" && r.reason === "speech" && r.startMs <= key && r.endMs > key))
          throw new Error("No programme speech protection at object focus");
        if (!(await item.innerText()).includes(label(" · during speech").trim()))
          throw new Error("Missing speech warning");
      }
      if (objects[0].gap) await item.getByText(label("Tracking paused briefly. Check that the object stays the same.")).waitFor();
      if (await item.getByRole("button").count() !== 3) throw new Error("Unexpected object actions");
      for (const [i, key] of ["before", "focus", "after"].entries()) {
        await activate("Show " + key, item.getByRole("button").nth(i));
        await page.waitForFunction(ms => Array.from(document.querySelectorAll("video")).some(v => Math.abs(v.currentTime * 1000 - ms) < 75),
          review.samplesMs[objects[0][key]]);
      }
    } else {
      const expected = pair ? "face_each_other" : "pan_right";
      if (brows) {
        const lifts = review.hints.filter(h => h.kind === "brows_up");
        if (lifts.map(h => h.region).sort().join(",") !== "left,right" || review.hints[0].kind !== "brows_up")
          throw new Error("Expected two separate brow lifts");
      } else if (review.hints.length !== 1 || review.hints[0].kind !== expected)
        throw new Error("Expected one suggestion for " + expected);
      if (pair && Math.abs(review.samplesMs[review.hints[0].after] - 8250) > 500)
        throw new Error("Interaction lost its source time");
      const hints = visual.getByTestId("visual-hints");
      await hints.getByText(label(brows ? "Eyebrows lift." : pair ? "Two people turn toward each other." : "The view shifts right."), { exact: true }).first().waitFor();
      for (const [index, check] of checks.entries()) {
        const score = 1 + Number(check.earlier) + Number(check.later);
        const evidence = await hints.getByTestId("movement-evidence").nth(index).innerText();
        if (!evidence.includes(label("Frame evidence · {{score}} of 3").replace("{{score}}", score)))
          throw new Error("Incorrect localized evidence score");
      }
      const jumps = hints.getByRole("listitem").first().getByRole("button");
      for (const [i, key] of ["before", "after"].entries()) {
        await activate("Show " + key, jumps.nth(i));
        await page.waitForFunction(ms => Array.from(document.querySelectorAll("video")).some(v => Math.abs(v.currentTime * 1000 - ms) < 75),
          review.samplesMs[review.hints[0][key]]);
      }
    }
    if (before !== await timing.innerText()) throw new Error("Visual review edited the line");
    record("Visual evidence", { samples: review.samplesMs.length, hints: review.hints.length, objects: objects.length });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-panel-group-direction="vertical"]').first().waitFor();
  await windows.waitFor();
  if (await picture.inputValue() !== report.events[0].eventId) throw new Error("Scene selection lost on rotation");
  if (vision) await panel.getByTestId(objectMode ? "object-hints" : "visual-hints").waitFor();
  await panel.scrollIntoViewIfNeeded();
  if (await panel.evaluate(el => el.scrollWidth > el.clientWidth + 1)) throw new Error("Scene preview overflows phone");
  await panel.screenshot({ path: path.join(out, "scene-" + language + ".png") });
};
