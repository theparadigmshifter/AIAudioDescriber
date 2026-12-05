import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { GeminiVideoDescriber, gapLocation, offset, videoMimeType } from "../services/describers/gemini-video";
import { estimateTokens, runnersFor, windowFor } from "../golden/runners";
import { buildPrompt } from "../services/gap-describer";
import type { ScriptSegment } from "@shared/schema";

const file = { name: "files/abc", uri: "https://example/files/abc", mimeType: "video/mp4" };
const ok = (body: unknown, headers: Record<string, string> = {}) =>
  ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body), headers: { get: (k: string) => headers[k.toLowerCase()] ?? null } }) as unknown as Response;

afterEach(() => {
  delete process.env.AI_GEMINI_MODEL;
  delete process.env.AI_GEMINI_WINDOW_SECONDS;
});

test("needs a key", () => {
  const saved = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  expect(() => new GeminiVideoDescriber()).toThrow(/GEMINI_API_KEY/);
  if (saved) process.env.GEMINI_API_KEY = saved;
});

const done = (text: string, usage: Record<string, number> = {}) => ({
  status: "completed", model: "gemini-4-hydrogen",
  steps: [
    { type: "user_input", content: [{ type: "text", text: "ctx" }] },
    { type: "thought", summary: [{ type: "text", text: "plan" }] },
    { type: "model_output", content: [{ type: "text", text }] },
  ],
  usage,
});

test("window variant: Interactions API, clip offsets, not stored, text exactly as written, thinking billed as output", async () => {
  const fetchImpl = jest.fn().mockResolvedValue(ok(done("  Proog grips Emo's arm.  ", { total_input_tokens: 13000, total_output_tokens: 20, total_thought_tokens: 100 })));
  const g = new GeminiVideoDescriber({ apiKey: "k", fetchImpl });
  const r = await g.describe({ file, system: "rules", text: "ctx", model: "gemini-4-hydrogen", window: { startMs: 5000, endMs: 52500 }, resolution: "high" });
  const [url, init] = fetchImpl.mock.calls[0];
  expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
  expect(init.headers["x-goog-api-key"]).toBe("k");
  const body = JSON.parse(init.body);
  expect(body.store).toBe(false);
  expect(body.system_instruction).toBe("rules");
  expect(body.input[0]).toEqual({
    type: "video", uri: file.uri, mime_type: "video/mp4", resolution: "high",
    processing: { type: "static", start_offset: "5.000s", end_offset: "52.500s" },
  });
  expect(body.input[1]).toEqual({ type: "text", text: "ctx" });
  expect(r).toEqual({ text: "Proog grips Emo's arm.", provider: "google", model: "gemini-4-hydrogen", inputTokens: 13000, outputTokens: 120 });
});

test("whole film sends no clip; agentic asks Gemini to navigate and counts what it loads as input", async () => {
  const fetchImpl = jest.fn().mockResolvedValue(ok(done("x", { total_input_tokens: 500, total_tool_use_tokens: 9000, total_output_tokens: 10 })));
  const g = new GeminiVideoDescriber({ apiKey: "k", fetchImpl });
  await g.describe({ file, system: "s", text: "t", model: "m" });
  expect(JSON.parse(fetchImpl.mock.calls[0][1].body).input[0].processing).toBeUndefined();
  const r = await g.describe({ file, system: "s", text: "t", model: "m", agentic: true });
  expect(JSON.parse(fetchImpl.mock.calls[1][1].body).input[0].processing).toBe("agentic");
  expect(r.inputTokens).toBe(9500);
  await expect(g.describe({ file, system: "s", text: "t", model: "m", agentic: true, window: { startMs: 0, endMs: 1 } })).rejects.toThrow(/whole film/);
});

test("failed, cut-short or empty answers are errors, never a description", async () => {
  const call = (body: unknown) => new GeminiVideoDescriber({ apiKey: "k", fetchImpl: jest.fn().mockResolvedValue(ok(body)) }).describe({ file, system: "s", text: "t", model: "m" });
  await expect(call({ status: "failed", error: { message: "blocked" } })).rejects.toThrow(/did not finish.*blocked/);
  await expect(call({ ...done("A man wal"), status: "incomplete" })).rejects.toThrow(/did not finish/);
  await expect(call(done("   "))).rejects.toThrow(/no description/);
});

