import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { checkedHint, objectHint, visualQc2, type ObjectHint, visualQc, visualReport, type CheckedHint, type VisualReport, type VisualHint } from "@shared/visual-review";
import { decodeBurst } from "./prop-burst";
import { CUT_SCENE_SCORE } from "./moments";

const run = promisify(execFile);
const python = () => process.env.NARRATECUE_VISION_PYTHON || join(process.cwd(), ".venv-vision/bin/python");
const worker = () => join(process.cwd(), "server/vision/observe.py");
export const localVisionAvailable = () => existsSync(python()) && existsSync(worker());

export interface RemoteVisionWorkerConfig {
  enabled: boolean;
  url: string | null;
  timeoutMs: number;
}

/**
 * Optional serverless vision worker (Modal.com scale-to-zero).
 * Safe default: WORKER_ENABLED=false. Never activates unless explicitly set to "true".
 */
export function remoteVisionWorkerConfig(env: NodeJS.ProcessEnv = process.env): RemoteVisionWorkerConfig {
  const timeoutMs = Math.max(1_000, Math.min(60_000, Number(env.WORKER_TIMEOUT_MS) || 30_000));
  if (env.WORKER_ENABLED?.trim().toLowerCase() !== "true") {
    return { enabled: false, url: null, timeoutMs };
  }
  const rawUrl = env.MODAL_WORKER_URL?.trim();
  if (!rawUrl) return { enabled: false, url: null, timeoutMs };
  try {
    const parsed = new URL(rawUrl);
    const localHttp = parsed.protocol === "http:" && ["127.0.0.1", "localhost"].includes(parsed.hostname);
    if (parsed.protocol !== "https:" && !localHttp) {
      return { enabled: false, url: null, timeoutMs };
    }
    return { enabled: true, url: rawUrl, timeoutMs };
  } catch {
    return { enabled: false, url: null, timeoutMs };
  }
}

export const visionAvailable = (env: NodeJS.ProcessEnv = process.env) =>
  localVisionAvailable() || remoteVisionWorkerConfig(env).enabled;

interface Context {
  projectRef: string; revision: string; segmentId: number;
  gap: { startMs: number; endMs: number };
}

export function reviewRange({ gap }: Context, anchorMs: number) {
  const first = Math.max(0, gap.startMs - 4000);
  const last = Math.min(gap.endMs, gap.startMs + 60_000);
  if (anchorMs < first || anchorMs >= last) return null;
  return { startMs: Math.max(first, anchorMs - 2000), endMs: Math.min(last, anchorMs + 2000) };
}

/** Pipe decoded pixels to an isolated CPU process. No file paths, keys,
 * prompts, storage credentials, names or script text go to the detector. */
const frameCount = z.number().int().min(0).max(48);
const detectorProfile = z.object({
  firstPass: z.array(objectHint).max(4).optional(),
  previous: z.array(objectHint).max(4).optional(),
  association: z.object({
    trackStarts: frameCount, regions: frameCount, gripChecks: z.number().int().min(0).max(3),
    reacquired: z.boolean(), tilted: z.boolean(), acquisitionMs: z.number().int().nonnegative(),
    crops: frameCount, associated: frameCount, anchored: frameCount, patches: frameCount,
    handChecks: z.number().int().min(0).max(1), rotations: z.number().int().min(0).max(4),
    burstFrames: z.number().int().min(0).max(2), burstMs: z.number().int().nonnegative(), confirmed: z.boolean(),
    conflicts: frameCount, breaks: frameCount, retryMs: z.number().int().nonnegative(),
    weakMotion: z.number().int().nonnegative(), lostVessel: z.number().int().nonnegative(),
    multiple: frameCount, elapsedMs: z.number().int().nonnegative(),
  }).strict().nullish(),
  baseline: z.array(objectHint).max(4), elapsedMs: z.number().int().nonnegative(), completed: z.boolean(),
}).strict();
const response = z.object({ detector: detectorProfile.optional(), objects: z.array(objectHint).max(4), hints: z.array(checkedHint).max(8), refineAt: z.number().int().min(0).max(47).nullable() }).strict();
async function inferRemoteModal(raw: Buffer, header: object, cfg: RemoteVisionWorkerConfig): Promise<z.infer<typeof response> & { peakKiB?: number }> {
  if (!cfg.enabled || !cfg.url) throw new Error("Visual analysis unavailable");
  const token = process.env.WORKER_AUTH_TOKEN?.trim();
  const res = await fetch(cfg.url, {
    method: "POST",
    signal: AbortSignal.timeout(cfg.timeoutMs),
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      header: { ...header, temporal: false },
      rawBase64: raw.toString("base64"),
    }),
  });
  if (!res.ok) throw new Error("Visual analysis unavailable");
  const body = (await res.json()) as Record<string, unknown>;
  const peakKiB = typeof body.peakKiB === "number" ? body.peakKiB : undefined;
  const { peakKiB: _peak, ...rest } = body;
  return { ...response.parse(rest), peakKiB };
}

