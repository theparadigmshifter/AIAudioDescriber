/**
 * The AI spending guard (H1 step 5). Every paid AI call goes through here:
 *  - before the call: refuse if today's spending is already at a limit;
 *  - after the call: write a row to the ledger (ai_usage), so the owner can
 *    see who spent what, on which project, with which model.
 * Limits are in US dollars per UTC day and can be changed without a code
 * change (environment variables below). The owner is held only to the
 * app-wide limit; testers also to their own and their project's.
 *
 * Nothing here changes what a model wrote: the guard only counts.
 */
import { withLock } from "./jobs";
import type { IStorage } from "../storage";
import type { AiUsage, InsertAiUsage } from "@shared/schema";
import { estimateCostUsd, estimateTranscriptionUsd } from "../config/ai-models";
import { getDescriber, type Describer, type DescribeRequest, type DescribeResult } from "./describers";

function dollars(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v >= 0 ? v : fallback;
}

/** Daily limits, in dollars. Read on each check so a restart isn't needed in tests. */
export function aiLimits() {
  return {
    perTester: dollars("AI_DAILY_LIMIT_USD_PER_TESTER", 2),
    perProject: dollars("AI_DAILY_LIMIT_USD_PER_PROJECT", 3),
    total: dollars("AI_DAILY_LIMIT_USD_TOTAL", 25),
  };
}

/** Most description slots one "draft" request may ask for (the editor sends one at a time). */
export const MAX_DRAFT_BATCH = 50;

export type AiKind = "draft" | "shorten" | "transcribe" | "review";

export interface AiContext {
  storage: IStorage;
  userId: number | null;
  /** The owner is held only to the app-wide limit. */
  owner: boolean;
  fileId: number | null;
  kind: AiKind;
}

/** Refused because a daily limit is reached. Routes answer 429 with this message. */
export class AiLimitError extends Error {
  status = 429;
}

/** Start of today, UTC. */
export function startOfDay(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

const usd = (rows: AiUsage[]) => rows.reduce((sum, r) => sum + (r.costMicroUsd ?? 0), 0) / 1_000_000;

/** Throws AiLimitError if today's spending already reached a limit that applies. */
export async function checkAiAllowance(ctx: AiContext, now = new Date()): Promise<void> {
  const limits = aiLimits();
  const today = await ctx.storage.listAiUsageSince(startOfDay(now));
  if (usd(today) >= limits.total) {
    throw new AiLimitError("The app has reached today's AI spending limit. AI features are paused until tomorrow (UTC); you can keep writing by hand.");
  }
  if (ctx.owner) return;
  if (ctx.userId !== null && usd(today.filter((r) => r.userId === ctx.userId)) >= limits.perTester) {
    throw new AiLimitError("You've reached today's AI limit. AI features come back tomorrow (UTC); you can keep writing by hand.");
  }
  if (ctx.fileId !== null && usd(today.filter((r) => r.fileId === ctx.fileId)) >= limits.perProject) {
    throw new AiLimitError("This project has reached today's AI limit. AI features come back tomorrow (UTC); you can keep writing by hand.");
  }
}

function microUsd(cost: number | null): number | null {
  return cost === null ? null : Math.round(cost * 1_000_000);
}

/** Writes one ledger row. A failure to write is logged, never shown to the person (the AI work is already done). */
export async function recordAiUsage(ctx: AiContext, row: Omit<InsertAiUsage, "userId" | "fileId" | "kind">): Promise<void> {
  try {
    await ctx.storage.recordAiUsage({ ...row, userId: ctx.userId, fileId: ctx.fileId, kind: ctx.kind });
  } catch (e) {
    console.error("[ai-usage] could not record:", e instanceof Error ? e.message : e);
  }
}

/** A describer that checks the limits before each call and records each call after. */
export function guardDescriber(ctx: AiContext, base?: Describer): Describer {
  return {
    async describe(req: DescribeRequest): Promise<DescribeResult> {
      await checkAiAllowance(ctx);
      const result = await (base ?? getDescriber()).describe(req);
      await recordAiUsage(ctx, {
        provider: result.provider,
        model: result.model,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        audioMs: null,
        costMicroUsd: microUsd(estimateCostUsd(result.model, result.inputTokens, result.outputTokens)),
      });
      return result;
    },
  };
}

/** Records a finished transcription. */
export async function recordTranscription(ctx: AiContext, engine: string, audioMs: number | null): Promise<void> {
  await recordAiUsage(ctx, {
    provider: engine === "whisper-1" ? "openai" : "aws",
    model: engine,
    inputTokens: 0,
    outputTokens: 0,
    audioMs,
    costMicroUsd: audioMs === null ? null : microUsd(estimateTranscriptionUsd(engine, audioMs)),
  });
}

/** Refused because the same AI job is already running. Routes answer 409. */
export class AiBusyError extends Error {
  status = 409;
}

/**
 * Runs `fn` unless a job with the same key is already running (a double
 * click, two tabs, or another server copy during a release): then throws
 * AiBusyError, so one line is never paid for twice at once. The lock lives
 * in storage (the database in production) and frees itself after 10 minutes.
 */
export async function onceAtATime<T>(storage: IStorage, key: string, message: string, fn: () => Promise<T>): Promise<T> {
  return withLock(storage, `ai:${key}`, () => new AiBusyError(message), fn);
}

/** Today's and the last 30 days' spending, for the owner. */
export async function usageSummary(storage: IStorage, now = new Date()) {
  const since = new Date(startOfDay(now).getTime() - 29 * 86_400_000);
  const rows = await storage.listAiUsageSince(since);
  const today = rows.filter((r) => r.createdAt >= startOfDay(now));
  const group = (list: AiUsage[], key: (r: AiUsage) => string | number | null) => {
    const out = new Map<string, { calls: number; usd: number; unpriced: number }>();
    for (const r of list) {
      const k = String(key(r) ?? "none");
      const g = out.get(k) ?? { calls: 0, usd: 0, unpriced: 0 };
      g.calls++;
      if (r.costMicroUsd === null) g.unpriced++;
      else g.usd += r.costMicroUsd / 1_000_000;
      out.set(k, g);
    }
    return Object.fromEntries(out);
  };
  return {
    limits: aiLimits(),
    today: { usd: usd(today), calls: today.length, byUser: group(today, (r) => r.userId), byProject: group(today, (r) => r.fileId) },
    last30Days: { usd: usd(rows), calls: rows.length, byKind: group(rows, (r) => r.kind), byModel: group(rows, (r) => r.model), byUser: group(rows, (r) => r.userId) },
    recent: rows.slice(-50).reverse(),
  };
}
