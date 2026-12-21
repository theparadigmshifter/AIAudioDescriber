// Local files only. No provider, project, queue, API keys or write to the editor.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, mkdirSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { deepStrictEqual, ok } from "node:assert";
import { modes, scoreCase, scoreRuns } from "../server/test-support/vision-score.ts";
import { evidenceScore, visualFit } from "../shared/visual-review.ts";

const dir = "golden/.cache/vision";
const labels = JSON.parse(readFileSync("golden/vision/labels.json", "utf8"));
const holdout = process.argv.includes("--holdout");
const primary = process.argv.includes("--review");
const review = holdout || primary;
const saved = process.argv.includes("--saved");
if (saved && !review) throw new Error("Choose --review or --holdout for the saved Sprint 7 results.");
const gesturePath = holdout ? "golden/vision/holdout.json" : "golden/vision/gestures.json";
const gestures = review ? JSON.parse(readFileSync(gesturePath, "utf8")) : [];
const extraTurns = review ? JSON.parse(readFileSync("golden/vision/turns.json", "utf8")) : [];
const turns = process.argv.includes("--turns");
const controls = turns || holdout ? [] : [
  { id: "pan", anchorMs: 2000, events: [["pan_right", "frame", 2000]] },
  { id: "cuts", anchorMs: 2000, events: [] },
];
const baseline = process.argv.includes("--baseline");
const controlsOnly = process.argv.includes("--controls");
if ([primary, holdout, turns, baseline, controlsOnly].filter(Boolean).length > 1) throw new Error("Choose a single benchmark set.");
const cases = holdout ? gestures
  : primary ? [...labels.cases, ...extraTurns, ...gestures, ...controls]
  : turns ? JSON.parse(readFileSync("golden/vision/turns.json", "utf8"))
  : controlsOnly ? controls : [...labels.cases, ...controls];
const name = holdout ? "holdout" : primary ? "review" : turns ? "turns"
  : baseline ? "baseline" : controlsOnly ? "controls" : "run";
const output = join(dir, (saved ? "saved-" : "") + name + ".json");
const hash = file => createHash("sha256").update(readFileSync(file)).digest("hex");
const files = new Map();
const fingerprint = Object.fromEntries(["golden/vision/labels.json", "server/vision/observe.py",
  "server/services/visual-review.ts", "server/vision/requirements.txt"].map(file => [file, hash(file)]));