test("upload: resumable start, bytes, then waits until ACTIVE", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gem-"));
  const path = join(dir, "clip.mov");
  writeFileSync(path, "video-bytes");
  const fetchImpl = jest.fn()
    .mockResolvedValueOnce(ok({}, { "x-goog-upload-url": "https://upload/here" }))
    .mockResolvedValueOnce(ok({ file: { name: "files/abc", uri: "u", state: "PROCESSING" } }))
    .mockResolvedValueOnce(ok({ name: "files/abc", uri: "u", mimeType: "video/mov", state: "ACTIVE" }));
  const f = await new GeminiVideoDescriber({ apiKey: "k", fetchImpl, pollMs: 1 }).uploadVideo(path, "clip");
  expect(fetchImpl.mock.calls[0][1].headers["X-Goog-Upload-Header-Content-Type"]).toBe("video/mov");
  expect(fetchImpl.mock.calls[0][1].headers["X-Goog-Upload-Header-Content-Length"]).toBe("11");
  expect(fetchImpl.mock.calls[1][0]).toBe("https://upload/here");
  expect(fetchImpl.mock.calls[2][0]).toContain("/v1beta/files/abc");
  expect(f).toEqual({ name: "files/abc", uri: "u", mimeType: "video/mov" });
});

test("helpers: mime types, offsets, gap location", () => {
  expect(videoMimeType("a.MP4")).toBe("video/mp4");
  expect(() => videoMimeType("a.mkv")).toThrow(/MP4/);
  expect(offset(-5)).toBe("0.000s");
  expect(gapLocation({ startMs: 65000, endMs: 70500 })).toMatch(/01:05\.0 to 01:10\.5 .*whole film/);
  expect(gapLocation({ startMs: 65000, endMs: 70500 }, { startMs: 45000, endMs: 90500 })).toMatch(/20\.0 s to 25\.5 s into what you see/);
});

test("runners: gemini means both variants; window clamped to the film; whole film costs more", () => {
  const rs = runnersFor(["fast", "gemini"]);
  expect(rs.map((r) => r.kind)).toEqual(["claude", "gemini", "gemini"]);
  expect(rs[1]).toMatchObject({ variant: "whole", resolution: "low" });
  expect(rs[2]).toMatchObject({ variant: "window" });
  expect(rs[2]).toMatchObject({ resolution: "high" });
  expect(runnersFor(["gemini-window"], "low")[0]).toMatchObject({ resolution: "low" });
  expect(runnersFor(["gemini-agentic"])[0]).toMatchObject({ variant: "agentic", resolution: "low" });
  expect(() => runnersFor(["gpt"])).toThrow(/Unknown model/);
  expect(windowFor({ startMs: 5000, endMs: 8000 }, 30000)).toEqual({ startMs: 0, endMs: 28000 });
  const cue = { startMs: 100_000, endMs: 105_000 };
  expect(estimateTokens(rs[1], cue, 658_320).input).toBeGreaterThan(estimateTokens(rs[2], cue, 658_320).input);
});

test("video prompt keeps the same rules and length limit; only the 'what you see' paragraph changes", () => {
  const base = { fileId: 0, emotion: "neutral", thumbnail: null, voice: null, confidence: null, createdAt: new Date(), updatedAt: new Date(), speaker: null, description: "", originalText: "", order: 0 };
  const slot = { ...base, id: 1, type: "ad", startMs: 1000, endMs: 5000 } as ScriptSegment;
  const frames = buildPrompt([slot], slot, 4);
  const video = buildPrompt([slot], slot, 4, "general", [], "video");
  expect(frames.system).toMatch(/still frames/);
  expect(video.system).toMatch(/the video itself/);
  expect(video.system).not.toMatch(/still frames/);
  expect(video.text).toBe(frames.text);
  const tail = (s: string) => s.slice(s.indexOf("Do not invent names"));
  expect(tail(video.system)).toBe(tail(frames.system));
});
