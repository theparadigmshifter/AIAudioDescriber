jest.mock("openai");
jest.mock("@anthropic-ai/sdk");

import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import express from "express";
import type { AddressInfo } from "net";
import { buildZip } from "../services/zip";
import { buildProjectZip, packageBaseName } from "../services/project-package";
import { buildDescriptiveTranscript } from "@shared/script";
import type { File, ScriptSegment } from "@shared/schema";
import { createWorkflowRoutes } from "../routes/workflow";
import { storage } from "../storage";

const row = (over: Partial<ScriptSegment>): ScriptSegment =>
  ({
    id: 1, fileId: 1, type: "ad", startMs: 0, endMs: 1000, originalText: "", description: "",
    emotion: "neutral", speaker: null, thumbnail: null, voice: null, order: 0,
    createdAt: new Date(), updatedAt: new Date(), ...over,
  }) as ScriptSegment;

const rows: ScriptSegment[] = [
  row({ id: 2, type: "dialog", startMs: 2500, endMs: 4000, originalText: "Say my name.", speaker: "Walter", order: 1 }),
  row({ id: 1, type: "ad", startMs: 0, endMs: 2300, description: "Walter stares at Skyler — café au lait in hand.", order: 0 }),
  row({ id: 3, type: "ad", startMs: 4200, endMs: 6000, description: "", order: 2 }),
];
const file = { id: 1, filename: "Pilot Ep 1 (final).mp4", audience: "children", metadata: {}, speakerSegments: [] } as unknown as File;

/** Unzip with the system tool, so we know real software can open the file. */
function unzipWithSystemTool(zip: Buffer): string {
  const dir = mkdtempSync(join(tmpdir(), "zip-test-"));
  writeFileSync(join(dir, "p.zip"), zip);
  execFileSync("unzip", ["-q", "p.zip"], { cwd: dir });
  return dir;
}

describe("zip writer", () => {
  test("opens in the system unzip tool, compressed and uncompressed entries alike", () => {
    const big = "repeat ".repeat(500);
    const dir = unzipWithSystemTool(buildZip([{ name: "a.txt", data: big }, { name: "b.txt", data: "x" }]));
    expect(readFileSync(join(dir, "a.txt"), "utf8")).toBe(big);
    expect(readFileSync(join(dir, "b.txt"), "utf8")).toBe("x");
  });
});

describe("project package", () => {
  test("safe file names", () => {
    expect(packageBaseName("Pilot Ep 1 (final).mp4")).toBe("Pilot_Ep_1_final");
    expect(packageBaseName("../../etc.mp4")).toBe("etc");
    expect(packageBaseName("???.mp4")).toBe("project");
  });

  test("transcript: time order, descriptions copied exactly, empty slots left out", () => {
    const t = buildDescriptiveTranscript(rows, "Pilot");
    const lines = t.split("\n").filter((l) => l.startsWith("["));
    expect(lines).toEqual([
      "[00:00:00.000 - 00:00:02.300]  AUDIO DESCRIPTION: Walter stares at Skyler — café au lait in hand.",
      "[00:00:02.500 - 00:00:04.000]  WALTER: Say my name.",
    ]);
  });

  test("zip holds both SRTs, transcript, script and README", () => {
    const { name, zip } = buildProjectZip(file, rows);
    expect(name).toBe("Pilot_Ep_1_final.zip");
    const dir = unzipWithSystemTool(zip);
    const read = (f: string) => readFileSync(join(dir, f), "utf8");
    // Every file has one extension only (owner, Dec 6, 2026).
    for (const f of readdirSync(dir)) expect(f.split(".").length).toBe(2);
    expect(read("Pilot_Ep_1_final_AD.srt")).toContain("Walter stares at Skyler — café au lait in hand.");
    expect(read("Pilot_Ep_1_final_AD.srt")).not.toContain("Say my name");
    expect(read("Pilot_Ep_1_final_full.srt")).toContain("Walter: Say my name.");
    expect(read("Pilot_Ep_1_final_transcript.txt")).toContain("AUDIO DESCRIPTION:");
    const script = JSON.parse(read("Pilot_Ep_1_final_script.json"));
    expect(script.audience).toBe("children");
    expect(script.rows.map((r: ScriptSegment) => r.startMs)).toEqual([2500, 0, 4200]);
    expect(read("README.txt")).toContain("Descriptions written: 1 of 2 slots");
    expect(read("README.txt")).toContain("children's content");
  });
});

describe("route", () => {
  let base = "";
  let server: ReturnType<express.Express["listen"]>;
  beforeAll(() => {
    const app = express();
    app.use("/api", createWorkflowRoutes(storage));
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  afterAll(() => server.close());

  test("downloads a zip for a project, 404 for a missing one", async () => {
    const r = await fetch(`${base}/script/1/package`);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/zip");
    expect(r.headers.get("content-disposition")).toMatch(/attachment; filename="[^"]+\.zip"/);
    const zip = Buffer.from(await r.arrayBuffer());
    expect(zip.subarray(0, 4).toString("hex")).toBe("504b0304");
    expect((await fetch(`${base}/script/99999/package`)).status).toBe(404);
  });
});
