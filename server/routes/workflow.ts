import { speakerFrames } from '../services/speaker-frames';
import { asTimeBasis, exportClock } from "@shared/timecode";
import { Router } from "express";
import { IStorage } from "../storage";
import { buildSrt, buildWebVttDescriptions, toEditorSegment } from "@shared/script";
import { buildProjectZip, buildScriptJson } from "../services/project-package";
import { suggestShorter } from "../services/shorten";
import { getCharacters, saveCharacters, lineCounts, descriptionsBeforeCast, keepDescription } from "../services/character-store";
import { approve, getReadiness } from "../services/readiness";
import { AI_MODELS } from "../config/ai-models";
import { getOrCreateScript, insertLine, saveSegmentEdit, saveSegmentTiming, LockedLineError, RetimeError } from "../services/script-store";
import { DraftError, DraftStageError, draftEmptySlots, draftForSlot } from "../services/gap-describer";
import { AiBusyError, AiLimitError, MAX_DRAFT_BATCH, checkAiAllowance, guardDescriber, onceAtATime, type AiKind } from "../services/ai-guard";
import { viewerOf } from "../auth/project-access";
import type { Request, Response } from "express";
import { checkFacts, fixLeadIn, gateFailure, getFinalCheck, wantsFinal } from "../services/final-check";
import { draftName, finalCheck } from "@shared/final-check";

