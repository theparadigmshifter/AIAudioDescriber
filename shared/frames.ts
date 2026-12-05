/**
 * Which moments of the video the AI looks at for one description gap.
 * Pure arithmetic, all in whole milliseconds.
 *
 * - About one frame per second inside the gap, at least 3, at most 8.
 * - A frame at every camera cut inside the gap (the shot is the unit of
 *   edited film), replacing the nearest evenly spaced frame so the total
 *   stays within the cap.
 * - One frame just before and one just after the gap, for context.
 */
export const FRAME_SAMPLING = {
  MIN_INSIDE: 3,
  MAX_INSIDE: 8,
  CONTEXT_OFFSET_MS: 500,
  /** Two frames closer than this are treated as the same moment. */
  MIN_SPACING_MS: 250,
} as const;

export interface PlannedFrame {
  ms: number;
  role: "before" | "inside" | "cut" | "after";
}

export function planFrames(
  gapStartMs: number,
  gapEndMs: number,
  opts: { videoEndMs?: number; cutsMs?: number[] } = {},
): PlannedFrame[] {
  const start = Math.round(gapStartMs);
  const end = Math.round(gapEndMs);
  const length = end - start;
  if (length <= 0) return [];

  const count = Math.min(
    FRAME_SAMPLING.MAX_INSIDE,
    Math.max(FRAME_SAMPLING.MIN_INSIDE, Math.round(length / 1000)),
  );
  // Evenly spaced, centred in equal slices so no frame sits on the gap edge.
  let inside: PlannedFrame[] = Array.from({ length: count }, (_, i) => ({
    ms: start + Math.round(((i + 0.5) * length) / count),
    role: "inside" as const,
  }));

  // Cuts replace the nearest evenly spaced frame (a few ms after the cut, so
  // the frame shows the new shot, not the last frame of the old one).
  const cuts = (opts.cutsMs ?? [])
    .map((c) => Math.round(c) + 40)
    .filter((c) => c > start && c < end)
    .sort((a, b) => a - b);
  for (const cut of cuts) {
    if (inside.some((f) => f.role === "cut" && Math.abs(f.ms - cut) < FRAME_SAMPLING.MIN_SPACING_MS)) continue;
    let best = -1;
    for (let i = 0; i < inside.length; i++) {
      if (inside[i].role !== "inside") continue;
      if (best < 0 || Math.abs(inside[i].ms - cut) < Math.abs(inside[best].ms - cut)) best = i;
    }
    if (best < 0) break; // every slot already holds a cut
    inside[best] = { ms: cut, role: "cut" };
  }
  inside = inside.sort((a, b) => a.ms - b.ms);

  const frames: PlannedFrame[] = [];
  const before = start - FRAME_SAMPLING.CONTEXT_OFFSET_MS;
  if (before >= 0) frames.push({ ms: before, role: "before" });
  frames.push(...inside);
  const after = end + FRAME_SAMPLING.CONTEXT_OFFSET_MS;
  if (opts.videoEndMs === undefined || after <= opts.videoEndMs) frames.push({ ms: after, role: "after" });
  return frames;
}