if (review) {
  for (const path of [gesturePath, "shared/visual-review.ts", "server/test-support/vision-score.ts"])
    fingerprint[path] = hash(path);
}
if (turns || review) fingerprint["golden/vision/turns.json"] = hash("golden/vision/turns.json");
mkdirSync(dir, { recursive: true });
async function measure() {
  delete process.env.DATABASE_URL;
  delete process.env.S3_BUCKET_NAME;
  const { sampleVisuals, localVisionAvailable } = await import("../server/services/visual-review.ts");
  const { analyzeScene } = await import("../server/services/scene-check.ts");
  if (!localVisionAvailable()) throw new Error("Install the optional vision worker first.");
  if (!controlsOnly) {
    for (const [key, [name, sha]] of Object.entries(labels.files)) {
      if (!cases.some(c => c.file === key)) continue;
      const path = join(dir, name);
      if (!existsSync(path) || hash(path) !== sha) throw new Error("Missing or changed sample " + name + ". See golden/vision/README.md");
      files.set(key, path);
    }
  }
  const pattern = "nullsrc=s=520x180:r=24:d=6,geq=lum='mod(floor(X/10)*floor(Y/10)*19,210)+20':cb='128':cr='128'";
  for (const c of controls) {
    const path = join(dir, c.id + ".mp4");
    const filter = c.id === "pan" ? "crop=320:180:'clip(t-1.5,0,1)*44':0"
      : "crop=320:180:0:0,drawbox=color=white:t=fill:enable='lt(mod(t,0.75),0.375)'";
    execFileSync(process.env.FFMPEG_PATH || "ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i",
      pattern + "," + filter, "-f", "lavfi", "-i",
      "flite=text='She puts the key under the cup and turns to the door.':voice=slt,adelay=500,apad=whole_dur=6",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", path]);
    files.set(c.id, path);
  }
  const results = [];
  for (const [i, specimen] of cases.entries()) {
    const { id, file, anchorMs } = specimen;
    const media = files.get(file ?? id);
    const input = { projectRef: "1".repeat(24), revision: "2".repeat(24), segmentId: i + 1,
      gap: { startMs: anchorMs - 2000, endMs: anchorMs + 2000 } };
    const scene = id === "pan" ? await analyzeScene({ input: { ...input, durationMs: 6000, gap: { startMs: 0, endMs: 6000 } }, dialogue: [] }, media, null) : null;
    // Rotate order across clips. Each call launches its own isolated worker.
    const settings = turns || review ? ["adaptive"] : modes;
    for (let j = 0; j < settings.length; j++) {
      const mode = settings[(j + i) % settings.length];
      const start = performance.now();
      const { report, checks, peakKiB, rgbBytes, samples, refinedFrames } = await sampleVisuals(input, media, anchorMs, mode);
      const elapsedMs = Math.round(performance.now() - start);
      const hints = report.hints.map(({ kind, region, before, after }, index) => {
        const times = { kind, region, ...(review ? { score: evidenceScore(checks[index]) } : {}), beforeMs: report.samplesMs[before], afterMs: report.samplesMs[after] };
        if (!scene || kind !== "pan_right") return times;
        const fit = visualFit(scene, report, index, "The view shifts right.");
        return { ...times, duringSpeech: fit.duringSpeech, startMs: fit.window?.startMs,
          speechEndMs: Math.max(...scene.protected.filter(p => p.source === "detector").map(p => p.endMs), 0) };
      });
      const row = { id, mode, samples, refinedFrames, elapsedMs, peakKiB, rgbBytes, hints };
      console.log(id, mode, row.samples, elapsedMs, hints.map(h => h.kind + "@" + h.afterMs).join(" "));
      results.push(row);
    }
  }
  return { fingerprint, results };
}

function save(path, text) {
  writeFileSync(path + ".tmp", text);
  renameSync(path + ".tmp", path);
}

function summarize(title, scores) {
  return [
    "## " + title, "",
    "| Sampling | Matched | Missed | Extra | Extra/min | Median absolute error (ms) | Median time (ms) | Peak worker (MiB) | Frames |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ...scores.map(s => [
      s.mode, s.matched + "/" + s.expected, s.missed, s.extra, s.extraPerMin.toFixed(2),
      s.medianAbsoluteErrorMs ?? "—", s.medianElapsedMs, s.peakWorkerKiB ? Math.ceil(s.peakWorkerKiB / 1024) : "—", s.samples,
    ]).map(fields => "| " + fields.join(" | ") + " |"),
    "",
  ];
}

const replay = saved || baseline || process.argv.includes("--score-only");
const source = saved ? `golden/results/2026-12-19-${name}.json`
  : baseline ? "golden/results/2026-12-18-movement.json" : output;
