/**
 * The work each kind of background job does. Registered on the job runner at startup.
 */
import type { IStorage } from "../storage";
import { splitDialogue, StemError } from "./dialogue-stem";
import { buildMoments } from "./moments";
import { getOrCreateScript } from "./script-store";
import { AiLimitError, guardDescriber } from "./ai-guard";
import { draftEmptySlots, type DraftDeps } from "./gap-describer";
import type { Describer } from "./describers";
import { voiceTakes } from "./take-audio";
import { buildAdTrack, StoppedError, TrackError } from "./vo-lines";
import { buildDescribedAudio } from "./described-audio";
import { buildPublishPack } from "./publish-pack";
import { JobError, type JobHandler, type JobRunner } from "./jobs";
import { runTranscription } from "../routes/library";
import { transcribeMedia } from "./transcription";
import type { AiReviewResult, AutoResult } from "@shared/jobs";
import { needsAiReview, reviewLine, type ReviewDeps } from "./ai-review";
import { estimateCostUsd } from "../config/ai-models";
import { isAutoDraftable } from "@shared/timing";

/** What Draft all reports when it ends (also when stopped part way). */
export interface DraftAllResult {
  drafted: number;
  total: number;
  failed: Array<{ segmentId: number; error: string }>;
  overLength: Array<{ segmentId: number; overBy: number }>;
  estimatedCostUsd: number | null;
  /** Set when a spending limit stopped it. */
  limit?: string;
}

export function transcribeHandler(transcribe = transcribeMedia): JobHandler {
  return {
    timeoutMs: 50 * 60_000,
    maxAttempts: 2,
    async run({ job, storage, beforePaidStep }) {
      await beforePaidStep();
      await runTranscription(storage, job.fileId, transcribe);
      const file = await storage.getFile(job.fileId);
      if (file?.status === "failed") {
        throw new JobError(String((file.metadata as { transcribeError?: unknown } | null)?.transcribeError ?? "Transcription failed."));
      }
      return { lines: Array.isArray(file?.transcript) ? file!.transcript.length : 0 };
    },
    // The Library shows the project's status: never leave it on "Transcribing".
    async onGiveUp(job, storage, reason) {
      const file = await storage.getFile(job.fileId);
      if (!file || file.status !== "transcribing") return;
      const metadata = (file.metadata && typeof file.metadata === "object" ? file.metadata : {}) as Record<string, unknown>;
      await storage.updateFile(job.fileId, { status: "failed", processingProgress: 0, metadata: { ...metadata, transcribeError: reason } });
    },
  };
}

/**
 * Drafts every empty description slot, one at a time, so it shows progress
 * and can be stopped between lines. Slots that have text are never touched,
 * so running it again (after a restart) only drafts what is still empty.
 */
export function draftAllHandler(base?: Describer, deps: Omit<DraftDeps, "describer"> = {}): JobHandler {
  return {
    timeoutMs: 60 * 60_000,
    maxAttempts: 3,
    async run({ job, storage, progress, shouldStop, beforePaidStep }) {
      const wanted = (job.input as { segmentIds?: number[] } | null)?.segmentIds;
      const rows = await getOrCreateScript(job.fileId);
      if (rows === null) throw new JobError("File not found");
      const todo = rows.filter((r) => (wanted ? r.type === "ad" && !r.description.trim() && wanted.includes(r.id) : isAutoDraftable(r))).map((r) => r.id);
      const describer = guardDescriber({ storage, userId: job.userId, owner: job.byOwner, fileId: job.fileId, kind: "draft" }, base);
      const out: DraftAllResult = { drafted: 0, total: todo.length, failed: [], overLength: [], estimatedCostUsd: 0 };
      await progress(0, todo.length);
      for (let i = 0; i < todo.length; i++) {
        if (shouldStop()) break;
        await beforePaidStep();
        try {
          const r = await draftEmptySlots(job.fileId, { ...deps, describer }, [todo[i]]);
          out.drafted += r.drafted;
          out.failed.push(...r.failed);
          out.overLength.push(...r.overLength);
          out.estimatedCostUsd = out.estimatedCostUsd === null || r.estimatedCostUsd === null ? null : out.estimatedCostUsd + r.estimatedCostUsd;
        } catch (e) {
          if (e instanceof AiLimitError) { out.limit = e.message; break; }
          throw e; // e.g. the cast is no longer approved: the whole job stops, with the reason
        }
        await progress(i + 1, todo.length, out.failed.length === 0);
      }
      return out;
    },
  };
}

