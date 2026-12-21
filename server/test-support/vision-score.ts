import { z } from "zod";
import { visualHint } from "@shared/visual-review";

const { kind, region } = visualHint.shape;
const ms = z.number().int().nonnegative().safe();
export const modes = ["adaptive", "4fps", "burst", "cuts", "2fps"] as const;
const specimen = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/), file: z.string().optional(), anchorMs: ms.min(2000),
  events: z.array(z.tuple([kind, region, ms])),
}).strict().refine(({ events, anchorMs }) =>
  new Set(events.map(([k, r]) => k + ":" + r)).size === events.length &&
  events.every(([, , t]) => t >= anchorMs - 2000 && t < anchorMs + 2000),
"Each 4 s case needs one time per action and region, inside the clip");
const row = z.object({
  id: z.string(), mode: z.enum(modes), samples: ms.positive().max(48),
  refinedFrames: ms.max(48).optional(), elapsedMs: ms, peakKiB: ms.positive().optional(), rgbBytes: ms.positive(),
  hints: z.array(z.object({ kind, region, beforeMs: ms, afterMs: ms, score: z.number().int().min(1).max(3).optional(),
    duringSpeech: z.boolean().optional(), startMs: ms.optional(), speechEndMs: ms.optional(),
  }).strict()).max(8),
}).strict();
type Case = z.infer<typeof specimen>;
type Row = z.infer<typeof row>;
const toleranceMs = 500;

export function scoreCase(input: unknown, result: unknown) {
  const c = specimen.parse(input);
  const run = row.parse(result);
  if (c.id !== run.id || run.hints.some(h => h.beforeMs < c.anchorMs - 2000 ||
    h.afterMs >= c.anchorMs + 2000 || h.afterMs <= h.beforeMs)) throw new Error("Wrong case or window");
  const extra = [...run.hints];
  const missed: Case["events"] = [];
  const matched: { kind: string; region: string; errorMs: number }[] = [];
  for (const [kind, region, t] of c.events) {
    // One reference per (kind, region) here. Only the closest prediction earns credit.
    const delta = (h: Row["hints"][number]) => Math.abs(h.afterMs - t);
    const best = extra.filter(h => h.kind === kind && h.region === region && delta(h) <= toleranceMs)
      .sort((a, b) => delta(a) - delta(b))[0];
    if (!best) missed.push([kind, region, t]);
    else {
      matched.push({ kind, region, errorMs: best.afterMs - t });
      extra.splice(extra.indexOf(best), 1);
    }
  }
  return { id: c.id, matched, missed, extra };
}

function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((values.length - 1) / 2)] + sorted[Math.floor(values.length / 2)]) / 2;
}

export function scoreRuns(inputs: unknown, results: unknown) {
  const cases = z.array(specimen).nonempty().parse(inputs);
  const rows = z.array(row).parse(results);
  const index = new Map(rows.map(r => [r.id + "/" + r.mode, r]));
  if (new Set(cases.map(c => c.id)).size !== cases.length ||
      rows.length !== cases.length * modes.length || index.size !== rows.length) {
    throw new Error("Missing or duplicate case or run");
  }
  return modes.map(mode => {
    const runs = cases.map(c => {
      const run = index.get(c.id + "/" + mode);
      if (!run) throw new Error("Incomplete sampling comparison");
      return run;
    });
    const details = cases.map((c, i) => scoreCase(c, runs[i]));
    const matches = details.flatMap(d => d.matched);
    const missed = details.flatMap(d => d.missed);
    const extras = details.flatMap(d => d.extra);
    const byAction = Array.from(new Set([...cases.flatMap(c => c.events.map(e => e[0])), ...extras.map(h => h.kind)]))
      .sort().map(kind => ({ kind, matched: matches.filter(m => m.kind === kind).length,
        missed: missed.filter(m => m[0] === kind).length, extra: extras.filter(h => h.kind === kind).length }));
    const expected = matches.length + missed.length;
    return {
      mode, matched: matches.length, expected, missed: missed.length, extra: extras.length,
      recall: expected ? matches.length / expected : null,
      extraPerMin: extras.length * 60000 / (cases.length * 4000),
      medianAbsoluteErrorMs: median(matches.map(m => Math.abs(m.errorMs))),
      medianElapsedMs: median(runs.map(r => r.elapsedMs)),
      peakWorkerKiB: runs.every(r => r.peakKiB) ? Math.max(...runs.map(r => r.peakKiB!)) : null,
      samples: runs.reduce((sum, r) => sum + r.samples + (r.refinedFrames ?? 0), 0),
      refinements: runs.filter(r => r.refinedFrames).length,
      byAction, details,
    };
  });
}
