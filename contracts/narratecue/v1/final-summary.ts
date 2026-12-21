// Portable consumer contract. No server imports, transport, credentials or storage.
import { z } from "zod/v4";
import { supportsFinalSummary } from "./checks";

export const summaryPaths = {
  health: "/tools/health",
  capabilities: "/tools/v1/capabilities",
  reference: "/files/:fileId/zol10/v1/reference",
  summary: "/tools/v1/final-summary",
} as const;

const token = z.string().regex(/^[0-9a-f]{32}$/);
export const summaryReference = z.strictObject({ projectRef: token, revision: token });
export type SummaryReference = z.infer<typeof summaryReference>;
const finding = z.strictObject({
  code: z.enum(["no_lines", "not_approved", "not_locked", "take_missing", "too_long",
    "open_comments", "runs_into_dialogue", "starts_too_early", "title_not_read",
    "audio_dropout", "audio_click", "audio_clipping", "audio_quiet", "qc_pending"]),
  severity: z.enum(["block", "warn"]), audioOnly: z.boolean(),
  segmentId: z.int().positive().nullable(), startMs: z.int().nonnegative().nullable(),
});
export type Finding = z.infer<typeof finding>;
export const summaryShape = summaryReference.extend({
  schemaVersion: z.literal("1.0"), source: z.literal("local_narratecue"),
  deliveryAuthorized: z.literal(false), timeBasis: z.literal("source-ms"),
  lines: z.int().nonnegative(), readyText: z.boolean(), readyAudio: z.boolean(),
  items: z.array(finding),
});
export function readiness(items: Finding[]) {
  const blocks = items.filter(i => i.severity === "block");
  return { readyText: !blocks.some(i => !i.audioOnly), readyAudio: blocks.length === 0 };
}
export const finalSummary = summaryShape.refine(s => {
  const ready = readiness(s.items);
  return ready.readyText === s.readyText && ready.readyAudio === s.readyAudio &&
    (s.lines === 0 ? s.items.length === 1 && s.items[0].code === "no_lines" : !s.items.some(i => i.code === "no_lines")) &&
    new Set(s.items.flatMap(i => i.segmentId === null ? [] : [i.segmentId])).size <= s.lines &&
    s.items.every(i => {
      const global = i.code === "no_lines" || i.code === "title_not_read";
      const warning = i.code.startsWith("audio_") || i.code === "title_not_read" || i.code === "runs_into_dialogue";
      const audio = i.code.startsWith("audio_") || ["not_locked", "take_missing", "starts_too_early", "qc_pending"].includes(i.code);
      return (i.segmentId === null) === global && (i.startMs === null) === global &&
        (i.severity === "warn") === warning && i.audioOnly === audio;
    });
}, "Inconsistent Final summary");
export type FinalSummary = z.infer<typeof finalSummary>;

type Reply = { status: number; body: unknown };
type Read = (path: string, body?: SummaryReference) => Promise<Reply>;

/** Only the caller supplies a transport. No job submission, fallback provider or retry. */
export async function readFinalSummary(read: Read, expected: SummaryReference) {
  const fallback = (reason: "unsupported" | "denied" | "stale" | "invalid" | "offline") =>
    ({ mode: "plan-only" as const, reason, deliveryAuthorized: false as const });
  const ref = summaryReference.safeParse(expected);
  if (!ref.success) return fallback("invalid");
  const denied = (r: Reply) => [401, 403, 404].includes(r.status);
  try {
    const caps = await read(summaryPaths.capabilities);
    if (denied(caps)) return fallback("denied");
    if (!supportsFinalSummary(caps.status, caps.body)) return fallback("unsupported");
    const reply = await read(summaryPaths.summary, ref.data);
    if (denied(reply)) return fallback("denied");
    if (reply.status === 409) return fallback("stale");
    if (reply.status !== 200) return fallback("offline");
    const parsed = finalSummary.safeParse(reply.body);
    if (!parsed.success || parsed.data.projectRef !== expected.projectRef) return fallback("invalid");
    if (parsed.data.revision !== expected.revision) return fallback("stale");
    const summary = parsed.data;
    const blocks = summary.items.filter(i => i.severity === "block").length;
    return { mode: "review" as const, summary, blocks, warnings: summary.items.length - blocks, deliveryAuthorized: false as const };
  } catch {
    return fallback("offline");
  }
}