const data = replay ? JSON.parse(readFileSync(source, "utf8")) : await measure();
if (baseline || saved) {
  // A historical run belongs to its recorded worker. Keep labels and scoring fixed.
  for (const key of Object.keys(fingerprint).filter(k => k.startsWith("golden/") || k.endsWith("vision-score.ts"))) {
    deepStrictEqual(data.fingerprint[key], fingerprint[key], "Historical labels or scorer changed.");
  }
} else {
  deepStrictEqual(data.fingerprint, fingerprint, "Source or labels changed. Rerun without --score-only.");
}
const { results } = data;
if (review) {
  ok(results.length === cases.length && results.every(r => r.mode === "adaptive"));
  const lines = ["# Sprint 7 · Local movement review", "",
    "Four-second windows at the editor default. Exact action and region, 500 ms timing tolerance. The score counts evidence checks and does not estimate correctness.", ""];
  let offset = 0;
  const groups = holdout ? [["Held-out driver excerpts", gestures]] : [["Development set", labels.cases], ["Additional turns", extraTurns],
    ["Additional gestures and controls", gestures], ["Generated controls", controls]];
  for (const [title, group] of groups) {
    const runs = results.slice(offset, offset + group.length);
    offset += group.length;
    const scores = group.map((c, i) => scoreCase(c, runs[i]));
    const matches = scores.flatMap(s => s.matched);
    const expected = group.flatMap(c => c.events).length;
    const extras = scores.flatMap(s => s.extra).length;
    const median = ns => {
      ns.sort((a, b) => a - b);
      return ns.length ? (ns[Math.floor((ns.length - 1) / 2)] + ns[Math.floor(ns.length / 2)]) / 2 : "—";
    };
    if (group === labels.cases) ok(matches.length === expected && !extras, "Development set regression");
    if (group === extraTurns) ok(matches.length >= 7 && !extras, "Turn regression");
    if (!holdout && group === gestures) ok(matches.length === expected && !extras, "Gesture regression");
    lines.push("## " + title, "",
      `Matched ${matches.length} of ${expected} with ${extras} extra suggestions.` +
        (matches.length ? ` Median absolute timing error among matches was ${median(matches.map(m => Math.abs(m.errorMs)))} ms.` : ""),
      `Median review time was ${median(runs.map(r => r.elapsedMs))} ms. Total processed frames were ${runs.reduce((n,r) => n+r.samples+r.refinedFrames, 0)}.`, "",
      "| Excerpt | Suggestions with region, result time (ms) and evidence | Missed | Extra |", "|---|---|---|---|");
    for (const [i, s] of scores.entries()) {
      const show = h => h.kind + " " + h.region;
      lines.push("| " + [s.id, runs[i].hints.map(h => show(h) + " · " + h.afterMs + " · " + h.score + "/3").join(", ") || "—",
        s.missed.map(([kind, region]) => kind + " " + region).join(", ") || "—", s.extra.map(show).join(", ") || "—"].join(" | ") + " |");
    }
    lines.push("");
  }
  lines.push("Intel IoT DevKit [sample videos](" + labels.source + ") under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Assistant labels. Human validation is outstanding.", "");
  if (!holdout) {
    const pan = results.find(r => r.id === "pan").hints;
    ok(pan.length === 1 && pan[0].kind === "pan_right" && pan[0].duringSpeech && pan[0].startMs >= pan[0].speechEndMs);
    ok(results.find(r => r.id === "cuts").hints.length === 0);
  }
  ok(results.every(r => r.hints.every(h => Number.isInteger(h.score) && h.score >= 1 && h.score <= 3)));
  if (!replay) save(output, JSON.stringify(data, null, 2) + "\n");
  save(output.replace(/\.json$/, ".md"), lines.join("\n"));
  console.log(lines.join("\n"));
} else if (turns) {
  ok(results.length === cases.length && results.every(r => r.mode === "adaptive"));
  const scores = cases.map((c, i) => scoreCase(c, results[i]));
  const total = scores.flatMap(s => s.matched).length;
  const count = cases.flatMap(c => c.events).length;
  const lines = [
    "# Additional turn checks", "",
    "New windows from the same Intel recordings. Directions describe motion across the screen, including a return from profile. The original 20 excerpts are scored separately.", "",
    "| Excerpt | Matched | Missed | Extra | Second pass frames |",
    "|---|---|---|---|---:|",
    ...scores.map((s, i) => {
      const show = h => h.kind + " " + h.region;
      return "| " + [s.id, s.matched.map(show).join(", ") || "—",
        s.missed.map(([kind, region]) => kind + " " + region).join(", ") || "—",
        s.extra.map(show).join(", ") || "—", results[i].refinedFrames].join(" | ") + " |";
    }),
    "", `The editor matched ${total} of ${count} labeled turns within 500 ms. Extra suggestions totaled ${scores.flatMap(s => s.extra).length}.`, "",
    "Intel IoT DevKit [sample videos](" + labels.source + ") under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Assistant labels, same performers, no independent validation.", "",
  ];
  if (!replay) save(output, JSON.stringify(data, null, 2) + "\n");
  save(join(dir, "turns.md"), lines.join("\n"));
  console.log(lines.join("\n"));
  ok(!results.some(r => r.hints.some(h => h.kind === "face_each_other")), "Unexpected interaction on a negative case");
} else {
  reportBenchmark();
}