export function adTrackHandler(): JobHandler {
  return {
    timeoutMs: 20 * 60_000,
    maxAttempts: 2,
    async run({ job, progress, shouldStop }) {
      try {
        return await buildAdTrack(job.fileId, job.userId, { onLine: progress, shouldStop });
      } catch (e) {
        if (e instanceof StoppedError) return null;
        if (e instanceof TrackError) throw new JobError(e.message);
        throw e;
      }
    },
  };
}

/** Cuts and sound hits in the film, for timing descriptions to the action (free, ffmpeg only). */
export function momentsHandler(): JobHandler {
  return {
    timeoutMs: 40 * 60_000,
    maxAttempts: 1,
    async run({ job }) {
      const m = await buildMoments(job.fileId);
      if (!m) throw new JobError("The video is no longer stored");
      return { cuts: m.cutsMs.length, hits: m.hitsMs.length };
    },
  };
}

/** Described audio for YouTube: the programme with the descriptions mixed in. */
export function adMixHandler(): JobHandler {
  return {
    timeoutMs: 40 * 60_000,
    maxAttempts: 2,
    async run({ job, progress, shouldStop }) {
      try {
        return await buildDescribedAudio(job.fileId, job.userId, { onLine: progress, shouldStop });
      } catch (e) {
        if (e instanceof StoppedError) return null;
        if (e instanceof TrackError) throw new JobError(e.message);
        throw e;
      }
    },
  };
}

/** Publish pack: the film with AD (MP4) and the podcast audio movie (MP3 with chapters). */
export function publishPackHandler(): JobHandler {
  return {
    timeoutMs: 60 * 60_000,
    maxAttempts: 2,
    async run({ job, progress, shouldStop }) {
      try {
        return await buildPublishPack(job.fileId, job.userId, (job.input ?? {}) as object, { onLine: progress, shouldStop });
      } catch (e) {
        if (e instanceof StoppedError) return null;
        if (e instanceof TrackError) throw new JobError(e.message);
        throw e;
      }
    },
  };
}

/**
 * Auto: draft every empty gap, then voice every line and build the AD track,
 * so the person can watch an AD version. Rules (roadmap, owner's idea, Dec 6):
 * nothing is approved (drafts land as drafts for review); lines with words,
 * and locked lines, are never touched; Stop keeps what was done; a draft too
 * long for its gap is flagged, never rewritten (CLAUDE.md), and its voice is
 * sped up a little to fit, as for any line.
 * Progress counts the gaps drafted, then the lines voiced.
 */
export function autoHandler(base?: Describer, deps: Omit<DraftDeps, "describer"> = {}): JobHandler {
  return {
    timeoutMs: 60 * 60_000,
    maxAttempts: 2,
    async run({ job, storage, progress, shouldStop, beforePaidStep }) {
      const rows = await getOrCreateScript(job.fileId);
      if (rows === null) throw new JobError("File not found");
      const todo = rows.filter(isAutoDraftable).map((r) => r.id);
      const startedWith = rows.filter((r) => r.type === "ad" && r.description.trim()).length;
      const out: AutoResult = { drafted: 0, toDraft: todo.length, failed: [], overLength: [], estimatedCostUsd: 0, voiced: 0, trackBuilt: false };
      // A first guess at the total (each gap may become a line); corrected when voicing starts.
      let total = todo.length + startedWith + todo.length;
      await progress(0, total);
      const describer = guardDescriber({ storage, userId: job.userId, owner: job.byOwner, fileId: job.fileId, kind: "draft" }, base);
      for (let i = 0; i < todo.length; i++) {
        if (shouldStop()) { out.stopped = true; return out; }
        await beforePaidStep();
        try {
          const r = await draftEmptySlots(job.fileId, { ...deps, describer }, [todo[i]]);
          out.drafted += r.drafted;
          out.failed.push(...r.failed);
          out.overLength.push(...r.overLength);
          out.estimatedCostUsd = out.estimatedCostUsd === null || r.estimatedCostUsd === null ? null : out.estimatedCostUsd + r.estimatedCostUsd;
        } catch (e) {
          if (e instanceof AiLimitError) { out.limit = e.message; break; }
          throw e; // e.g. the cast is no longer approved
        }
        await progress(i + 1, total, out.failed.length === 0);
      }
      if (shouldStop()) { out.stopped = true; return out; }
      // Take 1 of every line, kept, so Play in the editor is instant (owner, Dec 6, 2026).
      const drafted = await getOrCreateScript(job.fileId);
      await voiceTakes(job.fileId, job.userId, drafted ?? [], {
        shouldStop,
        onLine: (done, lines) => { total = todo.length + lines; out.voiced = done; return progress(todo.length + done, total); },
      });
      if (shouldStop()) { out.stopped = true; return out; }
      try {
        // Every line now has a kept take, so the track is quick to put together.
        const info = await buildAdTrack(job.fileId, job.userId, { shouldStop });
        out.trackBuilt = !!info;
      } catch (e) {
        if (e instanceof StoppedError) { out.stopped = true; return out; }
        if (!(e instanceof TrackError)) throw e;
        // Nothing has words (every draft failed): report, don't fail the whole run.
      }
      return out;
    },
  };
}