async function infer(raw: Buffer, header: object, burst?: (index: number) => Promise<Buffer>): Promise<z.infer<typeof response> & { peakKiB?: number }> {
  if (!localVisionAvailable()) {
    const remoteCfg = remoteVisionWorkerConfig();
    if (remoteCfg.enabled) return inferRemoteModal(raw, header, remoteCfg);
  }
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const child = execFile(python(), ["-I", "-B", worker()], {
      timeout: 30_000, killSignal: "SIGKILL", maxBuffer: 256 * 1024,
      env: { OPENBLAS_NUM_THREADS: "1", OMP_NUM_THREADS: "1", MPLBACKEND: "Agg",
        MPLCONFIGDIR: join(process.cwd(), ".venv-vision", "mpl-cache") },
    }, (error, stdout, stderr) => {
      if (error) return reject(new Error("Visual analysis unavailable"));
      const peak = stderr.match(/^worker-peak-kib=(\d+)$/m);
      try { resolve({ ...response.parse(JSON.parse(stdout)), peakKiB: peak ? Number(peak[1]) : undefined }); } catch { reject(new Error("Invalid visual output")); }
    });
    child.stdin!.on("error", () => reject(new Error("Visual worker stopped")));
    // Only an opt-in object worker can request additional pixels, once.
    // An unavailable second view keeps the existing observations intact.
    if (burst) {
      let tail = "", requested = false;
      child.stderr!.on("data", chunk => {
        if (requested) return;
        tail += chunk.toString();
        const match = tail.match(/(?:^|\n)prop-burst=(\d{1,2})\n/);
        tail = tail.slice(-32);
        if (!match) return;
        requested = true;
        if (performance.now() - started > 22000) return void child.stdin!.end("[]\n");
        burst(Number(match[1])).catch(() => Buffer.from("[]\n")).then(data => {
          if (child.stdin?.writable) child.stdin.end(data);
        });
      });
    }
    child.stdin!.write(JSON.stringify({ ...header, temporal: !!burst }) + "\n");
    if (burst) child.stdin!.write(raw);
    else child.stdin!.end(raw);
  });
}

// Match on original source times. The dense pass can insert new samples,
// replace an earlier turn or remove one component of an interaction.
type Pass = { report: VisualReport; checks: CheckedHint[] };
export function alignChecks(report: VisualReport, passes: Pass[]) {
  return report.hints.map(h => {
    for (const pass of passes) {
      const check = pass.checks.find(c => c.kind === h.kind && c.region === h.region &&
        pass.report.samplesMs[c.before] === report.samplesMs[h.before] &&
        pass.report.samplesMs[c.after] === report.samplesMs[h.after]);
      if (check) return { ...h, earlier: check.earlier, later: check.later };
    }
    throw new Error("Missing movement evidence");
  });
}

export async function reviewVisuals(input: Context, media: string, anchorMs: number, includeObjects = false) {
  const { report, checks, objects } = await sampleVisuals(input, media, anchorMs, "adaptive", false,
    includeObjects, includeObjects && process.env.NARRATECUE_OBJECT_DETECTOR === "yolox-tiny");
  if (includeObjects) return visualQc2.parse({ version: "visual-qc-2", report, checks, objects });
  return visualQc.parse({ version: "visual-qc-1", report, checks });
}