export function createWorkflowRoutes(storage: IStorage) {
  const router = Router();

  /** The AI describer for this request: checks the daily limits and records every call. */
  /** Checked up front too, so a refusal comes before any frames are cut. */
  const aiFor = async (req: Request, fileId: number, kind: AiKind) => {
    const viewer = viewerOf(req);
    const ctx = { storage, userId: viewer?.userId ?? null, owner: !!viewer?.owner, fileId, kind };
    await checkAiAllowance(ctx);
    return guardDescriber(ctx);
  };
  /** Answers a spending-limit (429) or already-running (409) refusal; false if the error is something else. */
  const answeredAiRefusal = (error: unknown, res: Response) => {
    if (error instanceof AiLimitError || error instanceof AiBusyError) {
      res.status(error.status).json({ error: error.message, limit: error instanceof AiLimitError });
      return true;
    }
    return false;
  };

  // Who the programme is for: "general" or "children" (per project).
  router.put('/files/:fileId/audience', async (req, res) => {
    const fileId = parseInt(req.params.fileId);
    const { audience } = req.body ?? {};
    if (audience !== 'general' && audience !== 'children') {
      return res.status(400).json({ error: 'audience must be "general" or "children"' });
    }
    if (!(await storage.getFile(fileId))) return res.status(404).json({ error: 'File not found' });
    const file = await storage.updateFile(fileId, { audience });
    res.json({ success: true, audience: file.audience });
  });

  // The character bank: names and one-line looks, used by every AI draft.
  router.get('/files/:fileId/characters', async (req, res) => {
    const fileId = parseInt(req.params.fileId);
    const characters = await getCharacters(fileId);
    if (characters === null) return res.status(404).json({ error: 'File not found' });
    res.json({ characters, lineCounts: await lineCounts(fileId) });
  });
  // A few pictures of each cast member, from moments they speak (made on first ask).
  router.get('/files/:fileId/speaker-frames', async (req, res) => {
    try {
      const frames = await speakerFrames(parseInt(req.params.fileId));
      if (frames === null) return res.status(404).json({ error: 'File not found' });
      res.json({ frames });
    } catch (error) {
      console.error('[speaker-frames]', error);
      res.status(500).json({ error: 'Could not make the speaker pictures' });
    }
  });
  // Replace the whole cast list. Renamed characters also relabel their dialogue lines.
  router.put('/files/:fileId/characters', async (req, res) => {
    const result = await saveCharacters(parseInt(req.params.fileId), req.body?.characters, req.body?.merges ?? []);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    res.json({ success: true, characters: result.characters, relabelledLines: result.relabelledLines, approvalWithdrawn: result.approvalWithdrawn, merged: result.merged });
  });

  // Descriptions written before the cast last changed (offered a fresh draft).
  router.get('/files/:fileId/descriptions-before-cast', async (req, res) => {
    const list = await descriptionsBeforeCast(parseInt(req.params.fileId));
    if (list === null) return res.status(404).json({ error: 'File not found' });
    res.json({ descriptions: list });
  });
  // Keep a description as it is under the new cast (no words change).
  router.post('/script/:fileId/segments/:segmentId/keep', async (req, res) => {
    const ok = await keepDescription(parseInt(req.params.fileId), parseInt(req.params.segmentId));
    if (!ok) return res.status(404).json({ error: 'Description not found in this script' });
    res.json({ success: true });
  });

  // Approvals before AI drafting: what's approved, and what still blocks drafting.
  router.get('/files/:fileId/readiness', async (req, res) => {
    const readiness = await getReadiness(parseInt(req.params.fileId));
    if (!readiness) return res.status(404).json({ error: 'File not found' });
    res.json(readiness);
  });
  router.post('/files/:fileId/approve/:what', async (req, res) => {
    const what = req.params.what;
    if (what !== 'cast' && what !== 'script') return res.status(400).json({ error: 'Approve "cast" or "script"' });
    const fileId = parseInt(req.params.fileId);
    if (!(await approve(fileId, what))) return res.status(404).json({ error: 'File not found' });
    res.json({ success: true, readiness: await getReadiness(fileId) });
  });

  // Which Claude model writes this project's drafts: "fast" (Haiku) or "best" (Opus).
  router.put('/files/:fileId/ai-tier', async (req, res) => {
    const fileId = parseInt(req.params.fileId);
    const { aiTier } = req.body ?? {};
    if (aiTier !== 'fast' && aiTier !== 'best') {
      return res.status(400).json({ error: 'aiTier must be "fast" or "best"' });
    }
    if (!(await storage.getFile(fileId))) return res.status(404).json({ error: 'File not found' });
    const file = await storage.updateFile(fileId, { aiTier });
    res.json({ success: true, aiTier: file.aiTier, model: AI_MODELS.claudeFor(file.aiTier) });
  });

  // Suggest a shorter version of a description line. Returns a suggestion
  // only; nothing is saved. Body: { text?, charsToCut? }.
  router.post('/script/:fileId/segments/:segmentId/shorten', async (req, res) => {
    try {
      const charsToCut = Number(req.body?.charsToCut);
      const fileId = parseInt(req.params.fileId), segmentId = parseInt(req.params.segmentId);
      const describer = await aiFor(req, fileId, 'shorten');
      const result = await onceAtATime(storage, `shorten:${fileId}:${segmentId}`, 'A shorter version of this line is already on its way.', () =>
        suggestShorter(fileId, segmentId, {
          text: typeof req.body?.text === 'string' ? req.body.text : undefined,
          charsToCut: Number.isFinite(charsToCut) && charsToCut > 0 ? charsToCut : undefined,
          describer,
        }));
      res.json({ success: true, ...result });
    } catch (error) {
      if (answeredAiRefusal(error, res)) return;
      const status = error instanceof DraftError ? error.status : 500;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not suggest a shorter version' });
    }
  });

  // Draft every EMPTY description slot from the video frames and save the
  // drafts. Slots that already have text are never touched.
  router.post('/script/:fileId/generate-ad', async (req, res) => {
    const fileId = parseInt(req.params.fileId);
    try {
      const ids = req.body?.segmentIds;
      if (ids !== undefined && (!Array.isArray(ids) || !ids.every((n: unknown) => Number.isInteger(n)))) {
        return res.status(400).json({ error: 'segmentIds must be a list of segment numbers' });
      }
      if (ids !== undefined && ids.length > MAX_DRAFT_BATCH) {
        return res.status(400).json({ error: `Send at most ${MAX_DRAFT_BATCH} segment numbers per request (segmentIds).` });
      }
      const describer = await aiFor(req, fileId, 'draft');
      const result = await onceAtATime(storage, `draft-batch:${fileId}`, 'Drafting is already running for this project.', () =>
        draftEmptySlots(fileId, { describer }, ids));
      res.json({
        success: true,
        message: `Drafted ${result.drafted} descriptions` +
          (result.skippedWithText ? `; left ${result.skippedWithText} with existing text untouched` : '') +
          (result.failed.length ? `; ${result.failed.length} failed` : ''),
        ...result,
      });
    } catch (error) {
      if (answeredAiRefusal(error, res)) return;
      if (error instanceof DraftError) return res.status(error.status).json({ error: error.message, blockers: error.blockers });
      console.error('[AD GENERATION] Error:', error);
      res.status(500).json({ error: 'Failed to generate descriptions' });
    }
  });

  // A draft for one description slot. Returned for the writer to accept; not saved.
  router.post('/script/:fileId/segments/:segmentId/draft', async (req, res) => {
    try {
      const fileId = parseInt(req.params.fileId), segmentId = parseInt(req.params.segmentId);
      const describer = await aiFor(req, fileId, 'draft');
      const draft = await onceAtATime(storage, `draft:${fileId}:${segmentId}`, 'A draft for this line is already on its way.', () =>
        draftForSlot(fileId, segmentId, { describer }));
      res.json({ success: true, draft });
    } catch (error) {
      if (answeredAiRefusal(error, res)) return;
      if (error instanceof DraftError) return res.status(error.status).json({ error: error.message, blockers: error.blockers });
      if (error instanceof DraftStageError) {
        // The real error goes to the log; the reply carries only the fixed reason (kept when errors are hidden).
        console.error(`[AD DRAFT] ${error.stage} step failed:`, error.cause);
        return res.status(502).json({ error: error.reason, reason: error.reason, stage: error.stage });
      }
      console.error('[AD DRAFT] Error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to draft description' });
    }
  });

  // Save an edit to one segment (v2 editor, including voice choice)
  router.put('/script/:fileId/segments/:segmentId', async (req, res) => {
    try {
      const fileId = parseInt(req.params.fileId);
      const segmentId = parseInt(req.params.segmentId);
      const { text, description, emotion, speaker, voice } = req.body;

      if ((await getOrCreateScript(fileId)) === null) {
        return res.status(404).json({ error: 'File not found' });
      }

      const updated = Number.isInteger(segmentId)
        ? await saveSegmentEdit(fileId, segmentId, { text, description, emotion, speaker, voice })
        : null;
      if (!updated) {
        return res.status(404).json({ error: 'Segment not found in this script' });
      }

      res.json({ success: true, message: 'Segment updated successfully', segment: toEditorSegment(updated) });
    } catch (error) {
      if (error instanceof LockedLineError) return res.status(409).json({ error: error.message, locked: true });
      console.error('[SEGMENT UPDATE] Error updating segment:', error);
      res.status(500).json({ error: 'Failed to update segment' });
    }
  });

  // "+" between lines (owner's go, Dec 8, 2026): { afterId: number | null, borrow?: "above" | "below" }.
  // 201 with the new line; 409 { noRoom, gapMs, borrow: [...] } when there's no time between the two lines.
  router.post('/script/:fileId/segments/insert', async (req, res) => {
    try {
      const fileId = parseInt(req.params.fileId);
      const rawAfter = req.body?.afterId;
      const afterId = rawAfter === null || rawAfter === undefined ? null : Number(rawAfter);
      if (afterId !== null && !Number.isInteger(afterId)) return res.status(400).json({ error: 'afterId must be a line id or null.' });
      const borrow = req.body?.borrow === 'above' || req.body?.borrow === 'below' ? req.body.borrow : undefined;
      const out = await insertLine(fileId, afterId, borrow);
      if (out.ok) return res.status(201).json({ success: true, segment: toEditorSegment(out.segment), lent: out.lent ? toEditorSegment(out.lent) : null });
      const plan = out.plan;
      if (plan.reason === 'error') return res.status(plan.status).json({ error: plan.error });
      res.status(409).json({ error: 'No room for a new line here.', noRoom: true, gapMs: plan.gapMs, borrow: plan.borrow });
    } catch (error) {
      console.error('[INSERT LINE] Error:', error);
      res.status(500).json({ error: 'Failed to add the line' });
    }
  });

  // Move a description line: { startMs?, endMs? } in ms from the first frame.
  // Snaps to frames when the rate is known; locked lines refuse; an approved
  // line that moves goes back to Needs review.
  router.patch('/script/:fileId/segments/:segmentId/timing', async (req, res) => {
    try {
      const fileId = parseInt(req.params.fileId);
      const segmentId = parseInt(req.params.segmentId);
      const { startMs, endMs } = req.body ?? {};
      if (startMs === undefined && endMs === undefined) return res.status(400).json({ error: 'Send startMs, endMs or both.' });
      const updated = await saveSegmentTiming(fileId, segmentId, { startMs, endMs });
      res.json({ success: true, segment: toEditorSegment(updated) });
    } catch (error) {
      if (error instanceof RetimeError) return res.status(error.status).json({ error: error.message, locked: error.status === 409 });
      console.error('[SEGMENT TIMING] Error:', error);
      res.status(500).json({ error: 'Failed to move the line' });
    }
  });

  // Final export "Fix" for a line inside the lead-in: moves its In to 0.5 s, keeps its status.
  router.post('/script/:fileId/segments/:segmentId/lead-in', async (req, res) => {
    try {
      const out = await fixLeadIn(parseInt(req.params.fileId), parseInt(req.params.segmentId));
      if (!out.ok) return res.status(out.status).json({ error: out.error });
      res.json({ success: true, segment: toEditorSegment(out.segment) });
    } catch (error) {
      console.error('[LEAD-IN] Error:', error);
      res.status(500).json({ error: 'Failed to move the line' });
    }
  });

  // Export the saved script.
  //   format=srt       audio descriptions only (the description track)
  //   format=srt-full  dialogue and descriptions together
  //   format=vtt       descriptions as a WebVTT "descriptions" track
  //   format=json      the full script
  // basis=project writes SRT times at the project's timecode; otherwise (and
  // always for WebVTT and JSON) times count from the video's first frame.
  // Files are generated on request and downloaded; nothing is stored.
  router.get('/script/:fileId/export', async (req, res) => {
    try {
      const fileId = parseInt(req.params.fileId);
      const format = req.query.format as 'srt' | 'srt-full' | 'json' | 'vtt';

      const file = await storage.getFile(fileId);
      const rows = await getOrCreateScript(fileId);
      if (!file || rows === null) {
        return res.status(404).json({ error: 'File not found' });
      }
      // ?final=1: only when the final check passes (the browser names the file).
      if (wantsFinal(req.query.final)) {
        const blocked = gateFailure(finalCheck(rows, await checkFacts(fileId, rows)), 'text');
        if (blocked) return res.status(409).json(blocked);
      }

      if (format === 'vtt') {
        res.json({ content: buildWebVttDescriptions(rows) });
      } else if (format === 'srt' || format === 'srt-full') {
        res.json({ content: buildSrt(rows, format === 'srt' ? 'ad' : 'full', exportClock(file, asTimeBasis(req.query.basis))) });
      } else if (format === 'json') {
        res.json(buildScriptJson(file, rows));
      } else {
        res.status(400).json({ error: 'Unsupported export format. Use "srt", "srt-full", "vtt" or "json".' });
      }
    } catch (error) {
      console.error('[EXPORT] Error exporting script:', error);
      res.status(500).json({ error: 'Failed to export script' });
    }
  });

  // The final export check: what still stands between this project and a Final export.
  router.get('/script/:fileId/final-check', async (req, res) => {
    try {
      const got = await getFinalCheck(parseInt(req.params.fileId));
      if (!got) return res.status(404).json({ error: 'File not found' });
      res.json(got.check);
    } catch (error) {
      console.error('[FINAL CHECK] Error:', error);
      res.status(500).json({ error: 'Could not check the project' });
    }
  });

  // "Download project": both SRTs, a readable transcript and the script JSON
  // in one zip. Built on request from the saved script; nothing is stored.
  router.get('/script/:fileId/package', async (req, res) => {
    try {
      const fileId = parseInt(req.params.fileId);
      const file = await storage.getFile(fileId);
      const rows = await getOrCreateScript(fileId);
      if (!file || rows === null) {
        return res.status(404).json({ error: 'File not found' });
      }
      const final = wantsFinal(req.query.final);
      if (final) {
        const blocked = gateFailure(finalCheck(rows, await checkFacts(fileId, rows)), 'text');
        if (blocked) return res.status(409).json(blocked);
      }
      const built = buildProjectZip(file, rows, new Date(), asTimeBasis(req.query.basis));
      const { zip } = built;
      const name = final ? built.name : draftName(built.name);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
      res.send(zip);
    } catch (error) {
      console.error('[PACKAGE] Error building project zip:', error);
      res.status(500).json({ error: 'Failed to build project download' });
    }
  });

  return router;
}
