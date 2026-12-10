import type { VoiceTake } from "@shared/schema";
import { Router } from "express";
import { storage } from "../storage";
import { toEditorSegment } from "@shared/script";
import { getOrCreateScript, saveSegmentEdit, LockedLineError } from "../services/script-store";
import { inS3 } from "../services/media-store";
import { mediaStatus } from "@shared/media-retention";
import { getFileUrl, PLAYBACK_LINK_SECONDS } from "../services/s3";
import { captionLines, currentTakeOf, reusableTake, trackTakeOf } from "../services/take-audio";
import { buildCaptionsVtt, captionCues, CAPTION_MODES, type CaptionMode, type CaptionLine } from "@shared/captions";
import { NETFLIX_EN, SUBTITLE_PROFILES, buildSubtitleSrt, shapeSubtitles, type Audience } from "@shared/subtitle-spec";
import { CEA608, buildScc } from "@shared/scc";
import { asTimeBasis, exportClock, frameRateInfo } from "@shared/timecode";
import type { ScriptSegment } from "@shared/schema";
import { applyPronunciations } from "@shared/pronunciation";
import { scoreScript } from "../services/line-score";
import { REQUEST_SCAN_WAIT_MS, requireClean, scanRefusal } from "../services/malware-scan";

const router = Router();

async function playbackUrl(file: { s3Key: string | null; fileName: string | null }): Promise<string> {
  if (inS3(file.s3Key)) {
    await requireClean(file.s3Key, REQUEST_SCAN_WAIT_MS); // outside the try: a blocked file never falls back to the local copy
    try {
      return await getFileUrl(file.s3Key, PLAYBACK_LINK_SECONDS);
    } catch (e) {
      console.warn("Could not make a playback link; using the local copy:", e instanceof Error ? e.message : e);
    }
  }
  return `/uploads/${file.fileName}`;
}

// Get script segments for a file
/**
 * Captions for a player's track menu (owner, Dec 6, 2026), as WebVTT:
 * mode=dialogue | all (dialogue + AD) | ad. Descriptions last as long as their
 * voice-over in the AD track. Times count from the video's first frame.
 */
router.get("/script/:fileId/captions.vtt", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const mode = String(req.query.mode ?? "all") as CaptionMode;
    if (!CAPTION_MODES.includes(mode)) return res.status(400).json({ error: 'Use mode "dialogue", "all" or "ad".' });
    const file = await storage.getFile(fileId);
    const rows = file ? await getOrCreateScript(fileId) : null;
    if (!file || rows === null) return res.status(404).json({ error: "File not found" });
    const cues = captionCues(await captionLines(fileId, rows), mode);
    res.type("text/vtt").set("Cache-Control", "no-store").send(buildCaptionsVtt(cues));
  } catch (error) {
    console.error("Captions error:", error);
    res.status(500).json({ error: "Could not make the captions" });
  }
});


/**
 * Subtitles shaped to a delivery spec (owner, Dec 6, 2026: Netflix English
 * first). profile=netflix-en, mode=dialogue | all (dialogue + AD), audience=
 * adult | children, basis=project | zero. Answers the SRT and what still
 * breaks the spec; words are never changed, only line breaks and timing.
 * A working export: nothing is stored.
 */
router.get("/script/:fileId/subtitles", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    // format=scc: broadcast captions (CEA-608, 32 characters, 29.97 drop-frame), channel=1|2 (CC1/CC2).
    const scc = req.query.format === "scc";
    const channel = req.query.channel === "2" ? 2 : 1;
    const profile = scc ? CEA608 : SUBTITLE_PROFILES.find((p) => p.id === String(req.query.profile ?? NETFLIX_EN.id));
    if (!profile) return res.status(400).json({ error: `Use profile ${SUBTITLE_PROFILES.map((p) => `"${p.id}"`).join(", ")}.` });
    const mode = String(req.query.mode ?? "dialogue") as CaptionMode;
    if (mode !== "dialogue" && mode !== "all") return res.status(400).json({ error: 'Use mode "dialogue" or "all".' });
    const audience: Audience = req.query.audience === "children" ? "children" : "adult";
    const file = await storage.getFile(fileId);
    const rows = file ? await getOrCreateScript(fileId) : null;
    if (!file || rows === null) return res.status(404).json({ error: "File not found" });
    const cues = captionCues(await captionLines(fileId, rows), mode);
    const fps = frameRateInfo(file.frameRate)?.fps ?? null;
    const { subtitles, issues } = shapeSubtitles(cues.map((c) => ({ startMs: c.startMs, endMs: c.endMs, text: c.text })), profile, { fps, audience });
    const clock = exportClock(file, asTimeBasis(req.query.basis));
    const built = scc ? buildScc(subtitles, { channel, at: clock }) : null;
    res.set("Cache-Control", "no-store").json({
      profile: profile.id, audience, mode, fps, count: subtitles.length, format: scc ? "scc" : "srt", ...(scc ? { channel } : {}),
      // Issue times on the same clock as the file (audit A-001).
      issues: issues.map((i) => ({ ...i, startMs: clock(i.startMs) })),
      broadcast: built ? built.report.issues.map((i) => ({ rule: i.rule, severity: i.severity, startMs: clock(i.startMs ?? 0), index: i.ref?.index ?? null, message: i.message, values: i.values ?? {} })) : [],
      content: built ? built.content : buildSubtitleSrt(subtitles, clock),
    });
  } catch (error) {
    console.error("Subtitles error:", error);
    res.status(500).json({ error: "Could not make the subtitles" });
  }
});

