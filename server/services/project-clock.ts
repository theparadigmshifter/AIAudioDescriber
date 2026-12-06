/**
 * A project's clock (start timecode and frame rate), read from the video
 * or typed by a person. See shared/timecode.ts.
 */
import { frameRateInfo, parseTimecodeEntry, snapFrameRate } from "@shared/timecode";
import type { File } from "@shared/schema";
import type { MediaClock } from "./script-import";

export type ClockFields = Pick<File, "startTimecode" | "frameRate" | "timecodeSource">;

/**
 * What the video file says, as project fields. The rate is snapped to a
 * standard one; drop-frame comes from a ";" in the file's timecode. A file
 * that was read but has no video rate (e.g. audio only) is marked "none" so
 * it isn't measured again. Null when the file couldn't be read at all.
 */
export function clockFromMedia(clock: MediaClock): ClockFields | null {
  const tc = clock.startTimecode?.trim() || null;
  const frameRate = snapFrameRate(clock.fps, !!tc && tc.includes(";"));
  if (!frameRate) {
    return clock.durationMs === null ? null : { startTimecode: null, frameRate: null, timecodeSource: "none" };
  }
  const entry = tc ? parseTimecodeEntry(tc, frameRate) : null;
  return { startTimecode: entry?.ok ? entry.text : null, frameRate, timecodeSource: "file" };
}

export type TypedClock = { ok: true; fields: ClockFields } | { ok: false; error: string };

/**
 * A start timecode and frame rate a person typed. The rate is required with
 * a timecode (a timecode means nothing without one); an empty timecode means
 * the video starts at 00:00:00:00.
 */
export function clockFromTyped(input: { startTimecode?: unknown; frameRate?: unknown }, current?: Partial<ClockFields>): TypedClock {
  const rateId = typeof input.frameRate === "string" && input.frameRate ? input.frameRate : current?.frameRate ?? null;
  const rate = frameRateInfo(rateId);
  if (!rate) return { ok: false, error: "Choose the video's frame rate." };
  const text = typeof input.startTimecode === "string" ? input.startTimecode.trim() : "";
  if (!text) return { ok: true, fields: { startTimecode: null, frameRate: rate.id, timecodeSource: "set" } };
  const entry = parseTimecodeEntry(text, rate.id);
  if (!entry.ok) return { ok: false, error: entry.error };
  return { ok: true, fields: { startTimecode: entry.text, frameRate: rate.id, timecodeSource: "set" } };
}
