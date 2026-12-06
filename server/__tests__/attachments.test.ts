/** One-drop: files NarrateCue doesn't read are kept with the project; WebVTT captions are read. */
import fs from "fs";
import os from "os";
import path from "path";
import express from "express";
import request from "supertest";
import { storage } from "../storage";
import { registerLibraryRoutes } from "../routes/library";
import { attachmentsOf, removeAllAttachments } from "../services/attachments";
import { storageUsedBy } from "@shared/limits";
import { vttToSrtText, parseTimedScript } from "@shared/script-import";

beforeAll(() => { delete process.env.S3_BUCKET_NAME; });

const project = () => storage.createFile({
  filename: "att.mp4", originalName: "att.mp4", fileName: "att.mp4", size: 1000, mimeType: "video/mp4", s3Key: "local/att.mp4",
  status: "uploaded", transcript: null, metadata: { duration: 10 }, ownerId: null,
} as any);

const app = express();
app.use((req: any, _res, next) => { req.session = { userId: null, username: "studio-owner", owner: true }; next(); });
registerLibraryRoutes(app, storage);

test("keeps, lists, downloads and removes an attachment, and counts it in storage", async () => {
  const f = await project();
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "att-")), "Script Pages.pdf");
  fs.writeFileSync(tmp, "%PDF-1.4 pretend screenplay");

  const added = await request(app).post(`/api/files/${f.id}/attachments`).attach("file", tmp);
  expect(added.status).toBe(201);
  expect(added.body).toMatchObject({ name: "Script Pages.pdf", size: 27 });
  expect(added.body.key).toBeUndefined();

  const list = await request(app).get(`/api/files/${f.id}/attachments`);
  expect(list.body.map((a: any) => a.name)).toEqual(["Script Pages.pdf"]);
  expect(list.body[0].key).toBeUndefined();

  const dl = await request(app).get(`/api/files/${f.id}/attachments/${added.body.id}`).buffer(true).parse((res, cb) => {
    const chunks: Buffer[] = []; res.on("data", (c: Buffer) => chunks.push(c)); res.on("end", () => cb(null, Buffer.concat(chunks)));
  });
  expect(dl.status).toBe(200);
  expect(String(dl.headers["content-disposition"])).toMatch(/attachment/);
  expect(dl.body.toString()).toContain("pretend screenplay");

  const saved = (await storage.getFile(f.id))!;
  expect(storageUsedBy([saved], { userId: null, owner: true })).toBe(1000 + 27);

  const gone = await request(app).delete(`/api/files/${f.id}/attachments/${added.body.id}`);
  expect(gone.status).toBe(200);
  expect(attachmentsOf((await storage.getFile(f.id))!)).toEqual([]);
  expect(fs.existsSync(path.join("uploads", path.basename(attachmentsOf(saved)[0].key)))).toBe(false);
});

test("a project's attachments go when the project goes", async () => {
  const f = await project();
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "att-")), "notes.txt");
  fs.writeFileSync(tmp, "Call Bob about the mix.");
  await request(app).post(`/api/files/${f.id}/attachments`).attach("file", tmp).expect(201);
  const saved = (await storage.getFile(f.id))!;
  const local = path.join("uploads", path.basename(attachmentsOf(saved)[0].key));
  expect(fs.existsSync(local)).toBe(true);
  await removeAllAttachments(saved);
  expect(fs.existsSync(local)).toBe(false);
});

test("an unknown attachment answers 404", async () => {
  const f = await project();
  expect((await request(app).get(`/api/files/${f.id}/attachments/nope`)).status).toBe(404);
  expect((await request(app).delete(`/api/files/${f.id}/attachments/nope`)).status).toBe(404);
});

describe("WebVTT", () => {
  const VTT = "WEBVTT\n\nNOTE made by hand\n\nSTYLE\n::cue { color: red }\n\n1\n00:01.000 --> 00:02.500 align:start\n<v Sintel>Hello <i>there</i>.\n\n00:00:03.000 --> 00:00:04.000\nSecond line.\n";
  it("turns into SRT text with speakers", () => {
    const srt = vttToSrtText(VTT);
    expect(srt).toMatch(/00:00:01[.,]000 --> 00:00:02[.,]500\nSintel: Hello there\./);
    expect(srt).toMatch(/00:00:03[.,]000 --> 00:00:04[.,]000\nSecond line\./);
    expect(srt).not.toMatch(/NOTE|STYLE|align/);
  });
  it("is read like an SRT", () => {
    const parsed = parseTimedScript(VTT) as any;
    const cues = parsed.cues ?? parsed.lines ?? parsed;
    expect(JSON.stringify(cues)).toContain("Second line.");
  });
});