function reportBenchmark() {
  scoreRuns(cases, results); // Check completeness before splitting populations.
  if (!replay) save(output, JSON.stringify(data, null, 2) + "\n");
  const isControl = row => controls.some(c => c.id === row.id);
  const generated = results.filter(isControl);
  const controlScores = scoreRuns(controls, generated);
  const lines = [baseline ? "# NarrateCue movement benchmark · 18 December 2026" : "# NarrateCue movement benchmark", "",
    "Each row uses the same four-second windows. A match requires the same action and screen region within 500 ms of the marked result. Extra suggestions need review. Timing errors include matches only. Worker memory excludes Node and FFmpeg.", ""];
  if (!controlsOnly) {
    const scores = scoreRuns(labels.cases, results.filter(row => !isControl(row)));
    const editor = scores.find(s => s.mode === "adaptive");
    lines.push(...summarize("Recorded movement", scores),
      ...(!baseline ? [`The adaptive pass requested a closer look in ${editor.refinements} of ${labels.cases.length} excerpts. Frame totals include both passes.`, ""] : []),
      "Intel IoT DevKit [sample videos](" + labels.source + ") under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Labels were made from sampled frames by the assistant. No human consensus or listener study. The footage has no usable dialogue.", "",
      "### Matches per action", "", "| Action | " + modes.join(" | ") + " |",
      "|---|" + "---:|".repeat(modes.length));
    for (const kind of new Set(scores.flatMap(s => s.byAction.map(a => a.kind)))) {
      const counts = scores.map(s => {
        const a = s.byAction.find(a => a.kind === kind);
        return a ? a.matched + "/" + (a.matched + a.missed) + " (+" + a.extra + ")" : "—";
      });
      lines.push("| " + kind + " | " + counts.join(" | ") + " |");
    }
    lines.push("", "Numbers in parentheses count unmatched suggestions.", "",
      "### Editor default by excerpt", "",
      "| ID | Matched (signed error in ms) | Missed | Extra |", "|---|---|---|---|");
    for (const d of scores.find(s => s.mode === "adaptive").details) {
      const show = h => h.kind + " " + h.region;
      lines.push("| " + [d.id, d.matched.map(m => show(m) + " (" + m.errorMs + ")").join(", ") || "—",
        d.missed.map(([kind, region]) => kind + " " + region).join(", ") || "—",
        d.extra.map(h => show(h) + " at " + h.afterMs).join(", ") || "—"].join(" | ") + " |");
    }
    lines.push("");
  }
  lines.push(...summarize("Generated controls", controlScores));
  const pan = generated.find(r => r.mode === "adaptive" && r.id === "pan").hints;
  const cuts = generated.find(r => r.mode === "adaptive" && r.id === "cuts").hints;
  const h = pan[0];
  ok(pan.length === 1 && h.kind === "pan_right" && h.duringSpeech && h.speechEndMs > h.afterMs &&
     h.startMs >= h.speechEndMs && controlScores.find(s => s.mode === "adaptive").matched === 1,
     "Expected one pan during synthetic speech and a later protected start.");
  ok(!cuts.length, "Unexpected movement across hard cuts.");
  lines.push("The editor default detected a rightward pan at " + h.afterMs + " ms during synthesized speech. Speech protection ended at " +
    h.speechEndMs + " ms. The earliest suggested narration start was " + h.startMs + " ms. Repeated cuts produced no suggestions.", "");
  const path = output.replace(/\.json$/, ".md");
  save(path, lines.join("\n"));
  console.log(lines.join("\n"), "\nSaved", path);
}