router.get("/script/:fileId", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const file = await storage.getFile(fileId);
    const rows = await getOrCreateScript(fileId);
    if (!file || rows === null) {
      return res.status(404).json({ error: "File not found" });
    }

    const openComments = await storage.countOpenComments(fileId);
    // Take numbers for each description line: how many takes, and which one Play uses.
    const takesBySegment = new Map<number, VoiceTake[]>();
    for (const t of await storage.listFileTakes(fileId)) {
      const list = takesBySegment.get(t.segmentId) ?? [];
      list.push(t); // newest first
      takesBySegment.set(t.segmentId, list);
    }
    // The take Play would reuse without voicing anything (same rule as Listen, with this
    // person's pronunciations), so the editor can fetch its audio from a cacheable address.
    const sayAs = await storage.listPronunciations(req.session?.userId ?? null);
    const scores = scoreScript(rows, file.audience === "children" ? "children" : "general");
    const segments = rows.map((r) => {
      const takes = takesBySegment.get(r.id) ?? [];
      const current = currentTakeOf(r, takes);
      return {
        ...toEditorSegment(r), openComments: openComments[r.id] ?? 0,
        takeCount: takes.length, currentTake: current ? takes.length - takes.indexOf(current) : null,
        // How long the AD track's voice-over for this line lasts: captions end with it.
        voiceMs: r.type === "ad" ? trackTakeOf(r, takes)?.durationMs ?? null : null,
        playTakeId: r.type === "ad" && r.description.trim()
          ? reusableTake(r, takes, r.description, applyPronunciations(r.description, sayAs))?.id ?? null
          : null,
        // Rule score, 0–100, and why it lost points (description lines with words only).
        score: scores.get(r.id)?.score ?? null, scoreReasons: scores.get(r.id)?.reasons ?? [],
      };
    });
    const adSlots = segments.filter(s => s.type === "ad");
    const metadata = (file.metadata ?? {}) as { duration?: number };
    const media = mediaStatus(file);

    res.json({
      fileId: file.id,
      fileName: file.filename,
      // Video link for playback: a fresh private (presigned) link each time,
      // or the server's local copy when the file never reached the bucket.
      // Null once the bucket's retention rule has deleted the video.
      s3Url: media.state === "expired" ? null : await playbackUrl(file),
      media,
      segments,
      totalDuration: metadata.duration || 0,
      gaps: adSlots.map(g => ({ start: g.startTime, end: g.endTime, duration: g.duration })),
    });
  } catch (error) {
    const refused = scanRefusal(error);
    if (refused) return res.status(refused.status).json(refused.body);
    console.error("Error fetching script:", error);
    res.status(500).json({ error: "Failed to fetch script" });
  }
});

// Just the video link, for the Library card's preview (no script work).
router.get("/script/:fileId/media", async (req, res) => {
  try {
    const file = await storage.getFile(parseInt(req.params.fileId));
    if (!file) return res.status(404).json({ error: "File not found" });
    const media = mediaStatus(file);
    res.json({ url: media.state === "expired" ? null : await playbackUrl(file), media });
  } catch (error) {
    const refused = scanRefusal(error);
    if (refused) return res.status(refused.status).json(refused.body);
    console.error("Error making a preview link:", error);
    res.status(500).json({ error: "Failed to make a preview link" });
  }
});

// Save edits to several segments at once (main editor's Save)
router.put("/script/:fileId", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const { segments } = req.body;
    
    if (!Array.isArray(segments)) {
      return res.status(400).json({ error: "Invalid segments data" });
    }

    // Make sure the script exists before saving into it
    if ((await getOrCreateScript(fileId)) === null) {
      return res.status(404).json({ error: "File not found" });
    }

    const notFound: unknown[] = [];
    const locked: number[] = [];
    let saved = 0;
    for (const segment of segments) {
      const id = Number(segment?.id);
      try {
        const result = Number.isInteger(id)
          ? await saveSegmentEdit(fileId, id, { description: segment.description, emotion: segment.emotion })
          : null;
        if (result) saved++;
        else notFound.push(segment?.id);
      } catch (e) {
        if (!(e instanceof LockedLineError)) throw e;
        locked.push(id);
      }
    }

    if (locked.length > 0) {
      return res.status(409).json({ error: `${locked.length} locked line${locked.length > 1 ? "s were" : " was"} not changed. Unlock a line to edit it; the others were saved.`, locked, saved });
    }

    if (notFound.length > 0) {
      return res.status(404).json({ error: "Some segments were not found in this script and were not saved; the others were saved", notFound, saved });
    }
    res.json({ success: true, message: "Script updated successfully", saved });
  } catch (error) {
    console.error("Error updating script:", error);
    res.status(500).json({ error: "Failed to update script" });
  }
});

export { router as scriptRouter };