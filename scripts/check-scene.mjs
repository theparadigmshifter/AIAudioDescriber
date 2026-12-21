// Optional offline end-to-end detector replay. Requires FFmpeg with flite,
// the bundled Silero model and onnxruntime-node. No project or provider.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspectCue } from "../shared/cue-evidence.ts";

delete process.env.DATABASE_URL;
delete process.env.S3_BUCKET_NAME;
const { analyzeScene } = await import("../server/services/scene-check.ts");
const dir = mkdtempSync(join(tmpdir(), "scene-replay-"));
try {
  const clip = join(dir, "sample.mp4");
  const stem = join(dir, "speech.wav");
  const ff = (...args) => execFileSync(process.env.FFMPEG_PATH || "ffmpeg", ["-v", "error", ...args]);
  ff("-f", "lavfi", "-i",
    "flite=text='She puts the key under the cup and turns to the door.':voice=slt,adelay=500,apad=whole_dur=10", stem);
  ff("-f", "lavfi", "-i",
    "color=black:s=320x180:r=24:d=10,drawbox=x=5:y=10:w=60:h=50:color=white:t=fill:enable='gte(t,1.25)',drawbox=color=white:t=fill:enable='gte(t,2.5)'",
    "-i", stem, "-f", "lavfi", "-i", "sine=f=1100:d=0.6,adelay=4100,apad=whole_dur=10",
    "-filter_complex", "[1:a][2:a]amix=inputs=2:normalize=0[a]", "-map", "0:v", "-map", "[a]",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", clip);

  const input = { segmentId: 1, projectRef: "demo", revision: "cut-1",
    gap: { startMs: 3000, endMs: 9000 }, durationMs: 10000, take: { startMs: 3000, durationMs: 2650 } };
  const dialogue = [{ startMs: 500, endMs: 2800 }];
  for (const track of [null, stem]) {
    const report = await analyzeScene({ input, dialogue }, clip, track);
    assert.equal(report.speechSource, track ? "dialogue" : "programme");
    assert.deepEqual(report.events.map(e => [e.kind, e.startMs]), [["picture_change", 1250], ["cut", 2500]]);
    const heard = report.protected.find(r => r.source === "detector" && r.startMs <= 1250 && r.endMs > 3000);
    assert.ok(heard, "Detector must catch speech after the supplied caption");
    const tone = report.protected.find(r => r.source === "levels" && Math.abs(r.startMs - 4100) <= 50);
    assert.ok(tone && tone.endMs >= 4700 && tone.endMs <= 4800, "Protect the full tone");
    const result = inspectCue(report, input, report.events[0].eventId);
    assert.ok(result.reasons.includes("take_outside_window"));
    assert.ok(result.windows.some(w => w.startMs >= tone.endMs && w.endMs === 8800));
    console.log(report.speechSource, { speechEndMs: heard.endMs, tone, windows: result.windows, reasons: result.reasons });
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
