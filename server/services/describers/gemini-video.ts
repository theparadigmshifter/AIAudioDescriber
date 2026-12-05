/**
 * Descriptions from Gemini watching the video itself (roadmap item 9).
 * Golden-set comparison only: not wired into the app unless it wins.
 *
 * Plain REST calls to Google's Gemini API (no extra library), using the
 * Interactions API (`/v1beta/interactions`, Google's current default; the
 * older generateContent is "legacy"). Reads GEMINI_API_KEY. The clip is
 * uploaded once (Files API), then every gap is a question about that upload:
 *   - "whole": the whole film is in view for every gap (best sense of who is
 *     who; dearer, as every call pays for the whole film);
 *   - "agentic": the whole film is available, but Gemini loads only the
 *     frames, sound or transcript it decides it needs (Google: up to 88%
 *     fewer tokens on long videos);
 *   - "window": only a stretch either side of the gap (Gemini clips the video
 *     by start/end offset; cheaper).
 *
 * Every request is sent with `store: false`, so Google does not keep the
 * request and answer (the Interactions API stores them by default).
 * Text comes back exactly as the model wrote it, trimmed of surrounding
 * whitespace only. Google keeps uploads for about 48 hours; `deleteVideo`
 * removes one sooner. Checked against Google's docs on Dec 5, 2026.
 */
import { readFileSync, statSync } from "fs";
import { extname } from "path";
import type { DescribeResult } from "./types";

const API = "https://generativelanguage.googleapis.com";

export type GeminiVariant = "whole" | "agentic" | "window";
/** Picture detail per frame. Google's default is "low" (~100 tokens per second of video); "high" is ~300. */
export type GeminiResolution = "low" | "high";

/** Pins the API's behaviour to the revision this code was written against. */
const API_REVISION = "2026-05-20";

export interface GeminiVideoFile {
  /** Google's id for the upload, e.g. "files/abc123". */
  name: string;
  uri: string;
  mimeType: string;
}

export interface GeminiDescribeRequest {
  file: GeminiVideoFile;
  system: string;
  text: string;
  model: string;
  /** Only this stretch of the video is shown (the "window" variant). Omit for the whole film. */
  window?: { startMs: number; endMs: number };
  /** Let Gemini navigate the film itself instead of taking every frame. Not with `window`. */
  agentic?: boolean;
  resolution?: GeminiResolution;
  maxTokens?: number;
}

type Fetch = typeof fetch;

const MIME: Record<string, string> = {
  ".mp4": "video/mp4", ".mov": "video/mov", ".webm": "video/webm", ".mpeg": "video/mpeg",
  ".mpg": "video/mpg", ".avi": "video/avi", ".wmv": "video/wmv", ".flv": "video/x-flv", ".3gp": "video/3gpp",
};

export function videoMimeType(path: string): string {
  const m = MIME[extname(path).toLowerCase()];
  if (!m) throw new Error(`Gemini does not take ${extname(path) || "this"} video files; convert to MP4 first.`);
  return m;
}

