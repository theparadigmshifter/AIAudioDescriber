/**
 * Rules engine, step S1 (roadmap "One rules engine, two products", owner's go
 * Dec 7, 2026): one shape for rule profiles, the problems they find, and the
 * report, shared by the audio description checks and the subtitle checks.
 * Next steps build on it: SCC broadcast captions (S5), languages as data (S2),
 * the shot-change rule (S3) and "Check a subtitle file" (S4).
 *
 * The existing checks keep their own result types (the editor and the
 * subtitle dialog use them); adapters below turn them into this shape, so a
 * new check only has to speak this one. No rule ever changes words: a report
 * lists problems for a person to decide. Times are milliseconds of the video.
 */

/** What a rule set is about. */
export type RuleDomain = "audio-description" | "subtitles" | "broadcast-captions";

/** block: stops a Final export or a delivery. warn: shown, never stops one. */
export type Severity = "block" | "warn";

/** A named rule set: a delivery spec with its limits. */
export interface RuleProfile {
  id: string;
  /** English name; the client translates it. */
  name: string;
  domain: RuleDomain;
  /** Where the numbers come from (style guide, version, research note). */
  source: string;
  /** The profile's limits, by name (e.g. maxCharsPerLine: 42). */
  limits: Record<string, number>;
}

/** One problem a rule found. */
export interface Issue {
  /** Stable rule id within its domain, e.g. "too-fast", "not_approved". */
  rule: string;
  domain: RuleDomain;
  severity: Severity;
  /** Where it is: time in the video, and the line or subtitle it is about (null: the whole project). */
  startMs: number | null;
  ref: { segmentId?: number; index?: number } | null;
  /** Plain English for people; clients translate by rule id and values. */
  message: string;
  /** Numbers the message uses, for translation and sorting. */
  values?: Record<string, string | number>;
  /** True when it only matters for audio deliveries (voice-over, described mix). */
  audioOnly?: boolean;
}

export interface Report {
  profileId: string;
  domain: RuleDomain;
  issues: Issue[];
  blocks: number;
  warnings: number;
  /** Nothing blocks. */
  ready: boolean;
}

/** A report from issues, sorted by time (whole-project issues first). */
export function makeReport(profileId: string, domain: RuleDomain, issues: Issue[]): Report {
  const sorted = [...issues].sort((a, b) => (a.startMs ?? -1) - (b.startMs ?? -1));
  const blocks = sorted.filter((i) => i.severity === "block").length;
  return { profileId, domain, issues: sorted, blocks, warnings: sorted.length - blocks, ready: blocks === 0 };
}

/** Several reports as one (e.g. a project's AD and its captions before delivery). */
export function mergeReports(profileId: string, domain: RuleDomain, reports: Report[]): Report {
  return makeReport(profileId, domain, reports.flatMap((r) => r.issues));
}
