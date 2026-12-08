/**
 * The rule profiles we have today, in the shared shape (rules engine S1).
 * The numbers still live where each check reads them; this file names them
 * once so reports, settings and later checks can list and compare profiles.
 * Netflix is the default reference (CLAUDE.md); other profiles apply only
 * when chosen for a project.
 */
import { SUBTITLE_PROFILES, type SubtitleProfile } from "../subtitle-spec";
import { LEAD_IN_MS } from "../constants";
import type { RuleProfile } from "./core";

export function subtitleRuleProfile(p: SubtitleProfile): RuleProfile {
  return {
    id: p.id,
    name: p.name,
    domain: "subtitles",
    source: p.source ?? "Netflix English (USA) Timed Text Style Guide (checked Dec 6, 2026, research 027)",
    limits: {
      maxCharsPerLine: p.maxCharsPerLine,
      maxLines: p.maxLines,
      cpsAdult: p.cps.adult,
      cpsChildren: p.cps.children,
      minDurationMs: p.minDurationMs,
      maxDurationMs: p.maxDurationMs,
      minGapFrames: p.minGapFrames,
      closeGapsUnderMs: p.closeGapsUnderMs,
    },
  };
}

/** The Final export check for audio description (shared/final-check.ts). */
export const NETFLIX_AD_FINAL: RuleProfile = {
  id: "netflix-ad-final",
  name: "Netflix audio description: final export",
  domain: "audio-description",
  source: "Netflix Audio Description Style Guide v2.5, plus the owner's Final export rules (Dec 6, 2026)",
  limits: { leadInMs: LEAD_IN_MS },
};

export const RULE_PROFILES: RuleProfile[] = [NETFLIX_AD_FINAL, ...SUBTITLE_PROFILES.map(subtitleRuleProfile)];

export const ruleProfile = (id: string): RuleProfile | undefined => RULE_PROFILES.find((p) => p.id === id);