/** Google's duration format: seconds with a trailing "s", e.g. "12.500s". */
export const offset = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(3)}s`;

export class GeminiVideoDescriber {
  private apiKey: string;
  private fetch: Fetch;
  private pollMs: number;

  constructor(opts: { apiKey?: string; fetchImpl?: Fetch; pollMs?: number } = {}) {
    const key = opts.apiKey ?? process.env.GEMINI_API_KEY;
    if (!key) throw new Error("GEMINI_API_KEY is not set.");
    this.apiKey = key;
    this.fetch = opts.fetchImpl ?? fetch;
    this.pollMs = opts.pollMs ?? 5000;
  }

  private headers(extra: Record<string, string> = {}) {
    return { "x-goog-api-key": this.apiKey, ...extra };
  }

  private async json(res: Response, what: string) {
    if (!res.ok) throw new Error(`Gemini ${what} failed: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    return res.json();
  }

  /** Uploads a local video once and waits until Google has processed it. */
  async uploadVideo(path: string, displayName: string, timeoutMs = 10 * 60_000): Promise<GeminiVideoFile> {
    const mimeType = videoMimeType(path);
    const size = statSync(path).size;
    const start = await this.fetch(`${API}/upload/v1beta/files`, {
      method: "POST",
      headers: this.headers({
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(size),
        "X-Goog-Upload-Header-Content-Type": mimeType,
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({ file: { display_name: displayName } }),
    });
    if (!start.ok) throw new Error(`Gemini upload start failed: HTTP ${start.status} ${(await start.text()).slice(0, 300)}`);
    const uploadUrl = start.headers.get("x-goog-upload-url");
    if (!uploadUrl) throw new Error("Gemini upload start returned no upload link.");

    const done = await this.fetch(uploadUrl, {
      method: "POST",
      headers: { "X-Goog-Upload-Command": "upload, finalize", "X-Goog-Upload-Offset": "0", "Content-Length": String(size) },
      body: readFileSync(path),
    });
    let file = (await this.json(done, "upload")).file as { name: string; uri: string; mimeType?: string; state?: string };

    const deadline = Date.now() + timeoutMs;
    while (file.state === "PROCESSING") {
      if (Date.now() > deadline) throw new Error("Gemini is still processing the video; try again later.");
      await new Promise((r) => setTimeout(r, this.pollMs));
      file = await this.json(await this.fetch(`${API}/v1beta/${file.name}`, { headers: this.headers() }), "file status");
    }
    if (file.state && file.state !== "ACTIVE") throw new Error(`Gemini could not process the video (state ${file.state}).`);
    return { name: file.name, uri: file.uri, mimeType: file.mimeType ?? mimeType };
  }

  async deleteVideo(file: GeminiVideoFile): Promise<void> {
    await this.fetch(`${API}/v1beta/${file.name}`, { method: "DELETE", headers: this.headers() });
  }

  async describe(req: GeminiDescribeRequest): Promise<DescribeResult> {
    if (req.agentic && req.window) throw new Error("Agentic processing works on the whole film, not a window.");
    const video: Record<string, unknown> = { type: "video", uri: req.file.uri, mime_type: req.file.mimeType };
    if (req.resolution) video.resolution = req.resolution;
    if (req.agentic) video.processing = "agentic";
    else if (req.window) video.processing = { type: "static", start_offset: offset(req.window.startMs), end_offset: offset(req.window.endMs) };
    const body = {
      model: req.model,
      store: false,
      system_instruction: req.system,
      input: [video, { type: "text", text: req.text }],
      generation_config: { max_output_tokens: req.maxTokens ?? 16000 },
    };
    const res = await this.fetch(`${API}/v1beta/interactions`, {
      method: "POST",
      headers: this.headers({ "Content-Type": "application/json", "Api-Revision": API_REVISION }),
      body: JSON.stringify(body),
    });
    const out = await this.json(res, "description");

    // "incomplete" means cut short (e.g. out of tokens): a half sentence is not a draft.
    if (out.status !== "completed") {
      const why = out.error?.message ?? out.status ?? "no status";
      throw new Error(`Gemini did not finish this gap (${why}).`);
    }
    const outputs = (out.steps ?? []).filter((s: { type?: string }) => s.type === "model_output");
    const last = outputs[outputs.length - 1];
    const text = (last?.content ?? [])
      .filter((c: { type?: string; text?: string }) => c.type === "text" && typeof c.text === "string")
      .map((c: { text: string }) => c.text)
      .join("")
      .trim();
    if (!text) throw new Error("Gemini returned no description for this gap.");
    const u = out.usage ?? {};
    return {
      text,
      provider: "google",
      model: out.model ?? req.model,
      // Agentic mode loads frames and sound as "tool use" tokens, billed as input.
      inputTokens: (u.total_input_tokens ?? 0) + (u.total_tool_use_tokens ?? 0),
      // Thinking is billed as output.
      outputTokens: (u.total_output_tokens ?? 0) + (u.total_thought_tokens ?? 0),
    };
  }
}

/**
 * The gap's place in the video, in the words Gemini timestamps use (MM:SS),
 * added to the prompt so the model knows which seconds to describe.
 */
export function gapLocation(gap: { startMs: number; endMs: number }, window?: { startMs: number; endMs: number }): string {
  const mmss = (ms: number) => {
    const s = Math.max(0, ms) / 1000;
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${(s % 60).toFixed(1).padStart(4, "0")}`;
  };
  const at = `Describe what is on screen from ${mmss(gap.startMs)} to ${mmss(gap.endMs)} of the film.`;
  if (!window) return `${at} You have the whole film; use it to know who is who.`;
  return (
    `${at} You are shown only ${mmss(window.startMs)} to ${mmss(window.endMs)} of the film, so the gap runs from ` +
    `${((gap.startMs - window.startMs) / 1000).toFixed(1)} s to ${((gap.endMs - window.startMs) / 1000).toFixed(1)} s into what you see.`
  );
}
