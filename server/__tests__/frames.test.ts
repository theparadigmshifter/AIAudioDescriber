import { execFileSync } from "child_process";
import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { detectCuts, framesForGap, grabFrame } from "../services/frames";

// A 6-second clip: 3 s red, then a cut to 3 s blue.
let clip = "";
let hasFfmpeg = true;
beforeAll(() => {
  try {
    clip = join(mkdtempSync(join(tmpdir(), "frames-")), "cut.mp4");
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "color=c=red:s=640x360:d=3", "-f", "lavfi", "-i", "color=c=blue:s=640x360:d=3",
      "-filter_complex", "[0][1]concat=n=2:v=1:a=0", "-pix_fmt", "yuv420p", clip]);
  } catch {
    hasFfmpeg = false;
  }
});
const maybe = (name: string, fn: () => Promise<void>) => test(name, async () => { if (hasFfmpeg) await fn(); }, 30_000);

maybe("finds the cut", async () => {
  const cuts = await detectCuts(clip, 1_000, 5_000);
  expect(cuts).toHaveLength(1);
  expect(Math.abs(cuts[0] - 3_000)).toBeLessThan(100);
});

maybe("grabs a JPEG", async () => {
  const jpeg = await grabFrame(clip, 1_500);
  expect(jpeg.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
});

maybe("plans and grabs frames for a gap, including one at the cut", async () => {
  const frames = await framesForGap(clip, 1_000, 5_000, 6_000);
  expect(frames.map((f) => f.role)).toContain("cut");
  expect(frames[0].role).toBe("before");
  expect(frames[frames.length - 1].role).toBe("after");
  expect(frames.every((f) => f.jpeg.length > 100)).toBe(true);
});

maybe("error messages never contain the video link", async () => {
  const link = "https://bucket.example.invalid/video.mp4?X-Amz-Signature=secret";
  await expect(grabFrame(link, 1_000)).rejects.toThrow(/^(?!.*X-Amz-Signature).*$/s);
});

maybe("the last gap works even when the video's length is unknown", async () => {
  // Gap 5.0–6.0 s ends at the end of the clip; the "after" moment (6.5 s) has no picture.
  const frames = await framesForGap(clip, 5_000, 6_000);
  expect(frames.length).toBeGreaterThan(0);
  for (const f of frames) expect(f.jpeg.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
});
