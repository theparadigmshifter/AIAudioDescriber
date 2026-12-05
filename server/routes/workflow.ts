import { speakerFrames } from '../services/speaker-frames';
import { Router } from "express";
import { IStorage } from "../storage";
import { buildSrt, buildWebVttDescriptions, toEditorSegment } from "@shared/script";
import { buildProjectZip, buildScriptJson } from "../services/project-package";
import { suggestShorter } from "../services/shorten";
import { getCharacters, saveCharacters, lineCounts, descriptionsBeforeCast, keepDescription } from "../services/character-store";
import { approve, getReadiness } from "../services/readiness";
import { AI_MODELS } from "../config/ai-models";
import { getOrCreateScript, saveSegmentEdit, LockedLineError } from "../services/script-store";
import { DraftError, DraftStageError, draftEmptySlots, draftForSlot } from "../services/gap-describer";

export function createWorkflowRoutes(storage: IStorage) {
  const router = Router();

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
      const result = await suggestShorter(parseInt(req.params.fileId), parseInt(req.params.segmentId), {
        text: typeof req.body?.text === 'string' ? req.body.text : undefined,
        charsToCut: Number.isFinite(charsToCut) && charsToCut > 0 ? charsToCut : undefined,
      });
      res.json({ success: true, ...result });
    } catch (error) {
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
      const result = await draftEmptySlots(fileId, {}, ids);
      res.json({
        success: true,
        message: `Drafted ${result.drafted} descriptions` +
          (result.skippedWithText ? `; left ${result.skippedWithText} with existing text untouched` : '') +
          (result.failed.length ? `; ${result.failed.length} failed` : ''),
        ...result,
      });
    } catch (error) {
      if (error instanceof DraftError) return res.status(error.status).json({ error: error.message, blockers: error.blockers });
      console.error('[AD GENERATION] Error:', error);
      res.status(500).json({ error: 'Failed to generate descriptions' });
    }
  });

  // A draft for one description slot. Returned for the writer to accept; not saved.
  router.post('/script/:fileId/segments/:segmentId/draft', async (req, res) => {
    try {
      const draft = await draftForSlot(parseInt(req.params.fileId), parseInt(req.params.segmentId));
      res.json({ success: true, draft });
    } catch (error) {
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

  // Export the saved script.
  //   format=srt       audio descriptions only (the description track)
  //   format=srt-full  dialogue and descriptions together
  //   format=vtt       descriptions as a WebVTT "descriptions" track
  //   format=json      the full script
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

      if (format === 'vtt') {
        res.json({ content: buildWebVttDescriptions(rows) });
      } else if (format === 'srt' || format === 'srt-full') {
        res.json({ content: buildSrt(rows, format === 'srt' ? 'ad' : 'full') });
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
      const { name, zip } = buildProjectZip(file, rows);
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
