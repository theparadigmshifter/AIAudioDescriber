/** Demo projects: three films with dialogue and a named cast, one click, once per person. */
import fs from "fs";
import os from "os";
import path from "path";
import { storage } from "../storage";
import { addDemoProjects, demoOf, DEMO_FILMS, DemoError } from "../services/demo-projects";
import { getOrCreateScript } from "../services/script-store";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "demo-clips-"));
beforeAll(() => {
  delete process.env.S3_BUCKET_NAME;
  for (const f of DEMO_FILMS) fs.writeFileSync(path.join(dir, f.clip), "fake clip");
  process.env.DEMO_CLIPS_DIR = dir;
});
afterAll(() => {
  for (const f of fs.readdirSync("uploads").filter((n) => n.includes("_demo-clip_5min"))) fs.rmSync(path.join("uploads", f), { force: true });
  fs.rmSync(dir, { recursive: true, force: true });
});

test("adds the three films with their dialogue, speakers, clock and credit", async () => {
  const user = await storage.createUser({ username: `demo-${Date.now()}` } as any);
  const added = await addDemoProjects({ userId: user.id, owner: false });
  expect(added.map((a) => a.title)).toEqual(["Tears of Steel (demo)", "Sintel (demo)", "Night of the Living Dead (demo)"]);
  for (const a of added) {
    const file = (await storage.getFile(a.id))!;
    expect(file).toMatchObject({ ownerId: user.id, status: "transcribed", hasCustomTranscript: true, startTimecode: "00:00:00:00", aiTier: "best" });
    expect(file.s3Key).toMatch(/^local\//);
    const rows = (await getOrCreateScript(a.id))!;
    expect(rows.filter((r) => r.type === "dialog").length).toBeGreaterThan(10);
    expect(rows.some((r) => r.type === "ad")).toBe(true);
    expect(demoOf(file)?.credit).toMatch(/Night of the Living Dead|Blender Foundation/);
  }
  const sintel = (await storage.getFile(added[1].id))!;
  const speakers = new Set((sintel.transcript as Array<{ speaker?: string }>).map((l) => l.speaker));
  expect(Array.from(speakers).map((s) => String(s).toLowerCase()).sort()).toEqual(["shaman", "sintel"]);
  expect(demoOf((await storage.getFile(added[2].id))!)?.usOnly).toBe(true);

  // A second click adds nothing; another person gets their own copies.
  expect(await addDemoProjects({ userId: user.id, owner: false })).toEqual([]);
  const other = await storage.createUser({ username: `demo2-${Date.now()}` } as any);
  expect((await addDemoProjects({ userId: other.id, owner: false })).length).toBe(3);
});

test("says plainly when the clips aren't there", async () => {
  process.env.DEMO_CLIPS_DIR = path.join(dir, "missing");
  const user = await storage.createUser({ username: `demo3-${Date.now()}` } as any);
  await expect(addDemoProjects({ userId: user.id, owner: false })).rejects.toBeInstanceOf(DemoError);
  process.env.DEMO_CLIPS_DIR = dir;
});