// Offline evaluation only. The route never accepts a sampling or profiling option.
export type Sampling = "cuts" | "2fps" | "4fps" | "adaptive" | "burst";
export async function sampleVisuals(input: Context, media: string, anchorMs: number, mode: Sampling,
    profile = true, includeObjects = false, useDetector = false) {
  const range = reviewRange(input, anchorMs);
  if (!range) throw new Error("Outside line");
  const first = await inspect(input, media, anchorMs, range, mode, profile, false, includeObjects, useDetector);
  const base = { detector: first.detector, objects: first.objects, report: first.report, checks: first.checks, peakKiB: first.peakKiB, rgbBytes: first.rgbBytes,
    samples: first.report.samplesMs.length, refinedFrames: 0 };
  if (mode !== "adaptive" || first.refineAt === null) return base;

  // One bounded face-only retry. Preserve the original anchor and all non-turn evidence.
  const center = first.report.samplesMs[first.refineAt];
  if (center === undefined) throw new Error("Invalid refinement index");
  const focus = { startMs: Math.max(range.startMs, center - 900), endMs: Math.min(range.endMs, center + 800) };
  const dense = await inspect(input, media, anchorMs, focus, "burst", profile, true).catch(error => { if (profile) throw error; return null; });
  if (!dense) return base;
  const cuts = [...first.cuts, ...dense.cuts];
  const report = combineTurns(first.report, dense.report, cuts);
  return {
    detector: first.detector && { ...first.detector,
      firstPass: first.detector.firstPass && alignObjects(first.detector.firstPass, first.report.samplesMs, report.samplesMs, cuts),
      previous: first.detector.previous && alignObjects(first.detector.previous, first.report.samplesMs, report.samplesMs, cuts),
      baseline: alignObjects(first.detector.baseline, first.report.samplesMs, report.samplesMs, cuts) },
    report, objects: alignObjects(first.objects, first.report.samplesMs, report.samplesMs, cuts),
    checks: alignChecks(report, [dense, first]),
    peakKiB: first.peakKiB && dense.peakKiB ? Math.max(first.peakKiB, dense.peakKiB) : undefined,
    rgbBytes: first.rgbBytes + dense.rgbBytes, samples: base.samples, refinedFrames: dense.report.samplesMs.length,
  };
}

export function alignObjects(objects: ObjectHint[], original: number[], samples: number[], cuts: number[]) {
  const remap = (index: number) => samples.indexOf(original[index]);
  return objects.filter(o => !cuts.some(t => original[o.before] < t && t <= original[o.after]))
    .map(o => ({ ...o, before: remap(o.before), focus: remap(o.focus), after: remap(o.after) }));
}

