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

test("window variant: clip offsets sent, text returned exactly as written, thinking billed as output", async () => {
  const fetchImpl = jest.fn().mockResolvedValue(ok({
    modelVersion: "gemini-3.8-flash",
    candidates: [{ finishReason: "STOP", content: { parts: [{ text: "plan", thought: true }, { text: "  Proog grips Emo's arm.  " }] } }],
    usageMetadata: { promptTokenCount: 13000, candidatesTokenCount: 20, thoughtsTokenCount: 100 },
  }));
  const g = new GeminiVideoDescriber({ apiKey: "k", fetchImpl });
  const r = await g.describe({ file, system: "rules", text: "ctx", model: "gemini-3.8-flash", window: { startMs: 5000, endMs: 52500 }, mediaResolution: "low" });
  const [url, init] = fetchImpl.mock.calls[0];
  expect(url).toContain("/models/gemini-3.8-flash:generateContent");
  expect(init.headers["x-goog-api-key"]).toBe("k");
  const body = JSON.parse(init.body);
  expect(body.systemInstruction.parts[0].text).toBe("rules");
  expect(body.contents[0].parts[0]).toEqual({ fileData: { fileUri: file.uri, mimeType: "video/mp4" }, videoMetadata: { startOffset: "5.000s", endOffset: "52.500s" } });
  expect(body.generationConfig.mediaResolution).toBe("MEDIA_RESOLUTION_LOW");
  expect(r).toEqual({ text: "Proog grips Emo's arm.", provider: "google", model: "gemini-3.8-flash", inputTokens: 13000, outputTokens: 120 });
});

test("whole-film variant sends no clip offsets", async () => {
  const fetchImpl = jest.fn().mockResolvedValue(ok({ candidates: [{ content: { parts: [{ text: "x" }] } }] }));
  await new GeminiVideoDescriber({ apiKey: "k", fetchImpl }).describe({ file, system: "s", text: "t", model: "m" });
  const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
  expect(body.contents[0].parts[0].videoMetadata).toBeUndefined();
  expect(body.generationConfig.mediaResolution).toBeUndefined();
});

test("a safety block is an error, never an empty description", async () => {
  const blocked = jest.fn().mockResolvedValue(ok({ promptFeedback: { blockReason: "SAFETY" } }));
  await expect(new GeminiVideoDescriber({ apiKey: "k", fetchImpl: blocked }).describe({ file, system: "s", text: "t", model: "m" })).rejects.toThrow(/declined/);
  const stopped = jest.fn().mockResolvedValue(ok({ candidates: [{ finishReason: "SAFETY", content: { parts: [] } }] }));
  await expect(new GeminiVideoDescriber({ apiKey: "k", fetchImpl: stopped }).describe({ file, system: "s", text: "t", model: "m" })).rejects.toThrow(/declined/);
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
  expect(rs[2]).toMatchObject({ variant: "window", resolution: "default" });
  expect(runnersFor(["gemini-window"], "low")[0]).toMatchObject({ resolution: "low" });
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
