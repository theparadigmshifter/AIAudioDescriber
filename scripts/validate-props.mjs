// Run a locally labeled sample without changing the checked-in development set.
// Nothing from this directory is copied into the repository's result archives.
import { createReadStream, lstatSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { z } from "zod";
import { objectHint } from "../shared/visual-review.ts";

const directory = "golden/.cache/vision/validation";
const read = file => JSON.parse(readFileSync(file, "utf8"));
const labels = z.array(z.object({
  clip: z.string().regex(/^[a-z0-9-]{1,40}\.mp4$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  anchorMs: z.number().int().safe().min(2000),
  events: z.array(z.tuple([objectHint.shape.kind, z.number().int().safe()])).max(4),
}).strict().refine(({ anchorMs, events }) => events.every(([kind, time], i) =>
  time >= anchorMs - 2000 && time < anchorMs + 2000 &&
  !events.slice(0, i).some(([k, t]) => k === kind && Math.abs(time - t) < 1500)))).min(1);

class ValidationError extends Error {}

async function validate() {
  const cases = labels.parse(read(directory + "/labels.json"));
  const archive = read("golden/results/2026-12-19-adaptive-occlusion.json");
  const known = new Set([archive.hallwaySha256, archive.alternateSha256,
    ...["labels", "detector"].flatMap(id =>
      Object.values(read("golden/vision/" + id + ".json").files).map(([, sha]) => sha))]);
  const media = new Map();
  const windows = new Set();
  for (const { clip, sha256, anchorMs } of cases) {
    if (known.has(sha256)) throw new ValidationError("Development recording reused");
    const key = sha256 + "-" + anchorMs;
    if (windows.has(key)) throw new ValidationError("Repeated window");
    windows.add(key);
    const file = directory + "/" + clip;
    if (!media.has(clip)) {
      if (!lstatSync(file).isFile()) throw new ValidationError("Expected a regular file");
      const hash = createHash("sha256");
      for await (const block of createReadStream(file)) hash.update(block);
      const seconds = Number(execFileSync(process.env.FFPROBE_PATH || "ffprobe", [
        "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", file,
      ], { timeout: 15000, stdio: ["ignore", "pipe", "ignore"] }));
      media.set(clip, { digest: hash.digest("hex"), seconds });
    }
    const { digest, seconds } = media.get(clip);
    if (sha256 !== digest || !Number.isFinite(seconds) || seconds * 1000 < anchorMs + 2000)
      throw new ValidationError("Unexpected recording or truncated window");
  }
  delete process.env.DATABASE_URL;
  delete process.env.S3_BUCKET_NAME;
  const { sampleVisuals } = await import("../server/services/visual-review.ts");
  const diagnostics = process.argv.includes("--diagnostics");
  const totals = { windows: 0, controls: 0, controlsWithExtras: 0, matched: 0, missed: 0, extras: 0 };
  for (const [i, { clip, anchorMs, events }] of cases.entries()) {
    const input = { projectRef: "a".repeat(24), revision: "b".repeat(24), segmentId: 1,
      gap: { startMs: anchorMs, endMs: anchorMs + 2000 } };
    const { report, objects, detector } = await sampleVisuals(input, directory + "/" + clip,
      anchorMs, "adaptive", true, true, true);
    if (!detector?.completed || !detector.association) throw new ValidationError("Incomplete detector");
    const left = [...events];
    let extras = 0;
    for (const o of objects) {
      const index = left.findIndex(([kind, time]) =>
        o.kind === kind && Math.abs(report.samplesMs[o.focus] - time) <= 500);
      if (index < 0) extras++;
      else left.splice(index, 1);
    }
    const matched = events.length - left.length;
    totals.windows++;
    totals.matched += matched;
    totals.missed += left.length;
    totals.extras += extras;
    if (!events.length) {
      totals.controls++;
      if (extras) totals.controlsWithExtras++;
    }

    // Allowlist aggregate evidence only. Do not log file names, labels, times,
    // hashes or the raw detector response for a private validation clip.
    const { burstFrames, regions, trackStarts, breaks, associated, anchored,
      conflicts, gripChecks, reacquired, tilted } = detector.association;
    console.log({ caseNumber: i + 1, matched, missed: left.length, extras, burstFrames,
      ...(diagnostics ? { regions, trackStarts, breaks, associated, anchored,
        conflicts, gripChecks, reacquired, tilted } : {}) });
  }
  if (diagnostics) console.log(totals);
}

validate().catch(error => {
  if (error instanceof ValidationError) console.error(error.message);
  if (error instanceof z.ZodError) console.error("Invalid label at", error.issues[0].path.join("."));
  console.error("Validation stopped. Check the local manifest, new source hashes, durations and detector setup.");
  process.exitCode = 1;
});
