/**
 * CLAUDE.md non-negotiable: S3 objects are private, presigned links only.
 * These tests fail if a public ACL or the old AWS SDK v2 comes back.
 */
import { readdirSync, readFileSync, statSync, writeFileSync, mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

const sent: any[] = [];
jest.mock("@aws-sdk/client-s3", () => {
  const actual = jest.requireActual("@aws-sdk/client-s3");
  return { ...actual, S3Client: jest.fn().mockImplementation(() => ({ send: async (cmd: any) => { sent.push(cmd); return {}; } })) };
});
jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: jest.fn(async (_c: unknown, cmd: any, opts: { expiresIn: number }) => `https://signed.example/${cmd.input.Key}?X-Amz-Expires=${opts.expiresIn}`),
}));

import { getFileUrl, PLAYBACK_LINK_SECONDS, uploadFile } from "../services/s3";

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (f === "__tests__" || f === "node_modules") return [];
    return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

test("no server code asks S3 for a public ACL or uses AWS SDK v2", () => {
  for (const file of sources(join(__dirname, ".."))) {
    const code = readFileSync(file, "utf8");
    expect({ file, publicAcl: /public-read|ACL\s*:/.test(code) }).toEqual({ file, publicAcl: false });
    expect({ file, sdkV2: /from ["']aws-sdk["']|require\(["']aws-sdk["']\)/.test(code) }).toEqual({ file, sdkV2: false });
  }
});

test("uploads are private (no ACL) and come back with an expiring link", async () => {
  const tmp = join(mkdtempSync(join(tmpdir(), "s3-")), "clip.mp4");
  writeFileSync(tmp, Buffer.from("video"));
  const r = await uploadFile(tmp, "clip.mp4", "video/mp4");
  const put = sent.find((c) => c.constructor.name === "PutObjectCommand");
  expect(put.input.ACL).toBeUndefined();
  expect(r.key).toMatch(/^uploads\/.+\.mp4$/);
  expect(r.url).toContain("X-Amz-Expires=3600");
});

test("playback links are presigned and outlast an editing session", async () => {
  expect(await getFileUrl("uploads/a.mp4", PLAYBACK_LINK_SECONDS)).toBe(`https://signed.example/uploads/a.mp4?X-Amz-Expires=${6 * 3600}`);
});
