/**
 * The existing checks' results in the shared shape (rules engine S1).
 * Their own types stay as they are; these only translate.
 */
import type { FinalCheck } from "../final-check";
import type { SubtitleIssue, SubtitleProfile } from "../subtitle-spec";
import { makeReport, type Issue, type Report } from "./core";
import { NETFLIX_AD_FINAL } from "./profiles";

/** The Final export check as a report. audio=false leaves out what only stops audio exports. */
export function finalCheckReport(check: FinalCheck, opts: { audio: boolean } = { audio: true }): Report {
  const issues: Issue[] = check.items
    .filter((i) => opts.audio || !i.audioOnly)
    .map((i) => ({
      rule: i.code,
      domain: "audio-description",
      severity: i.severity,
      startMs: i.startMs,
      ref: i.segmentId === null ? null : { segmentId: i.segmentId },
      message: i.message,
      ...(i.values ? { values: i.values } : {}),
      audioOnly: i.audioOnly,
    }));
  return makeReport(NETFLIX_AD_FINAL.id, "audio-description", issues);
}

const SUB_MESSAGE: Record<SubtitleIssue["kind"], (v: number, l: number) => string> = {
  "too-fast": (v, l) => `Reads at ${v} characters a second; the limit is ${l}.`,
  "too-short": (v, l) => `On screen ${(v / 1000).toFixed(2)} s; the minimum is ${(l / 1000).toFixed(2)} s.`,
  "too-long": (v, l) => `On screen ${(v / 1000).toFixed(1)} s; the maximum is ${(l / 1000).toFixed(1)} s.`,
  "too-wide": (v, l) => `A line has ${v} characters; the limit is ${l}.`,
  "too-many-lines": (v, l) => `${v} lines; the limit is ${l}.`,
};

/** Subtitle shaping problems as a report. They never stop a working download, so they are warnings. */
export function subtitleReport(issues: SubtitleIssue[], profile: SubtitleProfile): Report {
  return makeReport(profile.id, "subtitles", issues.map((i) => ({
    rule: i.kind,
    domain: "subtitles",
    severity: "warn",
    startMs: i.startMs,
    ref: { index: i.index },
    message: SUB_MESSAGE[i.kind](i.value, i.limit),
    values: { value: i.value, limit: i.limit, text: i.text },
  })));
}