/**
 * The optional, paid AI review: scores each description line whose current
 * words have no score yet. Stop keeps the scores done so far; running it
 * again only reviews what is left. It never changes a line's words.
 */
export function aiReviewHandler(base?: Describer, deps: ReviewDeps = {}): JobHandler {
  return {
    timeoutMs: 60 * 60_000,
    maxAttempts: 2,
    async run({ job, storage, progress, shouldStop, beforePaidStep }) {
      const rows = await getOrCreateScript(job.fileId);
      if (rows === null) throw new JobError("File not found");
      const todo = rows.filter(needsAiReview);
      const out: AiReviewResult = { reviewed: 0, total: todo.length, failed: [], estimatedCostUsd: 0 };
      await progress(0, todo.length);
      let spent = 0;
      let priced = true;
      const describer = guardDescriber({ storage, userId: job.userId, owner: job.byOwner, fileId: job.fileId, kind: "review" }, base);
      const counting: Describer = {
        async describe(req) {
          const r = await describer.describe(req);
          const c = estimateCostUsd(r.model, r.inputTokens, r.outputTokens);
          if (c === null) priced = false; else spent += c;
          return r;
        },
      };
      for (let i = 0; i < todo.length; i++) {
        if (shouldStop()) { out.stopped = true; break; }
        await beforePaidStep();
        try {
          if (await reviewLine(job.fileId, rows, todo[i], counting, deps)) out.reviewed++;
          else out.failed.push(todo[i].id);
        } catch (e) {
          if (e instanceof AiLimitError) { out.limit = e.message; break; }
          out.failed.push(todo[i].id);
        }
        await progress(i + 1, todo.length, out.failed.length === 0);
      }
      out.estimatedCostUsd = priced ? spent : null;
      return out;
    },
  };
}

/**
 * Dialogue split (owner's choice: in the background on the current server,
 * at low priority). About twice the film's length; a release restarts it.
 */
export function dialogueStemHandler(split = splitDialogue): JobHandler {
  return {
    timeoutMs: 8 * 60 * 60_000,
    maxAttempts: 3,
    background: true,
    async run({ job, progress, shouldStop }) {
      try {
        const info = await split(job.fileId, { onProgress: progress, shouldStop });
        return info ? { durationMs: info.durationMs, tookMs: info.tookMs } : null;
      } catch (e) {
        if (e instanceof StemError) throw new JobError(e.message);
        throw e;
      }
    },
  };
}

export function registerJobHandlers(runner: JobRunner, _storage?: IStorage): void {
  runner.register("auto", autoHandler());
  runner.register("transcribe", transcribeHandler());
  runner.register("draft_all", draftAllHandler());
  runner.register("ad_track", adTrackHandler());
  runner.register("ad_mix", adMixHandler());
  runner.register("moments", momentsHandler());
  runner.register("ai_review", aiReviewHandler());
  runner.register("publish_pack", publishPackHandler());
  runner.register("dialogue_stem", dialogueStemHandler());
}
