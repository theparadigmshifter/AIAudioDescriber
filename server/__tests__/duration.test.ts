import { execFileSync } from "child_process";
import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { storage } from "../storage";
import { fillMissingDurations } from "../services/duration";

test("a video with no length gets one measured (Library: no more \"Duration: Unknown\")", async () => {
  let clip: string;
  try {
    clip = join(mkdtempSync(join(tmpdir(), "dur-")), "c.mp4");
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=160x90:d=2.5", "-pix_fmt", "yuv420p", clip]);
  } catch {
    return; // no ffmpeg here
  }
  const f = await storage.createFile({
    filename: "d.mp4", originalName: "d.mp4", fileName: "d.mp4", size: 1, mimeType: "video/mp4",
    s3Key: "uploads/d.mp4", s3Url: null, status: "transcribed", processingProgress: 100, metadata: {},
  } as any);
  fillMissingDurations(storage, [f], async () => clip);
  for (let i = 0; i < 50 && !(((await storage.getFile(f.id))!.metadata as any)?.duration); i++) await new Promise((r) => setTimeout(r, 100));
  expect(((await storage.getFile(f.id))!.metadata as any).duration).toBeCloseTo(2.5, 1);
}, 20_000);

test("local project keys never go to the signed URL resolver", async () => {
  const project = await storage.createFile({
    filename: "absent.mp4", originalName: "absent.mp4", fileName: "absent.mp4",
    size: 1, mimeType: "video/mp4", s3Key: "local/absent.mp4", status: "transcribed",
  });
  const sign = jest.fn(async () => "");
  fillMissingDurations(storage, [project], sign);
  expect(sign).not.toHaveBeenCalled();
});
