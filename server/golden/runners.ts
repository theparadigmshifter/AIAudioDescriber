/**
 * Which models the golden set runs ("runners"), and the rough token counts
 * behind the dry-run estimate. Pure functions, no AI calls.
 */
import { AI_MODELS, GEMINI_VIDEO_TOKENS_PER_SECOND } from "../config/ai-models";
import type { GeminiVariant } from "../services/describers/gemini-video";
import { ESTIMATE } from "./score";

/** One column of the report: a Claude tier, or a Gemini variant. */
export type Runner =
  | { label: string; kind: "claude"; model: string }
  | { label: string; kind: "gemini"; model: string; variant: GeminiVariant; resolution: "low" | "default" };

/**
 * Whole film defaults to low resolution: every gap pays for the whole film,
 * so default resolution would cost about three times as much.
 */
export function runnersFor(keys: string[], geminiResolution?: "low" | "default"): Runner[] {
  const out: Runner[] = [];
  const gemini = (variant: GeminiVariant) => {
    const resolution = geminiResolution ?? (variant === "whole" ? "low" : "default");
    const what = variant === "whole" ? "whole film" : `±${AI_MODELS.geminiWindowSeconds} s window`;
    out.push({ label: `${AI_MODELS.gemini} (${what}, ${resolution} res)`, kind: "gemini", model: AI_MODELS.gemini, variant, resolution });
  };
  for (const k of keys) {
    if (k === "fast" || k === "best") out.push({ label: AI_MODELS.claudeFor(k), kind: "claude", model: AI_MODELS.claudeFor(k) });
    else if (k === "gemini") { gemini("whole"); gemini("window"); }
    else if (k === "gemini-whole") gemini("whole");
    else if (k === "gemini-window") gemini("window");
    else throw new Error(`Unknown model "${k}". Use fast, best, gemini, gemini-whole or gemini-window.`);
  }
  return out;
}

/** The stretch of film shown to Gemini's window variant for one gap. */
export function windowFor(cue: { startMs: number; endMs: number }, durationMs: number) {
  const pad = AI_MODELS.geminiWindowSeconds * 1000;
  return { startMs: Math.max(0, cue.startMs - pad), endMs: Math.min(durationMs, cue.endMs + pad) };
}

/** Rough tokens for one gap, for the dry-run estimate. */
export function estimateTokens(r: Runner, cue: { startMs: number; endMs: number }, durationMs: number) {
  if (r.kind === "claude") return { input: ESTIMATE.inputTokensPerGap, output: ESTIMATE.outputTokensPerGap };
  const w = r.variant === "whole" ? { startMs: 0, endMs: durationMs } : windowFor(cue, durationMs);
  const seconds = (w.endMs - w.startMs) / 1000;
  return { input: Math.round(seconds * GEMINI_VIDEO_TOKENS_PER_SECOND[r.resolution]) + 1500, output: ESTIMATE.outputTokensPerGap };
}