async function inspect(input: Context, media: string, anchorMs: number, range: { startMs: number; endMs: number },
    mode: Sampling, profile: boolean, turnsOnly: boolean, includeObjects = false, useDetector = false) {
  // Keep source timestamps, including cuts that fall between regular samples.
  // Denser sampling within one second of the selected change.
  const offset = (anchorMs - range.startMs) / 1000;
  const cadence = turnsOnly ? "0.08" : mode === "2fps" ? "0.49" : mode === "4fps" ? "0.24"
    : `if(lte(abs(t-${offset}),1),${mode === "burst" ? "0.08" : "0.115"},0.24)`;
  const select = `gt(scene,${CUT_SCENE_SCORE})+isnan(prev_selected_t)` +
    (mode === "cuts" ? "" : `+gte(t-prev_selected_t,${cadence})`);
  const bounds = mode === "burst" ? "960:720" : "720:540";
  const { stdout, stderr } = await run(process.env.FFMPEG_PATH || "ffmpeg", [
    "-nostdin", "-hide_banner", "-nostats", "-threads", "2", "-filter_threads", "1",
    "-ss", String(range.startMs / 1000), "-t", String((range.endMs - range.startMs) / 1000),
    "-i", media, "-map", "0:v:0", "-frames:v", "49", "-vf",
    `scale=${bounds}:force_original_aspect_ratio=decrease:force_divisible_by=2,select='lt(t,${(range.endMs - range.startMs) / 1000})*(${select})',metadata=mode=print:key=lavfi.scene_score,format=rgb24,showinfo`,
    "-fps_mode", "passthrough", "-f", "rawvideo", "pipe:1",
  ], { encoding: "buffer", timeout: 15_000, killSignal: "SIGKILL", maxBuffer: (mode === "burst" ? 100 : 56) * 1024 * 1024 });
  const log = stderr.toString();
  const size = log.match(/Parsed_showinfo[^\n]*\bs:(\d+)x(\d+)/);
  const width = Number(size?.[1]), height = Number(size?.[2]);
  const stamps = Array.from(log.matchAll(/pts_time:([\d.e+-]+)[^\n]*\n[^\n]*lavfi\.scene_score=([\d.]+)/g));
  const samplesMs = stamps.map(m => range.startMs + Math.round(Number(m[1]) * 1000));
  const cuts = stamps.map(m => Number(m[2]) >= CUT_SCENE_SCORE);
  if (!width || !height || stamps.length > 48 || !stamps.length ||
      samplesMs.some(t => t >= range.endMs || t < range.startMs) ||
      stdout.length !== width * height * 3 * stamps.length) throw new Error("Frame timing unavailable");
  const { detector, objects, hints: checks, peakKiB, refineAt } = await infer(stdout, {
    width, height, detector: includeObjects && useDetector, objects: includeObjects, times: samplesMs, cuts, profile, turnsOnly, selective: mode === "adaptive",
  }, includeObjects && useDetector && mode === "adaptive"
    ? index => decodeBurst(media, range.startMs, samplesMs, index, width, height) : undefined);
  const hints = checks.map(({ kind, region, before, after }) => ({ kind, region, before, after }));
  const { projectRef, revision, segmentId } = input;
  const report = visualReport.parse({ version: "visual-review-1", timeBasis: "source-ms",
    projectRef, revision, segmentId, anchorMs, samplesMs, hints, reviewRequired: true });
  if (includeObjects) visualQc2.parse({ version: "visual-qc-2", report, checks, objects });
  if ([...report.hints, ...objects].some(h => cuts.slice(h.before + 1, h.after + 1).some(Boolean))) throw new Error("Hint crosses cut");
  return { report, checks, detector, objects, peakKiB, rgbBytes: stdout.length, refineAt, cuts: samplesMs.filter((_, i) => cuts[i]) };
}

const turn = (h: VisualHint) => h.kind === "turn_left" || h.kind === "turn_right";
const inward = (h: VisualHint) => (h.kind === "turn_left" && h.region === "right") ||
  (h.kind === "turn_right" && h.region === "left");
const paired = (h: VisualHint) => h.kind === "face_each_other";

/** Re-index both passes on the source clock. An interaction needs independent
 * paired evidence in one pass. Never construct one from two loose observations. */
export function combineTurns(base: VisualReport, dense: VisualReport, cuts: number[]): VisualReport {
  if (base.revision !== dense.revision || base.projectRef !== dense.projectRef ||
      base.segmentId !== dense.segmentId || base.anchorMs !== dense.anchorMs) throw new Error("Different scene");
  const samplesMs = Array.from(new Set([...base.samplesMs, ...dense.samplesMs])).sort((a, b) => a - b);
  const withinShot = (report: VisualReport, hint: VisualHint) =>
    !cuts.some(t => report.samplesMs[hint.before] < t && t <= report.samplesMs[hint.after]);
  if (samplesMs.length > 48) return { ...base, hints: base.hints.filter(h => withinShot(base, h)) };
  const remap = (r: VisualReport) => r.hints.filter(h => withinShot(r, h)).map(h => ({
    ...h, before: samplesMs.indexOf(r.samplesMs[h.before]), after: samplesMs.indexOf(r.samplesMs[h.after]),
  }));
  const overlaps = (a: VisualHint, b: VisualHint) => a.before < b.after && b.before < a.after;
  let hints = remap(base);
  for (const candidate of remap(dense)) {
    if (!turn(candidate) && !paired(candidate)) continue;
    const related = hints.filter(h => overlaps(h, candidate) && (turn(h) || paired(h)));
    if (paired(candidate)) {
      if (related.some(h => !inward(h) && !paired(h))) continue;
      hints = hints.filter(h => !related.includes(h));
    } else {
      if (related.some(h => paired(h) || (h.region === "frame") !== (candidate.region === "frame") ||
          (h.region === candidate.region && h.kind !== candidate.kind))) continue;
      hints = hints.filter(h => !related.includes(h) || h.region !== candidate.region);
    }
    if (hints.length < 8) hints.push(candidate);
  }
  return visualReport.parse({ ...base, samplesMs, hints: hints.sort((a, b) => a.after - b.after) });
}
