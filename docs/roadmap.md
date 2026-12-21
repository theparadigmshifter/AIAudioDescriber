# AIAudioDescriber — Roadmap

Dec 4, 2026. Builds on `docs/migration-brief.md`. The brief's phase order stands;
this document adds what the code review and a survey of current AI audio
description (AD) technology turned up, and slots it into that order.

## Local release preparation · 21 December 2026

The [release plan](market-ready/zol10-release.md) explains how to verify a specific NarrateCue commit, review future interface changes and roll back. The [Antigravity handoff](market-ready/antigravity.md) covers a synthetic read-only preview in the existing Zol10 workbench. Production deployment and consumer adoption remain separate decisions.

## Local market readiness update · 19 December 2026

[Sprint 13 object review](market-ready/acquisition.md) recovered all five actions missed on the Sprint 12 challenges. Separate timing probes still missed handoffs and a full tilt. A new webcam example exposed two more misses near window boundaries. Prioritize continuity through release and independently labeled recordings before enabling automated use. The [AI Studio handoff](market-ready/ai-studio.md) keeps the existing Zol10 QC 2 response.

[Sprint 12 temporal review](market-ready/temporal-review.md) adds a two-frame check on either side of an uncertain object detection. It recovered the earlier-playhead withdrawal. The [local validation command](../golden/vision/README.md#testing-additional-recordings) keeps new labeled samples separate from development results. Keep automatic writing gated pending independent evidence.

[Sprint 11 adaptive review](market-ready/adaptive-review.md) rechecks the hand or tilted vessel when an approach lacks a corresponding withdrawal. The editor still requires a person to verify the evidence. NC19 remains open for independent validation. The [AI Studio handoff](market-ready/ai-studio.md) keeps the existing QC 2 response.

[Sprint 10 person and prop review](market-ready/person-props.md) adds a local second look at small objects when a detector loses a hand or a vessel. Keep the worker optional and use the existing three jumps to verify every result. NC19 stays open pending independent footage and listener review.

[Sprint 9 detector comparison](market-ready/detector.md) adds an optional CPU detector behind a local setting. The additional observations recovered earlier misses. Four new misses keep object review out of automated writing. Sprint 10 investigated the four misses.

[Sprint 8 object review](market-ready/object-review.md) adds local checks for possible handoffs and movement near the mouth. The editor offers three frame jumps and flags tracking gaps. Missed actions on additional clips keep NC19 open. A broader evaluation with independently labeled footage comes before automated use.

[Sprint 7 movement QC](market-ready/movement-qc.md) adds separate brow checks for two people, side-view hand tracking and a frame evidence score. The original hand model missed the three labeled movements involving a bottle.

The [local Zol10 API](market-ready/zol10-api.md) now shares a read-only Final review with a versioned reader. The [AI Studio preview](market-ready/ai-studio.md) includes synthetic readiness results. No live connection or export permission is enabled.

The optional [local movement review](market-ready/visual-review.md) adds before-and-after evidence for gestures, facial movement, two people turning toward each other and changes in the view. Editors can preview a possible pause for each suggestion. The [first movement benchmark](market-ready/movement-benchmark.md) found missed turns and redundant suggestions in a two-person shot. [Selective turn analysis](market-ready/turn-refinement.md) now recovers the paired turn and preserves the editor's source times. Human review remains required for all movement suggestions.

The [scene and dialogue check](market-ready/scene-check.md) connects the timing prototype to actual picture changes, captured speech, dialogue rows, sound rises and saved takes. Open a description line's timing controls to run the check. The tool offers possible pauses and leaves editorial decisions to the reviewer.

The [first local sprint](market-ready/sprint-01.md) records fixes, regression checks and open work. The [pilot roadmap](market-ready/README.md) and [25-ticket queue](market-ready/backlog.json) prioritize the next work against Update 100. The [advanced vision and AD quality plan](market-ready/vision-qc.md) adds event-based writing, independent review, protected sounds, measured voice fit, timecoded QC, user thresholds and a separate feedback training proposal. The [Zol10 handoff](market-ready/handoff.md) preserves the existing job contracts. Current approval, privacy and delivery decisions remain in effect. Unattended Final delivery is a later decision.

## Decisions on record

| Decision | Value | Decided |
| --- | --- | --- |
| Speaking rate (the one constant) | **15 characters per second** | Dec 4, 2026 |
| Safety gap before dialogue resumes | **0.2 seconds** | Dec 4, 2026 |
| Editing a locked line | **Blocked until "Unlock to edit"**, which sends it back to Needs review | Dec 5, 2026 |
| Who can approve or lock lines | **Anyone on the project, for now** (roles later) | Dec 5, 2026 |
| App language | **Spanish only for now, with "tú"**; automatic translation kept until a later polish | Dec 5, 2026 |
| First pilot | **The owner is the tester and the mixer**; no cost for the owner's own time | Dec 5, 2026 |
| Lines with no take in the voice-over download | **Voiced for the download** (not left silent) | Dec 5, 2026 |
| First manual mix | **Done by the owner in Premiere (Dec 5, 2026):** the voice-over zip laid out at 00:00, mixed, ready to render. The hand-off works. | Dec 5, 2026 |
| Mix time and stem player | The first mix took **about 8 minutes**; with Pro Tools and Premiere templates the owner expects about half that. **Built:** a stem player under the editor video: "Original audio" and "AD voice-over" lanes with mute, solo, volume and a clickable waveform, plus "Duck original under AD" (about −8 dB). The AD lane is rebuilt **only when Refresh is clicked** (owner's choice). Note for mobile: iPhones ignore volume set by a page, so the sliders won't work there. | Dec 5, 2026 |
| Approve all and line confidence | **Rule score per description line (free):** the same checks as the Netflix compliance panel (fit, person-first language, tense, verbs, professional rules). "Approve all ≥ X%" (default **85%**, set per device) approves draft lines at or above the level; lines below it, and lines with open comments, stay for review by hand, so the Final export stays unavailable until they're done. **AI review (PR 57):** optional and paid; a second model (Sonnet, ~1.5 cents a line) looks at the frames and scores each line 0–100 with short reasons. The cost is shown and confirmed first; it counts in the daily AI allowance; it never changes words. A score belongs to the exact words reviewed (an edit makes it stale). Approve all uses the lower of the rule and AI scores. The review tools moved to their own "Review" row under the top bar (PR 58; one line, swipes sideways on a phone). | Dec 6, 2026 |
| Editor video, Dec 5 | **Built:** a master switch under the video ("Original only" / "With AD"), back and forward buttons (3 s by default; 5 or 10 s in Settings), and on-video subtitles (Off / Dialogue / Dialogue + AD). The app language is now saved on the account and follows the person to any browser. | Dec 5, 2026 |
| Later: AD loudness | Make every AD line equally loud in the downloads and the stem track (owner: not now, keep on the roadmap). | Dec 5, 2026 |
| Minimum usable gap | 0.5 seconds (from the brief) | — |
| Times in the database | Integer milliseconds | Brief |
| Description slots in the editor | Every gap of 0.5 s or more, opening and closing included | Dec 4, 2026 |
| Phase order | Phase 1.5 (model sees the picture) before Phases 2 and 3 | Dec 4, 2026 |
| SRT exports | Two files: descriptions only (`<video> - AD.srt`) and dialogue with descriptions (`<video> - AD with dialogue.srt`, AD cues marked `[AD]`); every exported file has one extension only (owner, Dec 6, 2026) | Dec 5, 2026 |
| Project storage | A "download project" package first; saved exports in the existing S3 bucket after the Phase 2 security work | Dec 5, 2026 (proposed) |
| Product name | **NarrateCue** everywhere (`shared/brand.ts`) | Dec 5, 2026 |
| Short gaps | Under **1.5 s** folded in the editor and skipped by Draft all (`AD_TIMING.SHORT_GAP_SECONDS`) | Dec 5, 2026 |
| Other languages' speaking rates | ONE per-language table in `shared/constants.ts`, when translation is built | Dec 5, 2026 |
| Price to test | **$2–4 per source minute** for studios, or **$29–49 a month** for freelancers | Dec 5, 2026 |
| Duck control | **One slider** for how much the programme dips, with the owner's chain as the default | Dec 5, 2026 |
| Lines too long for their gap | See "Overrun flow" in Phase 3 | Dec 5, 2026 |
| Takes, pronunciations and ratings | Built **before Voice all** (see "Next" below) | Dec 5, 2026 |
| Who ratings teach | **Per user** now; stored so a studio-wide default can be added later | Dec 5, 2026 |
| Library and onboarding tone | **Warm and professional** | Dec 5, 2026 |
| Spanish | **es-419** (neutral Latin American) is the default; **es-US** ("US Spanish", US units and English names kept) is a second option | Dec 5, 2026 |
| Imported transcripts | **Premiere text transcript (.txt)** and SRT. The native Premiere file format waits for a later update | Dec 5, 2026 |
| Partner deck | Generic (no partner team names), reusable on any channel; narrated version with a warm US voice | Dec 5, 2026 |
| Unnamed caption lines | **Carry the last speaker's name forward** to captions with no name (built Dec 6); a caption with dialogue dashes ("- Yes. - No.") holds two people and keeps no name | Dec 6, 2026 |
| Approved line that changes | **Back to Needs review** when its words, voice, emotion, a different-sounding take, or (once editable) its timing changes; replaying the same take is not a change (built Dec 6 for words/voice/emotion/take) | Dec 6, 2026 |
| Two start timecodes disagree | When the file's embedded timecode and the burned-in one differ, **default to the embedded one** and show both (applies with burned-in reading, P2) | Dec 6, 2026 |
| The Gambit clip | Cleared for **internal testing only** (a clip from a recent subtitle project); never in public demos or sent to outside agents | Dec 6, 2026 |
| Background jobs | **Our own job table** in Postgres, not pg-boss | Dec 6, 2026 |
| Retimed approved line | Moving an approved line's In or Out sends it **back to Needs review**; locked lines can't move | Dec 6, 2026 |
| Described audio level for YouTube | **−14 LUFS, −1 dBTP** (web players' level); broadcast deliveries stay −23 LUFS | Dec 6, 2026 (owner confirmed: follow YouTube's spec) |
| Final export | Working exports stay free, named DRAFT in the file name only; Final needs approved or locked lines (audio: locked takes), every line fitting, no open comments; running into dialogue only warns | Dec 6, 2026 (owner) |
| Moving a description line | Only description lines move; one may run into dialogue (shown in numbers) but never over another description or outside the video; with a frame rate, In and Out land on frames | Dec 6, 2026 (owner confirmed) |
| Export time basis | SRT, transcript and voice-over package: **at project timecode or from zero**, the person chooses (default: project timecode when one is set). **WebVTT always from zero**; script JSON keeps times from the first frame | Dec 6, 2026 |

15 cps is a starting value. Phase 3 measures real spoken length from the voice
step; that measurement, not this constant, becomes the final word on fit.

## Where we are (Dec 5, 2026, late evening)

**Live in the app (PRs #9–#24 merged):** upload with automatic
transcription and speakers; import of Premiere text transcripts and SRT
(the start timecode is found by matching words); Cast from the Library or
the editor; AI cues that look at the picture, now **only when the writer
clicks "Create AD cue"**, with errors that name the failing step; Save
fixed; pre/post-roll on/off; **takes and a pronunciation list (T1)**:
"New take" offers slower, faster, another voice, fix a pronunciation, AI
rewrite and all takes; duration fills in by itself; last-gap pictures
fixed; NarrateCue name.

**Waiting for the next merge:** the home page refresh (welcome panel with
a self-playing 5-step tour, a compact upload strip, Library cards with
video previews and play controls, warm and professional copy).

## Engineering hardening (from the Dec 6, 2026 audit): stabilise before more features

An outside read-only audit of `main` (revision 745e10d, Dec 6) rated the app a strong MVP, fit for internal testing and a supervised pilot, **not** for open launch. Claude checked every specific finding against the code on Dec 6: all confirmed. Its advice, which Claude shares: don't rewrite, consolidate; shift from new features to making existing ones predictable, testable and recoverable. The audit text is kept with the owner; the plan below is ours.

**Confirmed findings (Dec 6):**
- **104 type errors**, and `npm run build` doesn't run the type check. About two-thirds sit in code no user reaches: the old editor page (31; imported, never routed), old AI suggestions (11), OCR (14), analysis (7), media processor (11), old editor v2 parts.
- **Fake results route:** `POST /api/files/:id/process` (server/routes.ts) still writes "Sample transcription text" and marks the project done. The app doesn't call it, but it's reachable.
- **Broken save:** `server/routes/netflix-ad.ts` calls `storage.getFileById`, which doesn't exist; the error is swallowed, so "saved" can be untrue.
- **Old AI routes still live:** `/api/generateAD` (one paid call per gap in a list, no limit) and `/api/suggestions/*`; no per-user AI limits anywhere.
- **Upload limits only in the browser:** 15 minutes and the 5 GB allowance aren't checked by the server.
- **Transcription runs inside the web server:** a restart or deploy mid-job leaves the file "transcribing" until someone retries after 50 minutes.
- **Exports have no final check:** script, package and VO exports don't require approved/locked lines; the VO package uses the newest take or renders missing ones.
- **Single-server assumptions:** login throttle in memory; AD track and peaks cached on local disk; peaks read the whole decoded audio into memory.

**H1: Stabilise: done Dec 6, 2026** (one session). Daily AI limits: $3 per project (testers only; owner confirmed Dec 6, 2026), with $2 per tester and $25 app-wide as starting values; the owner can change them with the `AI_DAILY_LIMIT_USD_*` settings. Transcription is recorded in the ledger and checked before a manual re-run; uploads are already capped by length and storage.
1. **Retire legacy code** after checking nothing uses it: the fake `/process` route, old editor page, `/api/generateAD`, `/api/suggestions/*`, old analysis/OCR/media-processor paths. One upload→transcribe pipeline, one AI drafting pipeline (gap-describer), one review system, one export pipeline.
2. **Type errors to zero**: fix what remains after (1). Then `npm run build` runs the type check, and the CLAUDE.md rule changes from "keep at or below 104" to "zero" (owner to approve the rule change).
3. **Fix the Netflix AD save** and make save failures visible.
4. **Server-side upload limits:** duration (ffprobe, 15 min) and per-user storage before accepting a file or starting paid work.
5. **AI spending guard:** one place every paid AI call goes through, with per-user and per-project daily limits, a batch-size cap, duplicate-request protection, and a usage ledger (user, project, model, tokens, estimated cost). The owner sees the ledger.
6. **CI on every PR** (GitHub Actions, free tier): type check, tests with a real Postgres service, client build. The `db-storage` tests then run instead of being skipped locally.

- **Follow-up from H1 CI (Dec 6):** on ffmpeg 8.0 (Ubuntu 26.04) the mix comes out 0.15 s short of the programme and the ducking-depth test reads no level. The live app uses Debian's ffmpeg 5.1, so CI now tests in that same image. Before the Dockerfile moves to a newer ffmpeg, fix the mix for 8.x.

**H2: Reliable (second)**
1. **Durable jobs.** A job table of our own in Postgres (owner's decision Dec 6: not pg-boss, which changes its own tables at startup and can't run on the in-memory dev storage; no new AWS service) for transcription, drafting, voicing and AD track renders: retries, timeouts, no duplicates, progress, and a sweep at startup that picks up jobs a deploy interrupted. SQS + a separate worker only when volume needs it.
   **Built Dec 6, 2026 (PR 2 of step 1):** a `jobs` table and a worker inside the server. Transcription, Draft all and the AD track run as jobs. A worker holds each job with a lease it renews; if the server stops mid-job, the job is picked up again after a restart, and given up after too many restarts (the project never stays stuck on "Transcribing"). Only one job of a kind runs per project at a time, even with two server copies during a release. A job that fails with a real error is **not** retried by itself (that would pay twice); the person clicks again. Draft all now runs on the server: it shows real progress, has Stop, and keeps going when the page is closed (reopening the project shows it again). The AD track build shows "Voicing line N of M". A short shared lock in Postgres replaced the in-memory one that stopped double clicks paying twice. Not yet jobs: voicing a single line or take (short, one request each), and alerts on failed jobs (item 5).
2. **Final export gate** (was "QA gate before export"; now a release requirement): **Working exports** stay free and are marked DRAFT in the file; **Final export** requires every description approved or locked, takes locked, every line fits, no missing audio, no open comments. A checklist shows what's left, with jump-to-line. Joins the Localization suite's check report.
   **Built Dec 6, 2026 (PR 4):** a **Final export** button in the editor opens the checklist: each problem with its time and **Go to line** (plays from the line and moves the focus to it). Rules: every description with words approved or locked (script and caption finals), locked with its take (audio finals), fits its time (the take's real length, else the estimate), no open comments; running into dialogue is a warning only (owner, Dec 6). Every other download stays free and is **named DRAFT** in the file name only (owner, Dec 6). The server checks again at download, so a final can't slip through. Described audio and the AD voice-over count as final only when made from the script as it is now. Not yet: the Localization suite's check report.
3. **Generated files to private S3** (presigned links only), not local disk; waveform peaks computed as a stream.
4. **Login throttle in Postgres** (shared, survives restarts).
5. **Error reporting and logs:** one error format, request IDs, alerts on failed jobs (CloudWatch).
6. **End-to-end browser test** of the main journey: upload → transcribe → cast → draft → edit → voice → approve → final export (Playwright, AI and voice calls stubbed so tests spend nothing).
7. Resumable uploads and virus scan (= one-drop upload P1b).

   **Status Dec 8, 2026 (Update 98):** item 3 is done in practice: finished files (AD track, described audio, publish pack, takes, stems) are kept in the private bucket and brought back after a release (`server/services/kept-files.ts`). Item 4 built: failed sign-ins are counted in Postgres (`login_fails`), so the limit survives restarts and holds across server copies. Item 5 built in the app: every reply carries a reference (`X-Request-Id`), all thrown errors use one format (`{ error, ref }`), and real faults (server errors, failed or timed-out jobs) write one `[ALERT]` log line; plain reasons for the person ("no lines yet") don't. The email on `[ALERT]` lines is `deploy/aws/alerts.sh` (owner chose "yes, set it up", Dec 8; run once in CloudShell). Virus scan: owner chose "before the paid pilot", price checked first. Item 6 is the browser check `e2e/auto-flow.cjs`, run on every PR. Item 7: resumable uploads shipped (Update 93). Virus scan built (Update 100; owner chose AWS's malware scan, Dec 8): new uploads go to `uploads/in/`, AWS GuardDuty scans them in the bucket and tags the result, and the app waits for a clean result before it uses or hands out a file (`server/services/malware-scan.ts`). An infected file is blocked with an alert. A file AWS can't scan is allowed, also with an alert. Files from before the switch-on are let through. Switched on by `deploy/aws/malware-scan.sh` (run once in CloudShell).

**H3: Complete the professional workflow** (the existing Phase 3 and the Localization suite's AD steps): Voice all, Mix and review, mastered audio and MP4 export, loudness profiles, deliverable approval checklist, **roles** (admin, editor, reviewer, read-only client; only reviewers approve or lock).

**H4: Commercial operation:** monitoring and alerts, customer-level budgets, database backup and restore drill, written deploy and rollback steps, load test with several users at once, customer-facing retention and privacy text (90-day media retention, what stays after media expires), then a controlled external beta.

**Order with feature work (Claude's recommendation; owner decides):** H1 now, before project timecode. Then alternate: H2 items 1–2 next to project timecode, the rest of H2 next to Cast C2 and one-drop P1b. No public launch or paid pilot before H1 and H2 are done.

**Next up (Dec 6, owner's priority):**
- **Project timecode and frame rate (built Dec 6: read from the file on upload and for older projects, set from the Library card, the editor's Settings or the upload form; timecode counter with Copy, Go to and frame steps; exports at project timecode or from zero).** Set on upload or from the Library card (filled in from the file when it records them): start timecode (e.g. 10:35:53:04) and frame rate (23.976, 24, 25, 29.97 DF/NDF, 30, 50, 59.94, 60). Times stay stored in ms from the first frame; timecode is only display and export, so changing it never moves a line.
  - **Editor shows timecode by default** (owner decided), with a switch back to minutes:seconds. Its look and shortcuts come from the DAW/NLE/caption-tool research (agent task 019, reviewed by Claude).
  - **From the research (docs/marketing/2026-12-06-019-narratecue-editor-conventions.md), built with it (A):** large editable counter under the video (rate and DF/NDF shown, Go to time, Copy, elapsed switch); previous/next frame buttons; In/Out/Duration on AD rows with set-at-playhead and ±1 frame nudges; fit text with numbers ("Fits · 0.4 s spare"); export preview (basis, rate, first cue); timecode entry rules (DF semicolons and skipped labels, "23.976 (also called 23.98)", `1000` = 00:00:10:00).
  - **Built Dec 6 (PR 3):** In, Out and Duration on description lines (click the time on a line), ±1 frame nudges, Set at playhead, and the fit note beside each line ("Fits · 1.9 s spare", "About 0.4 s too long", "Runs into dialogue by 0.2 s"; estimated from the speaking rate). **Described audio for YouTube** (More exports): the video's own sound with the descriptions mixed in by the mix engine, full length, −14 LUFS, as WAV or MP3, made as a background job, with the YouTube Studio steps. Also **AD voice-over only** as one full-length WAV.
  - **Then (B):** keyboard and screen-reader pass ("Read current position", Next timing issue); Play in context with loop; Standard and Picture Editing shortcut presets (J/K/L, I/O; single-letter keys off by default, WCAG 2.1.4); named markers. **Later (C):** linked waveform timeline, snapping, Stamp and Advance for captioners, optional WPM, sub-frame audio view.
  - **Exports: the user chooses** "at project timecode" or "starting at zero" (owner decided) for SRT, the transcript and the VO package; WebVTT always from zero (owner decided Dec 6).
  - Script/SRT import uses the saved start timecode instead of asking each time.
- **Script import fix S0 (built Dec 6):** a script that runs past the clip's end is placed, with the extra lines left out and counted; at 23.976/29.97 non-drop, a typed start timecode is read the way the transcript's words agree with.
- **One-drop upload (owner's request, Dec 6; research: docs/marketing/2026-12-06-020-narratecue-one-drop-ingest.md):** drop the video and its supporting files together; the app sorts out each file's role, matches it to the video, lines it up and opens a ready editor. The user only fixes what the app wasn't sure about.
  - **P1a (after project timecode):** one drop or picker for several files (keyboard and screen-reader friendly). Roles are read from content (MP4/MOV, SRT, Premiere text). A "files found" checklist shows each file, its role, the video it matches and why (same name, words match, timecode), with inline fixes: change role, type a start timecode. Captions apply by themselves once the video's transcript is ready, with the evidence shown. Unrecognised files are kept as attachments or rejected with a reason.
    **Built (Dec 6, 2026).** Owner decisions: captions that come with a video are its transcript, so there is no paid transcription for it ("Transcribe instead" on the card if wanted); captions that need a start timecode wait on the card's "Finish script import". Files the app doesn't read (screenplays, PDFs, notes) are kept with the project as attachments (200 MB each, 20 per project, counted in the 5 GB, private downloads, deleted with the project). WebVTT is read too (speakers from `<v Name>`). The browser check in CI drops a video, a VTT and a PDF together.
  - **P1b:** resumable uploads straight to private S3 in parts (Uppy + S3 multipart, MIT): pause/resume, survives a dropped connection; reselect the file if the tab was closed. Virus scan on the server before processing.
  - **P2:** folders; screenplays (Fountain, FDX, PDF, joining Screenplay S1–S3); burned-in timecode read from the picture (shown as a suggestion with the cropped frame).
  - **P3:** zip packages, several cuts in one drop (one project each), SCC and EBU STL captions, scanned PDFs, WAV stems, EDL/XML.
- **Screenplay ingest S1–S5:** after project timecode (see "Screenplay ingest" below).
- **Intelligent ingest I1–I2 and cloud storage K1–K3:** owner's requests, Dec 6 (see their sections below; findings from the demo packages in `demos/`).
- **Cast management (owner's request, Dec 6).** Cast is the first step after a video and its captions are matched.
  - **C1 (built Dec 6):** the Cast window opens by itself once a dropped video's captions are placed, and the upload box ends with "Check the cast / Open editor / Upload more files". Each card's line count opens its lines, and each line has a "Who says this" picker (another character or a new one), so a wrong card like MARSHALL-EPICUS can be split. Changes apply on Save; locked lines are reported, never forced.
  - **C2: AI casting assistant (on request, button in the Cast window).** It suggests, and never applies by itself: unlabelled lines → likely speaker (from captions, turn-taking, names said aloud, voice similarity); cards that look like two people (two voices, two faces) → a split; two cards that look like one person → a merge; names from the screenplay's character list. Each suggestion shows its evidence and has Accept / Dismiss. Low cost: text-only model on the dialogue and the cast list; face or voice checks only when asked.
  - **C3: recast tools.** Select several lines, then "Give to…"; split a card by time range ("from 2:10 on, this is EPICUS"); undo the last cast change; a lines-without-speaker group; when the timing or speaker of an approved line changes, it goes back to "Needs review" (waiting on the owner's decision).
  - **C4: cast from the screenplay.** Character list, first appearance ("name from") and look notes taken from the script's character introductions (with Screenplay S1–S3).

**Asked for on Dec 5 (to build next, small):**
- **Pronunciation flow (built, in the next PR):** "Fix a pronunciation…"
  shows the line and the saved fixes it uses ("Used on this line"); a click
  on a saved fix starts a new one from it; "Save and make a new take"
  closes and re-renders with the same voice and speed; the editor shows a
  "Pronunciation" marker on lines that use a fix. Exports (SRT, script)
  are built from the written text only, so they never contain the
  sounds-like spelling.
- **Regulation selling points on the home page (built):** a "Why now" band with a live countdown to
  Apr 26, 2027, the three key dates (`shared/regulation.ts`) and three reasons to choose NarrateCue.
- **Logo (built, in the next PR):** "the cue in the gap": two dialogue
  bars with an orange description cue between them, inside the four-colour
  ring. App header, favicon, Slack icon (512 px) and a wordmark are in
  `client/public/brand/`. Still to do: the deck title slide.
- **Line review, PR1 (built, in the next PR):** every description line has
  a status: Draft → Needs review → Approved → Locked. Locking keeps one take
  (the newest that reads the line as written, or one picked in the Takes
  window): that take is what the final render will use. A locked line
  can't be edited until "Unlock to edit". Changing an approved line's words
  sends it back to Needs review. Comments per line, with Resolve/Reopen and
  a count on the line. Next: PR2 review tools (progress, filters, next to
  review, bulk actions, QA gate before export) and PR3 "Play current
  draft".
- **"New version building" logo:** the header logo turns into a spinner
  while a new version is being built and deployed (needs a small read-only
  AWS permission from the owner, or a status file the build writes).
- **Editor, video panel:** a resize handle on the video; a "Video
  details" tab in Playback Info (frame rate, resolution, audio channels and
  layout, embedded subtitle tracks, from ffprobe at upload); a current
  language indicator in the editor header.
- **Planned:** subtitle playback on the editor video (SRT/WebVTT tracks,
  on/off); a multi-language switch in the editor once Phase 5 adds
  languages (es-419, es-US).
- **Agent results in Slack:** every agent report is posted to the research
  channel with Claude's comments, plus an index page in `docs/marketing/`.

**Next, in order:**

1. **T. Takes, pronunciations and ratings** (owner, Dec 5: before Voice all).
   Three small PRs:
   - **T1. Pronunciations and takes.** A per-user Pronunciations list
     (word or short phrase → sounds-like spelling, e.g. "bows his head" →
     "bowz his head"). It changes **only the audio**, never the written
     description. Every Listen is saved as a *take* (text, voice, speed,
     pronunciations used; audio private in S3). "New take" offers what can
     actually change the sound: speed a little up or down, another voice,
     a pronunciation fix, or an AI rewrite the writer accepts. (The free
     voice reads the same text the same way every time, so a plain
     "regenerate" would sound identical.)
   **Built Dec 6, 2026 (PR 53):** each take's audio is kept (private, the bucket's uploads/takes/), so Play is instant and never renders again; Auto voices **take 1** of every line before building the AD track; Play and Listen reuse the take the words already have (a new take only for new words or "New take"); a **Take N of M** badge on each line opens its takes; Approve moves on to the next line to review.
   - **T1b. Switch between takes** (owner, Dec 6, 2026; next). Go back to an earlier take, or switch between the takes already made, without making a new one: pick a take in the Takes window (or step through them from the badge) and Play, the AD track and the voice-over download use that one. Today only locking picks an older take; this makes the choice before locking, and the badge shows which take is in use.
   - **T2. Rate a take.** 1–5 stars, a free note, and common-mistake
     check boxes in two groups:
     *Voice:* mispronounced word; mispronounced name; too fast; too slow;
     wrong emphasis or tone; sounds robotic; start or end cut off; too
     loud or quiet next to the dialogue; runs into the dialogue; wrong
     voice for this programme.
     *Words:* too long for the gap; says what we can already hear;
     interprets or guesses feelings instead of describing; names someone
     before they're introduced; misses the key action; wrong person or
     object; not in the present tense; wordy or repetitive.
     Saved per user (each rating also records the studio, for later).
   - **T3. The app learns from them.** Defaults to the voices and speeds
     the user rates highest, and warns before reusing ones rated low.
     "Mispronounced" ticks and notes suggest a Pronunciations entry (the
     user confirms). AI drafts get a short "this writer's preferences"
     note built from ticks and notes, plus a few of their best-rated
     lines as examples. Nothing is ever rewritten without the writer.
     When the workflow is automated later, the same data steers it.
2. **Phase 3 A. Voice all** (item 20): one button, progress bar; each voiced
   line saved privately in S3 and cached by text + voice + speed +
   pronunciations, so unchanged lines are never voiced twice. Applies the
   overrun flow below. Uses T's defaults.
3. **Phase 3 B. Mix and Review page** (item 22 into the app): background mix
   job with progress; the page plays the video with the described mix, lists
   lines with timing, has the **one duck slider** and **Re-mix**. The
   agent's research (`docs/marketing/2026-12-05-02-*`) backs this layout:
   a timed list beside the video, click to hear in place, approve; an edit
   resets that line to "needs review"; a final check before export.
4. **Phase 3 C. Export panel** (items 23–24): narration-only WAV, finished
   stereo WAV with loudness presets (US broadcast −24 LKFS, UK/EU −23 LUFS,
   Netflix −27 LKFS dialogue-gated; to verify), MP4 with a selectable AD
   track plus one with AD mixed in, WebVTT descriptions, SRT and script.
   Specs: `docs/marketing/2026-12-05-06-*`.

**Market work** (OpenAI marketing agent, see `docs/marketing/`): first
research and 90-day plan; then six reports on Dec 5 (about $2.80–5.30):
Library welcome text, competitor review/export screens, founder LinkedIn
plan, translation + Spanish/LatAm (start in Spain, then Mexico), a
12-slide partner deck (VP confirmed by the owner; slides now generic and narrated, `docs/marketing/deck/`),
and export specs. All agent output still needs fact-checking before use.
Task 023 (Dec 6): market numbers and worst/base/best projections for both routes, `docs/marketing/2026-12-06-023-*` (year one: independent $0 / $7.6k / $44.5k received; employer $0 / $3.6k licence / $13k raise; base break-even around week 21–22). Start with caption and localization vendors that already sell AD.

## The most important finding: the generator never sees the picture

The two main description paths (`server/services/enhanced-ad-generator.ts` and
`server/routes/generateAD.ts`) send GPT-4o **only text**: the gap times, the
transcript-derived mood, genre, and speaker names. No video frame is attached.
Only the side suggestion engine (`ai-suggestion-engine.ts`) sends an image.

So the main pipeline writes descriptions of scenes it has not looked at. The
output will read fluently, and it is guesswork. That is the single biggest
quality and liability risk in the product: a confident, wrong description is
worse for a blind viewer than none. Research backs this up — blind and
low-vision users' trust in AI AD drops sharply with even small inaccuracies
(Describe Now, DIS '25), and the RNIB/BBC 2025 evaluation found AI AD fluent
but often inaccurate and lacking context.

Fixing this moves ahead of everything in Phase 3. See **Phase 1.5**.

## What the field looks like now (Dec 2026)

**Models watch video directly.** Current multimodal models take a video file
and its audio together and answer with timestamps (Gemini: about 1 hour of
video at default resolution, sampled at 1 frame/second, with an agentic mode
that reads the transcript first and pulls frames only where needed). Research
systems built this way — ViDscribe (CHI '26), AutoAD-Zero, Shot-by-Shot,
StrAD — find gaps from silence, speech detection and scene changes, then
describe with scene-level memory of who is who. This is the architecture to
move toward: send the model the actual frames for each gap, plus the
surrounding context.

**Character naming is the known hard problem.** The research benchmark for it
is a metric called CRITIC (AutoAD III), which checks whether a description
names the right character. Practical lesson: keep a per-programme character
list (name, look, first appearance) that the writer confirms once, and feed
it to every description call. The app already has speaker naming; it needs
to become the character bank for descriptions too.

**Extended AD is standard in the market.** Brightcove, Wistia, YuJa, Recap and
CASTUS all offer "extended" description: when there is no gap long enough,
playback pauses while the description plays. For lectures and talking-head
content — a large share of the institutional work CaptionLabs is chasing —
there are often no usable gaps at all, so without extended AD the tool can
deliver nothing. ViddyScribe and others ship it as a compliance feature.

**Text-track delivery exists but is not yet usable alone.** WCAG technique H96
delivers description as a WebVTT `kind="descriptions"` track for screen
readers. Browser support is thin (Safari added synthesized AD in 2025), so it
is a cheap extra export, not a replacement for the audio track.

**Speech-to-text is changing under us.** OpenAI's speech-to-text guide now
recommends `gpt-transcribe` and lists `whisper-1` (what this app uses) as
deprecated, with shutdown dates in early 2027 reported. The code also pins
`gpt-4o` in about 20 places with a comment saying never to change it. Both
need a deliberate model choice, made in one config place. Verify current
deprecation dates on OpenAI's deprecations page before acting.

**Voice timing.** ElevenLabs returns character-level timestamps with its
"with timestamps" endpoint and has a speed setting of about 0.7–1.2. Together
these give Phase 3 exactly what it needs: render, measure, re-render at a
nudged speed if it overruns, and report back if it still does not fit.

**Mixing.** No regulator publishes a fixed dip figure. Research (CNAM/Dundalk
2023) found user experience inconsistent precisely because dip values are not
standardised, and proposes different dips for quiet, normal and loud
programme audio. ITU guidance puts AD narration around −23 LUFS and says to
duck the programme no more than needed. EBU R128 delivery is −23 ±0.5 LUFS,
−1 dBTP. So the mixer should pick a dip inside Netflix's −6 to −12 dB range
based on how loud the programme is under each description, and run a loudness
check on the result.

**Delivery specs.** Netflix requires AD tracks to match the original mix's
channel layout (2.0 / 5.1 / Atmos), 48 kHz / 24-bit, no extra leader, and
archival AD stems as clearly labelled 8-channel files. Phase 3 should start
with a stereo or 5.1 WAV that meets this, not a bespoke format.

**Regulation drives demand.**
- US broadcast: FCC AD rules expand by 10 markets every Jan 1 through 2035
  (markets 121–130 on Jan 1, 2027).
- ADA Title II (US state and local government, WCAG 2.1 AA, which requires AD
  for pre-recorded video): DOJ pushed deadlines to **Apr 26, 2027** for
  entities over 50,000 people and **Apr 26, 2028** for smaller ones. This is
  the institutional backlog market.
- EU: the European Accessibility Act has applied since June 2025; the AVMSD
  revision is expected by end of 2026 and advocates are pushing for AD targets.
- Spain: UNE 153020 is the Spanish AD standard, and the 2022 audiovisual law
  requires described films to meet it. Relevant the moment this touches
  Spanish.
- Pending US bill S.4322 (introduced Apr 2026) would have the FCC set AD
  technical-quality rules, including online video. Watch, don't build for it.

**Pricing context** (vendor-published, not verified): AI-only AD about
$1–3/min; AI with human review $5–20/min; 3Play reported from $1.25/min AI to
$9/min scripted; human-written $15–30/min, up to $75/min for features. The
brief's "underserved below $9/min" sits inside the AI-plus-review band —
which is exactly where accuracy, not price, is the differentiator.

**What users want.** Studies agree: accuracy matters more than voice quality;
users want AI AD clearly labelled and human-checked; "better than nothing" is
real but not the bar for paid work. The tool's design — AI drafts, a
professional edits and signs off — is the right one. Make the sign-off
visible.

## Roadmap

Phases 0–4 come from the brief. New items are marked **new**.

### Phase 1 — Make the timing honest (in progress, branch `claude/phase-1-timing`)

1. ✅ Test runner working (`npm test`). The test tools were compatible after
   all; what was missing was the configuration.
2. ✅ One timing module, `shared/timing.ts` — 15 cps, 0.2 s buffer, 0.5 s
   minimum gap — with tests. About 20 places using six different rates now
   use it. Generated text is no longer silently truncated.
3. ✅ The script is saved for real, times in integer milliseconds. (The
   editor had never saved descriptions; see the Phase 1 pull request.) Two
   SRT exports added.
4. ✅ `applyNetflixPostProcessing` deleted, with a test that model text
   reaches the writer unchanged.
5. ✅ Language checks match whole known words only (red, bed, hundred,
   grand, hello, class no longer trigger), shared by the Netflix checker and
   the professional rules. Auto-fixes are suggestions only, with no "...".
   Strong language is a note, and an error only for children's content.

The professional rules (`server/services/ad-validation.ts`) are not yet
connected to the app; that is Phase 1.5 item 13.

Found along the way, left for later:
- 125 type errors already in the code (144 at the start of Phase 1). Fixed
  where Phase 1 touched a file; a clean-up pass on the rest is worth doing.
- The v2 editor's "generate AD" workflow mode returns canned sentences and
  is broken. Replaced in Phase 1.5.
- Auto-drafting during transcription never ran (looked up the gap times
  under the wrong name). Replaced in Phase 1.5.

### Phase 1.5 — Let the model see the picture (new, ~3–4 days, approved)

Audio-only generation was originally a deliberate cost saving. Sending
frames costs more per description, so this phase measures cost per
programme alongside the quality gain on the golden set.

6. ✅ Real frames for each gap: about one per second inside the gap (3–8),
   a frame at every camera cut (research treats the shot, not the frame, as
   the unit), and one either side for context. Frames are 512 px JPEGs read
   straight from the private S3 object over a presigned link; only the bytes
   around each moment are downloaded. The dialogue around the gap and the
   last two descriptions go with them. "Generate AD" now drafts only EMPTY
   slots and never touches text already there; one slot can also be
   drafted on its own and is returned, not saved. Every call logs tokens
   and an estimated cost. Replaces the fake generator with canned sentences.
7. ✅ One model setting (`server/config/ai-models.ts`) instead of 17
   hand-typed model names. **Claude is an option:** set
   `AI_DESCRIPTION_PROVIDER=anthropic`. **Owner decision (Dec 2026): Claude
   is the default describer, Haiku 5.5 by default** (about $0.10 per
   programme hour), with a per-project **"Best quality (Opus)"** switch in
   the editor header (Opus 5.5, about $3 per programme hour). OpenAI stays
   selectable with `AI_DESCRIPTION_PROVIDER=openai`. Opus calls have
   Anthropic's server-side fallback on, so a rare safety decline on a
   violent scene retries on another Claude model instead of failing (Haiku
   has no fallback).
   Transcription stays on OpenAI (Claude does not transcribe audio).
7b. ✅ **moved up from Phase 3** Free scratch voice with Kokoro: a
   **Listen** button on every description line (plays the unsaved edit if
   there is one) and a voice list with Kokoro's 28 US and UK voices. It
   measures the audio against the gap. A line that overruns is (1) re-read
   once up to 15% faster by the voice, then (2) time-stretched with the
   pitch kept (ffmpeg `atempo`; `rubberband` selectable for comparison),
   capped at 25% faster in total. If it still overruns it is reported
   ("over by 0.6 s, cut about 9 characters") and a **Shorter** button asks
   Claude for a shorter version. The suggestion is shown next to the line;
   "Use this" puts it in the edit box and the writer saves it. Text is
   never changed on its own. Finding: Kokoro's own "25% faster" only
   shortens a line by about 13%; the stretch gives the exact amount. Rendered lines are cached, so an
   unchanged line is never rendered twice. This is the first piece of the
   Phase 3 voice module: ElevenLabs and booth recordings plug into the same
   interface. Runs on our server via `kokoro-js` (CPU only; `.npmrc` skips
   the GPU add-ons). The ~90 MB model downloads from Hugging Face on first
   use, so the server needs to reach huggingface.co. kokoro-js pronounces
   with English rules only, so Spanish needs another engine later.
   ✅ Dec 5, 2026 (owner's idea): **silence trim** on every rendered line,
   before any speed-up or stretch, like Pro Tools' Strip Silence on the
   clip edges only (pauses inside a line are kept). Settings in
   `server/config/voice.ts` (`TRIM`: threshold −50 dBFS peak, 30 ms kept
   before the first sound, 80 ms after the last). Kokoro pads every line
   with ~0.3 s at each end; on the 5-cue Elephants Dream render this took
   the lines from 5 overruns (speed-ups up to 25%) to all 15 fitting at
   natural speed. Audio is copied bit for bit, never re-quantised.
8. ✅ Character bank: a **Cast** window per project with name, a one-line
   look and "name from" (when the programme first gives the name; before
   that the AI describes the person instead, per the Netflix naming rules).
   It starts from the transcript's speakers; renaming a speaker relabels
   their dialogue lines (owner decision). Every AI draft gets the cast, and
   the zip has a `characters.txt`.
   Cast cards (Dec 2026): a picture of each person (3 to pick from; click
   to play that moment), line counts, and **merge** ("Same person as…",
   or type a name another card already has and confirm). Merged people's
   lines move to the one card. The Library's old "Detect speakers" (a
   pause-based guess that counted stretches of speech as speakers, e.g.
   "29 speakers" for a 3-person clip, and overwrote Transcribe's labels)
   is retired: the Library shows Transcribe's real count and a Cast button.
   After a cast change, descriptions written before it are listed for
   review: a fresh draft side by side, and the writer picks "Use new" or
   "Keep as written". Nothing is replaced without a click.
8b. ✅ **Approvals before AI drafting** (owner rule, to keep generative
   cost under control). AI drafting is locked until (1) the cast is
   approved and (2) the dialogue script is approved **if** the
   transcript's confidence is below the threshold (80% overall; lines
   under 60% are flagged "check this line"). Confidence comes from
   Whisper per line (word certainty × speech certainty); a line a person
   corrects counts as checked. Changing the cast withdraws its approval.
   Thresholds live in `shared/review.ts` (owner can change them).
9. **new** Evaluate one alternative that takes whole video natively (e.g.
   Gemini) on two or three real clips, side by side with frames-to-GPT.
   Decide on evidence, not on a vendor page.
   🟡 Built Dec 5, 2026, not yet run: `server/services/describers/gemini-video.ts`
   (plain REST calls, no new library; Google's current Interactions API,
   checked against its docs the same day; uploads once, asks per gap;
   whole-film, ±20 s window and "agentic" variants; requests not stored by
   Google; text kept exactly as written; failed or cut-short answers are
   errors, never drafts).
   🟡 First 5-cue run Dec 5, 2026 (`golden/results/2026-12-05-03-07-*`,
   $0.40): the ±20 s window variant drafted 5/5 at $4.10 per programme
   hour (about Opus's cost) and caught motion stills missed; whole-film
   variants cost about 3× more per hour and lost 3 drafts to Google
   "high demand" (HTTP 503) errors. Too few cues to decide.
   ⏳ Pending (owner, Dec 5): (a) automatic retry in the golden script when
   Gemini answers 503 "high demand" (wait and retry up to 3 times);
   (b) a full 52-gap run with Haiku, Opus and Gemini-window only, about
   $2 and 20–30 min, asked for before it starts. Model: Gemini 3.8 Flash (owner's choice; $0.75 / $3.75 per million
   tokens until Dec 31, 2026, then $1.50 / $7.50: revisit then). `npm run golden -- --models gemini` prices it first:
   about $5.50 whole film and $1.40 window for Elephants Dream. Not wired
   into the app. Owner has added `GEMINI_API_KEY` and allowed Google's hosts;
   next is the run.
   📋 Plan (agreed 2026-12-05):
   - **Owner decisions first:** a Gemini API key (Google AI Studio free
     tier is fine for Elephants Dream, but free-tier input may be used by
     Google to improve its products, so client footage goes through a
     paid key only); which Gemini model (check the live pricing page
     together, online figures conflict); allowing Google's Gemini API host
     in this environment's network list.
   - **Build:** a Gemini describer next to the Claude and OpenAI ones in
     `server/services/describers/`. Uploads the clip once (Files API),
     then asks for each gap by timestamp, with the same Netflix v2.5
     rules, cast list and speaking-rate constant. Text is kept exactly
     as the model wrote it.
   - **Two variants:** (A) whole film in view for every gap (best sense
     of who is who, dearer); (B) a trimmed window of about ±20 s around
     each gap (Gemini can clip by start/end offset; cheaper).
   - **Score:** `npm run golden -- --models gemini` (dry run shows the
     cost first). Elephants Dream plus 2–3 of the owner's professional
     clips; side-by-side report of Gemini vs Claude Haiku vs Claude Opus
     on fit, Netflix style, character naming and cost per minute.
   - **Decide:** wire Gemini into the app only if it wins.
   - **Blocked on:** the first golden run. S3 checked healthy Dec 5 (write,
     presigned read, anonymous read refused). The Claude key never reaches
     cloud sessions under the name `ANTHROPIC_API_KEY` (the platform keeps
     `ANTHROPIC_*` for itself); the app now also reads
     `AIAD_ANTHROPIC_API_KEY`.
10. **new** A small "golden set": 3–5 short clips you have described
    professionally. Public starting point found: a timed audio description
    of the open Blender film *Elephants Dream* (description CC BY 4.0, film
    CC BY 2.5) by WebVTT co-author Silvia Pfeiffer, and the W3C WAI
    "Perspectives" sample description track (licence to check). Research
    datasets (MAD, CMD-AD, LSMDC) use commercial films, so not for us. Every model or prompt change is scored against them
    before it ships. This is how quality stops being a matter of opinion.
    🟡 Groundwork done: Elephants Dream reference is in `golden/` (52
    description gaps, titles and credits skipped) and `npm run golden`
    scores Haiku and Opus drafts for fit, Netflix style, word overlap and
    (optional `--judge`) a 1–5 rating. Dry run by default; a full run is
    about $1.28. Still to come: the first real run (needs the new
    `ANTHROPIC_API_KEY`), and 2–4 of your professional clips.
11. ✅ "Download project" button: one zip per AD project with
    everything useful — `.ad.srt`, `.full.srt`, the script as JSON (times
    in milliseconds, for re-opening later), a readable descriptive
    transcript and a README with a quick count. Still to come: the
    rendered description audio and mixed track (Phase 3). No cloud cost
    and no new credentials; built from the saved script. Uses Node's
    built-in compression, so no new library.
12. ✅ "Children's content" switch per project, in the editor header. When
    on, strong language in a description is an error (and fails the
    check), and AI drafts are written with children's-content wording.
13. ✅ The professional rule set now shows in the editor's check, next to
    the Netflix results: subjective wording, repeating the dialogue,
    passive voice, strong language, very short gaps. Timing and present
    tense are left to the Netflix check so nothing is reported twice.
    Fixed on the way: "subjective" matched inside words ("lawful") and
    was an error; "repeats the dialogue" fired on any three common words
    ("at the door"). Both are now whole-word warnings, four words minimum.

### Phase 2 — Close the security gap (unchanged)

14. ✅ Audit S3 writes, remove public-read, presigned URLs only. (Dec 5,
    2026) The old `/api/upload` route uploaded with `public-read` and stored
    a permanent public address; removed (nothing called it). Uploads store
    only the file's key; the editor gets a fresh private link each time it
    loads (6 hours, so seeking keeps working through a session; stored
    one-hour links used to break playback after an hour). Request log no
    longer writes response bodies. Guard tests fail if a public ACL or SDK
    v2 comes back. Checked on the real bucket: private read works, public
    read refused (403). The app's AWS key cannot read bucket settings
    (good: least privilege), so **owner to confirm in the AWS console**
    that Block Public Access is on for the bucket.
15. ✅ Drop `aws-sdk` v2 (removed with the route above; 26 packages fewer).
    The S3 client now falls back to the SDK's default credentials (an IAM
    role when hosted on AWS) when no keys are set.
15b. ✅ **new** Sign-in (Dec 5, 2026; owner plus a few invited testers, no
    public sign-up). Every /api route and the /uploads and /thumbnails
    folders need a session; passwords stored only as scrypt hashes (Node's
    built-in, no new library); session cookie httpOnly, SameSite=Lax,
    Secure in production; new session id on sign-in; 5 failed attempts per
    address or name lock sign-in for 15 minutes; an unknown name takes as
    long as a wrong password. The owner's account comes from
    `AIAD_OWNER_USERNAME` / `AIAD_OWNER_PASSWORD` (12+ characters) at
    start-up. Testers get accounts with `npm run user:add -- <name>` (prints
    a generated password once; `--reset` for a new one). Sessions are kept
    in Postgres (`user_sessions`) when there is a database, so sign-ins
    survive restarts (`SESSION_SECRET`, 32+ characters, required in
    production). Also fixed: the OCR thumbnail route accepted `..` in its
    path (could read any server file). 7 tests, plus a real browser run.
16. ✅ Wire storage to Postgres. Done: `DbStorage` (same behaviour as the
    in-memory store), migrations in `migrations/` applied at every start-up,
    sessions in Postgres, `npm run user:add`. A project's script lines are
    deleted with it; building a script twice at once makes one copy (row
    lock). Production refuses to start without `DATABASE_URL`; development
    without it still uses memory. Tests: 8 against a real Postgres
    (`TEST_DATABASE_URL`, skipped when unset) plus a restart check (still
    signed in, project list intact). Changing the schema later: edit
    `shared/schema.ts`, run `npx drizzle-kit generate`, commit the new file
    in `migrations/`. Database: Neon free tier, project `little-term-18612552`
    ("my-first-project", branch `production`, AWS Ohio `us-east-2`, same
    region as the app). Code uses plain `pg`, so moving to Amazon RDS later
    is a `DATABASE_URL` change only. Production settings live in AWS Secrets
    Manager, Ohio, secret `aiaudiodescriber/production` (keys
    `DATABASE_URL` = pooled Neon string, plus the owner/session settings);
    rotation off (rotate by resetting the password in Neon). The test IAM
    user `aiaudiodescriber-app` cannot read it, by design; the hosting role
    gets read access to that one secret only. Local copies: `.env.local`
    and `.neon` (from `neon init`, git-ignored). Cloud sessions cannot reach
    the Neon database (Postgres traffic does not pass the web proxy), so
    tests here use a throwaway local Postgres.
16b. ✅ **new** Hardening (Step F, Dec 5, 2026).
    - Browser security headers (Helmet). In production, a content policy:
      code, styles and pictures only from the app, media only from the app or
      the private bucket, no framing by other sites, HTTPS-only for a year.
      Checked in a real browser on the production build: page works, nothing
      blocked.
    - Server failures reach users as a plain message plus a short reference;
      the real error goes to the server log under that reference (on in
      production; `AIAD_SHOW_ERRORS=1` shows details while testing). Unknown
      `/api` addresses answer 404 instead of the web page. Errors no longer
      crash-rethrow.
    - Uploads: media identified from its first bytes (MP4, MOV, AVI, MP3, WAV,
      OGG, M4A), not the name or the browser's type; scripts must be plain
      UTF-8 text, 5 MB at most; one upload handler with size/count limits on
      all four upload routes. **Fixed a real hole:** saved file names were
      built from the sender's file name, so a crafted name like
      `../../server/x` could write outside the uploads folder; names are now
      cleaned. The stored type is the detected one.
    - The page's own file check used made-up types (`video/mov`,
      `audio/mp3`) and so refused real MOV and MP3 files; now uses the types
      browsers report. Removed a leftover Replit banner script that loaded on
      every page from replit.com. Removed a duplicate, unreachable
      upload-script route.
    - Library updates within their version lines: 74 audit warnings (3
      critical) down to 32 (none critical). Then (owner approved) `drizzle-orm`
      0.39 to 0.45.4 and `drizzle-kit` 0.31 (fixes SQL injection through
      table/column names): migrations unchanged, all tests and the restart
      check pass; `drizzle-zod` stays on 0.7 because 0.8 needs zod 4. Still
      pending (majors, ask first): `zod` and `openai`
      majors (memory exhaustion on huge inputs), `tar` (install-time only),
      and `sharp` via the voice model (image handling we do not feed untrusted
      images to; no fix published yet).
    - 39 tests (`server/__tests__/security.test.ts`).
16c. ✅ **new** Hosting on AWS ECS Express Mode, Ohio. **Live Dec 5, 2026**
    (service `aiaudiodescriber`, address printed by `deploy/aws/status.sh`).
    First launch needed AWS's service-linked roles, which new accounts lack;
    `setup.sh` now creates them. App Runner closed to new
    customers in April 2026; Express Mode is its successor (no charge of its
    own; it sets up the load balancer, HTTPS address, health checks and scaling).
    One copy, 1 vCPU / 2 GB, ARM; ~$60/month always on, ~$25 if paused
    between test sessions. Owner guide: `docs/deploy-aws.md`; CloudShell
    scripts in `deploy/aws/`; image built by CodeBuild from GitHub
    (`Dockerfile`, `buildspec.yml`) with the voice model baked in.
    - **Fixed before launch:** uploads stayed on the server's disk only (S3
      key recorded, nothing uploaded) and would vanish on every deploy. Now
      `server/services/media-store.ts`: S3 is the real copy, the disk a working
      copy fetched back when missing; in production a failed S3 copy fails the
      upload. Deleting a project deletes its S3 object. Checked end to end on
      the real bucket.
    - The built server no longer loads Vite (a development tool) at start;
      `/ping` health check; production install skips the 400 MB GPU download.
    - Speaker thumbnails also kept in S3 (`thumbnails/<name>`), refilled on
      demand by `/thumbnails/:name`, deleted with the project; checked on the
      real bucket. Also fixed: AI suggestions looked for these pictures at
      `thumbnails/thumbnails/…` and so never found them.
    - Follow-ups: custom domain (done, 16g); OCR frames (`ocr/<id>/`) are still disk-only
      (regenerated by re-running text detection).
16d. ✅ **new** Testers page (Dec 5, 2026), owner only (the owner is
    `AIAD_OWNER_USERNAME`; no database change). Add a tester (the app makes the
    password and shows it once; only its hash is stored), give one a new
    password, or remove one; both sign that person out everywhere. The
    owner's own account can't be changed there. 9 tests, plus a browser check.
    Also on that page, owner only: **change your password** (needs the
    current one; wrong guesses limited like sign-in; signs out your other
    devices). Testers get new passwords from the owner instead. Follow-up
    done in 16f: projects private to each tester.
16e. ✅ **new** Automatic releases (Dec 5, 2026; owner chose "main, via
    Merge"). A push to `main` (a merged pull request) starts the CodeBuild
    build, which then switches the live service over (`deploy/aws/rollout.sh`).
    Claude works on its own branch; the owner's Merge click is the release.
    The build role may only update ECS services, pass the app's two roles,
    and read the app's log group.
16f. ✅ **new** Private projects (Dec 5, 2026; owner's choices: old projects
    are the owner's; the owner sees everyone's, labelled "By <name>"; a
    removed tester's projects move to the owner; only the owner changes the
    shared Settings). New column `files.owner_id` (migration
    `0001_project_owners`, applied by the app at start; null = the owner's).
    One gatekeeper (`server/auth/project-access.ts`) sits in front of every
    `/api` route that names a project, in the path or as `fileId` in the
    body or query, plus speaker thumbnails and `/uploads`; someone else's
    project answers "not found". The test reads the route list from the app
    itself, so a route added later is covered. Not built yet: sharing one
    project between testers; a "give this project to…" button.
16g. ✅ **new** Custom domain kit (Dec 5, 2026; owner chose to buy a new
    domain and use a sub-name such as `app.<domain>`). `deploy/aws/
    custom-domain.sh <name>`: free ACM certificate (DNS-validated), added to
    the Express Mode load balancer's HTTPS listener, and the name added to
    the app's listener rule (AWS's documented steps for Express Mode). The
    name is kept in Parameter Store (`/aiaudiodescriber/custom-domain`,
    plain text) and every release re-checks it is attached. The app itself
    needed no change (it never checks its own host name). Live at
    https://app.narratecue.com (domain bought at Cloudflare; DNS only).
17. ✅ Lifecycle rule on the bucket (Step E, Dec 5, 2026; owner chose 90 days).
    `deploy/aws/media-retention.sh`: `uploads/` and `thumbnails/` deleted 90
    days after upload; old versions after 1 day; unfinished uploads after 7.
    Counted from upload, not last edit; projects, transcripts and scripts
    stay in the database. The app shows it: a warning on the library card
    and under the editor's player in the last 7 days, then "Video removed"
    (no playback link is offered). One setting, `MEDIA_RETENTION` in
    `shared/constants.ts`, matched by the script's default.
18. **done** Replace `whisper-1` before its shutdown date (26 Feb 2027):
    the library's Transcribe step now uses **Amazon Transcribe** (automatic
    language detection, speaker labels, word timings to 0.01 s, private
    bucket read via the app's role). It also replaces a placeholder: before
    this, that step saved four made-up lines. OpenAI's `gpt-transcribe` was
    tested and rejected (no timestamps). Lines split at speaker changes and
    pauses (`TRANSCRIPT_SPLIT` in `shared/amazon-transcribe.ts`). whisper-1
    remains only as the laptop fallback without a bucket, and in the older
    `/api/transcribe/whisper` route. Still to do: re-test gap detection on
    the new timings with a golden run (ask first).
19. **new** Saved deliverables in the cloud: every export and project zip is
    also stored in the existing S3 bucket under the project's folder, private,
    with a "Deliverables" list in the app and short-lived download links.
    Uses the bucket already paid for (SRTs and scripts are kilobytes; cost is
    effectively nothing next to the media). Comes after items 14–17 so no
    client work goes into the bucket before public-read is removed.

### Phase 3 — Voice and mix (unchanged scope, sharper spec)

20. `services/tts.ts`, provider-agnostic: every voice option takes the
    same input (text, voice, gap length) and returns the same thing (a WAV
    plus its measured length). The writer picks the voice engine per
    project. Three engines, plus one for automated tests:
    - **Free scratch voice: Kokoro** (open model, Apache 2.0 licence,
      runs on our own server, no account, no per-use cost). The default
      while testing, and good enough for a guide track or a client
      preview. First use downloads the model once (a few hundred MB).
      Piper is the lighter fallback if Kokoro is too slow on the host;
      check its licence first (sources disagree, the current repo says GPL).
    - **ElevenLabs** for delivery. Use the "with timestamps" call so the
      app gets an exact spoken length back. Key added through the secure
      credential form, never in code. Voice list read from your account.
    - **Booth recording**: upload a WAV per line; it is treated exactly
      like a rendered line (the brief's rule), so mix and export do not
      care where it came from.
    - **Silent test voice**: silence of the estimated length, so tests
      never call a paid service.
    Overrun handling: measure what came back; if it overruns, re-render
    once a little faster (within ~0.9–1.15× so it stays natural), else
    report "over by 0.4 s, cut about 6 characters" to the editor. Text is
    never changed by the app.
    Cost guards: renders are cached by text + voice + engine + speed, so
    re-exporting or re-rendering an unchanged line never pays twice; before
    a paid batch render the app shows the character count and an estimated
    cost from a rate in config, and asks. (Check the live ElevenLabs API
    price before setting that rate; published figures disagree.)
    Optional extra: a "preview" button that reads a line with the browser's
    built-in voice. Instant and free, but it cannot make a file, so it is a
    listening aid only.
21. Overrun warnings in the editor.
22. `services/mix.ts`: **the owner's hand-mix chain, rebuilt in ffmpeg**
    (spec from the owner, Dec 5, 2026; every stage exists in the ffmpeg we
    ship: `stereotools`, `equalizer`/`highpass`, `acompressor`, `deesser`,
    `sidechaincompress`, `loudnorm`, `alimiter`):
    - **Sources:** mono or stereo only (proxies almost never carry 5.1+).
      The whole programme is ducked, not one channel.
    - **Programme:** a touch of mid/side processing to open space in the
      middle for the voice.
    - **AD voice bus:** sits dead centre. EQ for a warm, close, "storyteller"
      sound; high-pass and plosive control; de-esser; compression so it
      holds one steady level through the whole programme.
    - **Ducking by side-chain compression** keyed from the voice bus, on the
      programme and on music & effects when they come as separate tracks,
      so the voice is always clean. Owner's settings: threshold −24 dB,
      ratio under 3:1, attack 33 ms, release 999 ms. (ffmpeg takes the
      threshold as a linear level: −24 dB = 0.063.) This replaces the
      fixed −6 to −12 dB dip; depth now follows how loud the voice is.
    - **Clip fades, only when needed** (owner, Dec 5): a 33 ms fade (about
      one frame) on a voice clip's start or end only if that edge is harsh
      (loud right at the cut); otherwise bypassed.
    - **Master bus:** programme + voice into a final bus for a loudness
      pass and limiter, so the bounce meets delivery levels (−23 LUFS
      integrated / −1 dBTP by default; per-client targets later).
    - **Gain staging** (found while testing): programme and voice are
      brought to a working level (−18 LUFS) before the duck, so the −24 dB
      threshold means the same on every programme. Without it a quiet film
      got a quiet voice that barely ducked (0.5 dB in a test).
    🟡 Engine built Dec 5, 2026: `server/services/mix.ts`, settings in
    `server/config/mix.ts`, 7 tests (owner's duck settings, harsh-edge
    fades, stems aligned at 48 kHz/24-bit, ducking depth, delivery
    loudness, mono, more than 2 channels refused). `npm run golden:render`
    uses it. On Elephants Dream: about 7 dB of duck under the voice, final
    mix −22.7 LUFS. Next: tune EQ/de-esser by ear; wire into the app with
    the Review page (UI step 2).
23. Export: described track as WAV matching the source channel layout
    (48 kHz/24-bit), plus WAV-and-marker list for Pro Tools.
24. **new** Export WebVTT description track (`kind="descriptions"`) — nearly
    free from the script data; satisfies WCAG technique H96 for web clients.

**Overrun flow** (owner, Dec 5, 2026), when a line is too long for its gap:
1. The app suggests a rewrite that fits (the "Shorter" step). The writer
   accepts or edits it; text is never changed without the writer
   (CLAUDE.md rule).
2. If the suggestion is still too long, the app says so and offers a
   second, tighter rewrite (or the writer edits by hand).
3. If the line is then only slightly long, the voice is time-compressed
   (sped up without changing pitch) within the natural-sounding limit
   already used by Listen. Past that limit the line stays flagged; the mix
   never drops or cuts a line silently.

**Stop here and run one real paid job end to end** (the brief's rule).

### Phase 4 — Make it usable on real jobs

25. Batch processing.
26. Per-client voice and terminology presets.
27. Descriptive-transcript export.
28. **new** Extended AD: when a needed description cannot fit any gap, mark it
    "extended" and produce a version that pauses the picture (exported as a
    timed pause list plus audio, or a re-rendered video). Essential for
    lectures and talking-head institutional content.
29. **new** Spanish: UNE 153020 rules alongside the Netflix ones, and a
    measured Spanish speaking rate (the 15 cps constant is English).
30. **new** "AI-assisted, human-reviewed" sign-off recorded per programme,
    shown on exports. Users and procurement both ask for this.

35. **new** (owner idea, Dec 5) **Content research brief.** On ingest, once
    the original is transcribed, and only when the user gave no original
    SRT or transcript: search the web for the title and write a short brief
    (premise, characters and how to tell them apart, setting, tone, names'
    spellings) that the describers read alongside the frames, much like
    the Cast window does today. Every source is cited in the brief, and the
    writer sees and can edit it before drafting (approvals rule, item 8b).
    Things to know first: IMDb has no free public API and forbids scraping
    (its official data is a paid AWS Data Exchange feed); TMDB's API is free
    only for non-commercial use, commercial use needs a written agreement;
    OMDb has a small free tier (1,000 calls a day) built on IMDb ids;
    Wikipedia and Wikidata are free (CC BY-SA, cite them).
    **Owner decision (Dec 5): Wikipedia and TMDB.** TMDB is free for
    testing (non-commercial); before paying clients use it, a commercial
    licence is needed (one secondary source says $149/month under $1M
    revenue; get the real quote from TMDB). **Per-project "OK to research"
    switch** (owner, Dec 5), off by default, so unreleased client work is
    never searched or sent out.
36. **new** (owner idea, Dec 5) **Consolidation pass** for beta tests that
    draft with several models: one more model call reads every version of
    a line (and the brief, cast and Netflix rules) and writes a final line
    that keeps the best observations, still within the gap's character
    limit. **It writes to the timing** (owner, Dec 5): each final line is
    sized to its gap, as a word and character budget from the one
    speaking-rate constant, so it fits before any speed-up. The source versions stay on record next to the final line and
    the writer approves it; nothing is rewritten silently. Score it in the
    golden set as one more "model" to see whether it beats the best single
    model.

### Phase 5 — Captions and localization (from VideoTranscriptPro + TranslationPro)

**Spanish plan (Dec 5, agent job 7, `docs/marketing/2026-12-05-07b-*`):**
default **es-419** (neutral Latin American); a second **es-US** writing
profile for US projects (US units, local terms, English names said
naturally). Both get rows in the one per-language rate table in
`shared/constants.ts`; start at about 150 words a minute as a draft
warning, then measure the real rendered voice. Netflix and Apple already
list Latin American Spanish AD on titles; no rule forces one tag, so the
writer matches the programme's Spanish and confirms the tag with the
buyer. Audition voices with Spanish-speaking blind and low-vision
reviewers before promising synthetic narration.

Owner's idea (Dec 5, 2026). The "Replit project ideas review" chat ranked a
**merged transcriber + translation workbench** as the strongest of four old
Replit projects. This app already does the hard half: private media,
Amazon Transcribe with speakers, timed scripts, review and approvals. Below
is what to take from the two old projects, with what each one taught.
Their code was Flask/Python (transcriber) and React/TypeScript
(TranslationPro). **Rebuild the ideas here; don't copy the code.** Both had
gaps: TranslationPro's translation-memory "match rate" was hard-coded to
85%, and the transcriber zip held a live AWS key and real client
transcripts (that chat's advice: rotate the key).

Why it fits: AD is localized too. Netflix and broadcasters order AD in
several languages, and translating an approved AD script (then timing and
voicing it per language) is a known, paid workflow. The same pipeline also
gives captions and subtitles almost for free.

37. **new** **Caption and subtitle export** from the transcript we already
    hold: SRT, WebVTT, and TTML/IMSC 1.1 (what Netflix takes for timed
    text). Line length and reading speed checked per the caption rules,
    next to the AD rules. *From the transcriber (SRT/VTT/TXT output).*
38. **new** **More importers**, on the timecode reader built Dec 5 (Premiere
    .txt, SRT): WebVTT, TTML, SBV, ASS, and a Word/Excel script table
    (time · speaker · text). *From TranslationPro's file parsers (it read
    SRT, VTT, ASS, TTML, SBV, DOCX, XLSX, PPTX, RTF, ODT).*
39. **new** **Translate the AD script.** Pick a target language; each
    approved description gets a translated draft (AI, with the cast,
    glossary and the description's timing), then human review line by
    line, with statuses *draft → translated → reviewed → approved*. Each
    language gets its own timing check and voice. **Owner decided (Dec 5, 2026):**
    the "ONE speaking-rate constant" rule (CLAUDE.md) stays for English;
    other languages get their own rates (Spanish runs longer) in ONE
    table in `shared/constants.ts`, keyed by language. Still one place,
    never a rate typed anywhere else. Ties in with item 29
    (Spanish, UNE 153020). *From TranslationPro: segment-by-segment
    editing with AI suggestions, review statuses.*
40. **new** **Translation memory and glossary, done properly.** Every
    approved line pair is saved. A new line that is close to an old one
    offers the old translation with a *real* similarity score (fuzzy
    matching, e.g. edit distance on normalised text), never a made-up
    one. The glossary per client or series keeps names and places the
    same in every language. *TranslationPro's idea; its matching was
    faked.* This also helps English AD on a series, by reusing approved
    descriptions of recurring shots and characters.
41. **new** **Roles and review**: writer, reviewer, approver per project,
    with a comment thread on each line and a "who approved what" record.
    It extends today's approvals (item 8b) and the sign-off (item 30).
    *From TranslationPro's user roles and review statuses.*
42. **new** **Job manager and batch**: queue several files, see each job's
    stage (upload → transcribe → draft → voice → mix → export) with
    progress, retry a failed step, and get an e-mail when a batch is done.
    Long jobs should move off the web server onto a queue (SQS plus a
    worker) so a release or a time-out never cuts them off. Replaces
    item 25. *From the transcriber's job manager (live status, filters,
    6-stage pipeline).*
43. **new** **Integrity checks** after transcription and import: does the
    transcript cover the whole programme? Flag long stretches with speech
    but no lines, cues outside the video, and overlaps. *From the
    transcriber's duration/integrity checker.*
44. **new** **Speech isolation** (Demucs, free and open-source) as an
    option before transcription on music-heavy programmes. It also gives
    separate dialogue and music stems, so the AD mix can duck music
    without touching dialogue. Costs CPU time (minutes per programme);
    try on the golden set first. *From the transcriber's audio
    enhancement.*
    **Owner's idea (Dec 7, 2026):** also feed the dialogue stem to the
    caption drift check (Update 86) when the speech detector hears too
    little (music under the dialogue). Update 86 ships the light step
    first: Silero VAD (a 2 MB speech detector, about 3 s per 5 minutes)
    with ffmpeg's silence finder as fallback. Test the stem on Tears of
    Steel, the demo where both detectors hear least.
45. **new** **Transcript clean-up suggestions** (punctuation, casing,
    filler words) shown as suggestions the writer accepts, **never
    applied silently** (CLAUDE.md rule). *From the transcriber's GPT
    refinement pass, which rewrote text directly.*
46. **new** **Import from cloud folders**: SharePoint/OneDrive (Microsoft
    Graph), Google Drive and an S3 folder, so a client can point at a
    folder instead of uploading by hand. Read-only access, files copied
    into the private bucket. *From the transcriber's SharePoint and S3
    browsers.*

Not taken: Replit sign-in, SQLite, local `large-v3` Whisper on CPU (slow;
Amazon Transcribe is cheaper per hour of work), MediaMakerDash and
DrawSound (different products).

Suggested order, after the voice-and-mix work (Phase 3): **37 → 38 → 43**
(cheap, makes the app useful for captioning work right away), then
**39 + 40** (translation with memory, the paid differentiator), then
**41, 42, 46** as real clients arrive.

### Showcase — a demo that wows people who are not localization experts

Owner's idea (Dec 5, 2026). Best built after Phase 3 (real voice and mix),
but a first cut can use the free Kokoro voice from Phase 1.5.

31. **new** A polished UI pass across the app (the editor first), so it
    looks like a product, not a prototype.
32. **new** Demo library: 3–4 short clips, each with a finished AD version
    made by the app. **Rights:** use only clips we may publicly show with an
    added voice track. Blender's open movies are the obvious candidates
    (Spring: CC BY 4.0; Sintel, Tears of Steel: CC BY 3.0), credit kept.
    Caution: the Tears of Steel *soundtrack* is CC BY-ND (no derivatives),
    and mixing narration over it may count as a derivative. Check each
    film's music licence, or use a clip whose music allows it. Client work
    and your golden-set clips stay private unless the rights holder agrees.
33. **new** Side-by-side player: watch the original, then the described
    version, with a one-click A/B switch at the same moment, and the
    description text appearing on screen as it is spoken.
34. **new** Guided walkthrough built into the demo, pre-made for each clip:
    "Next" steps through upload → transcript → gaps found → what the AI
    sees (the actual frames) → draft → timing check → voice → final mix,
    each with a one-paragraph plain-language explanation of what is
    happening and why it matters for blind and low-vision viewers. Every
    step is pre-computed, so the demo costs nothing to run and never fails
    live in front of an audience.
35. **new** (owner's idea, Dec 6, 2026) **Explainer captions on the demo
    video:** when the showcase clip plays its Auto version, short on-screen
    cards explain what the app just did and why it matters, like a slide
    deck living inside the video: "Found 14 gaps between lines of
    dialogue", "The AI looked at these 3 frames", "This line was too long,
    so it was flagged", "Voiced and mixed to YouTube loudness", plus the
    selling points (minutes instead of days, cost per programme, Netflix
    style rules). Built as a timed WebVTT/JSON "story track" from the Auto
    job's own results, shown as a switchable overlay in the player (never
    burned into client exports), and optionally rendered into a shareable
    MP4 for social posts. Cautions: the cards must not cover the picture
    the descriptions talk about (a side band, or only during pauses), must
    not be spoken over the AD (blind viewers hear the AD, not the cards),
    and the overlay needs a screen-reader text version. Pairs with item 34
    (guided walkthrough) and Auto below.

### Sales — from first visit to paying studio (planned Dec 5, 2026)

A **sell chain**, each step measurable:

1. **Landing page** (public, separate from the app): the problem in one
   line; the deadlines that create demand (ADA Title II: Apr 26, 2027 and
   Apr 26, 2028; FCC: 87.5 described hours a quarter, more markets Jan 1,
   2027); the 7-minute narrated demo; a short "how it works"; price to
   test; trust (human approves every line, private storage, no training on
   client media).
2. **Calls to action**, in order of commitment: *Watch the demo* → *Get
   the deadline checklist* (email capture) → *Request a demo* (calendar
   booking) → *Start a pilot* → *Subscribe*.
3. **Nurture:** 3–5 emails after the checklist (deadlines, a before/after
   clip, a case study once there is one, pilot offer).
4. **Pilot → paid:** the 3-week pilot and scorecard from the deck; then a
   studio plan ($2–4 per source minute) or a freelancer plan ($29–49 a
   month).
5. **Billing:** Stripe Checkout and customer portal when the first paid
   customer is ready (not before).

**A sales agent** (a second OpenAI agent, like the marketing one, with the
same limits: no client media, no keys, no emails sent by itself):
- chats with visitors on the landing page (answers from an approved FAQ,
  books demos, hands off to the founder);
- drafts customer-service replies for the founder to approve;
- works with the marketing agent on sales emails and the nurture sequence;
- keeps a simple lead list (name, company, stage, next step) the founder
  owns.

**Also worth planning:** a one-page "AD deadline checklist" PDF as the
email magnet; a pricing page; a short security and privacy page (buyers
in government ask first); case-study template after the first pilot;
consistent UTM links so we know which channel works; LinkedIn posts from
the founder profile drafts (job 8).

**Soft launch for beta testers (owner's idea, Dec 6, 2026).** Can start
now, in parallel with the app work, and mostly outside Claude's usage: an
OpenAI agent job (marketing drafts only, under the CLAUDE.md limits) plans
and drafts it, Claude reviews, the owner publishes.
- A one-page beta landing page: what it does in one line, the 7-minute
  demo (or the Auto demo clip with its explainer cards, Showcase item 35),
  who it is for, "Join the beta" form (name, email, role, what they
  describe), privacy line. Hosted free (a static page on the app's domain
  or a free page builder); form answers go to a sheet the owner owns.
- A sign-up flow that respects consent: double opt-in, an unsubscribe
  link, no testers' data ever given to the agent (it drafts the copy, it
  never sees the leads).
- LinkedIn soft-launch kit from the owner's personal profile: 3 posts
  (the problem and the deadlines; a 60-second before/after clip; "looking
  for 10 beta testers"), plus a short DM template for people the owner
  knows in post-production, accessibility and universities (ties in with
  the college volunteers decision).
- What beta testers get: free access during the beta, the demo projects,
  a 15-minute call, a short feedback form; what we measure: sign-ups,
  activation (first Auto run), feedback answered.
- Needs from the owner: the domain and where the page lives, which email
  tool (free tier), and the go-ahead on the beta promise (free period,
  limits).

### Business playbooks: the employer pitch, and going solo (planned Dec 5, 2026)

**Context.** The owner works at the caption company and will present NarrateCue to its leadership with deck v3 (`docs/marketing/deck/narratecue-partner-deck-v3.pdf`). The private client-list analysis is used **only** for that pitch. ROI model: the private ROI model (Drive, Sales) (agent draft, reviewed). Nothing here is legal advice.

#### Step 0, before either playbook: protect the ownership question
1. **Read your employment paperwork** (offer letter, handbook, any "inventions" or "confidentiality" agreement). Look for clauses that give the company what you create. Some reach work done on your own time if it relates to the company's business.
2. **Book one hour with an employment/IP lawyer** before the pitch. Bring the paperwork and the lawyer questions from the ROI file. Ask: "Do I own NarrateCue today, and what must I avoid saying or signing in the meeting?"
3. **Keep a clean record**, gathered now: NarrateCue was built on your own time, devices and accounts (your own GitHub, AWS and Neon). The commit history is dated evidence. Don't use company equipment, files or paid time for NarrateCue from here on.
4. **In the meeting, don't sign or agree to anything about ownership on the spot.** "Let me put that in writing and come back to you" is enough.

#### Playbook A: the company likes it
**Goal:** a paid pilot now, then a deal that pays you for the software and for the post-production, based on measured results.

1. **Pitch** (30 minutes): deck v3 → a live demo of the full chain → ask for the 30-day paid pilot (the slide-12 decision card).
2. **Pilot (30 days):** run real client work through the chain. A staff writer reviews, and you (the localization team) mix and deliver. Log what the ROI file's pilot plan lists: writer minutes per finished minute, mix minutes per program (with program length), software cost per minute, and client acceptance. This turns the assumptions into facts.
3. **Deal options, in the owner's order (decided Dec 5, 2026: a great raise and job security first, a contract second):**
   - **First ask: a raise plus security, in writing.**
     - A raise sized to the value you bring. In the base case, AD adds about $31k of profit a year at the suggested prices (deck slide 11), and a $10–15k raise still leaves the company a strong return.
     - Plus a bonus tied to AD gross profit (e.g. 10%).
     - A new title and written role (e.g. "Audio Description Lead"), and a written agreement with notice and severance terms.
     - **Say how ownership is handled.** Either the company gets a license while you keep the software, or the raise and bonus are stated as payment for assigning it. Never leave this unspoken.
   - **If ownership turns out to be shared or uncertain** (decided with the lawyer), the strongest version of the first ask is a **paid transfer**: you confirm the company's rights in exchange for the raise, title, bonus and severance, all signed together. Your leverage is then your know-how and the measured results, not the code.
   - **Second: a contract alongside the job.** If the raise is small, add a non-exclusive license (e.g. $0.60–1.00 per finished minute, $250–500 per month, or 12–20% of AD revenue) and/or a post-production contract (e.g. $15 per program). In the model this gives the company about 28–38% ROI on those payments.
   - **Option "pay as it earns" (owner's idea, Dec 6, 2026; to price and decide before the pitch).** NarrateCue stays the owner's independent app; the company uses it with little risk:
     - **Access at cost:** the company pays only what each job costs to run (AI, voice, storage, hosting), passed through monthly, about $0.20–0.50 per finished minute plus about $50–100 a month of hosting (to confirm with a timed Auto run). No licence fee up front.
     - **A small commission to the owner, separate from salary:** for example 5–10% of the AD revenue the company actually collects, or $0.25–0.50 per billed minute. Nothing is owed when nothing sells. In the ROI base case (about $23k of AD sales in year one) 8% is about $1,900; it grows with volume, which is the point. Paid as a vendor or contractor fee, not payroll.
     - **A small seed for development:** for example $10–25k, in one of three forms (the lawyer picks): prepaid usage credits (simplest, no ownership change), a development fee for features the company asks for (with a priority roadmap slot), or a SAFE (the company gets a small stake if NarrateCue later raises money).
     - **What the company gets for it:** a fixed low price for 12–24 months, first say on features, the owner's mixing on request, and a reference customer story. The licence stays **non-exclusive**.
     - **Why it lowers their risk:** no large fixed cost; they pay in step with sales; they can stop at the end of the term.
     - **Before offering it:** the lawyer confirms ownership (Step 0) and how to handle selling to your own employer (conflict-of-interest disclosure, written approval). Add one deck slide ("Pay as it earns") with the three numbers once chosen.
   - **Option "2-year developer contract" (owner's angle, Dec 7, 2026; lead with ownership):** the owner keeps NarrateCue and everything built on its pipeline. The company gets:
     - **A 2-year contract** in which the owner is the platform's developer and customer-support contact, and builds further tools for them on the same pipeline (subtitles, translation, dubbing, the localization DAW).
     - **A non-exclusive licence** (or the "pay as it earns" access above) at a fixed price for the term, plus first say on features.
     - **An ownership clause in the contract:** the company acknowledges the owner owns the platform and pre-existing work (listed), and gets a licence. Tools built for them during the term stay the owner's; their own deliverables are theirs.
     - **Why it sells:** one person who knows their workflow builds and supports it, so they avoid hiring a team or buying several tools. They pay in step with use, with a clear end date.
     - **The pitch is one package, aimed at a yes and never a dispute:** the owner stays in the job. The 2-year contract, a raise and development funding come together (figures in private Drive). A showcase shows how the pipeline could grow their business: AI agents for drafting, review and QC, faster turnaround, more languages, and marketing and sales support (demo films, outreach). It's a live demo and results only, never source code, prompts or how the timing engine works.
     - **Before offering it:** the lawyer weighs the facts that could weaken the ownership claim (private lawyer timeline) and drafts the acknowledgement clause. The conflict-of-interest disclosure comes before the pitch. Prices are in private Drive, not here.
   - **Last resort: sale of the software,** only with a lawyer, at a price that reflects the upside, ideally with a royalty.
   - Legal preparation: `docs/marketing/2026-12-05-015-*` (agent "lawyer" briefing, reviewed).
4. **Must-haves in any deal:** you keep the software (or are paid for it); the license is **non-exclusive**, so you can sell outside their client base; a clear end date and exit terms; who owns client deliverables; data and media handling; written in a contract, not a handshake.
5. **Walk-away line:** they ask you to hand over the software for free "because you're an employee". Pause, see the lawyer, and keep Playbook B ready.
6. **Their numbers to ask for** (aggregate only): how many caption accounts have prerecorded web or TV video, typical program lengths, and how much AD they already buy or turn away.

#### Playbook B: the company passes
**Goal:** launch independently within about 90 days, cleanly and without risk to your job.

1. **Get a written release before launching.** A short, friendly email: "Thanks for looking at NarrateCue. I'll keep developing it on my own time." Then a release the lawyer drafts, confirming the company claims no rights to it. **No release, no independent launch:** without it, a launch risks a dispute over ownership.
2. **Hard separation:**
   - Don't contact the company's clients or use its client list. Delete the private analysis.
   - No company time, equipment, media or brand.
   - Change the app's colours from the company's to NarrateCue's own palette (the CLAUDE.md brand rule changes then).
   - Check your paperwork for non-compete and non-solicit terms.
3. **Weeks 0–2, set up:** an LLC, a business bank account, terms of service and a privacy policy, a pricing page, and a business email on the narratecue.com domain. Apply for AWS Activate credits.
4. **Weeks 2–6, first customers** (from market research 013):
   - Offer a free 3-minute sample of the buyer's own video, and a **$100 pilot for 30 minutes**.
   - Software at about $3 per minute; $2.25 per minute for resellers (post houses).
   - Your mixing as an optional add-on, per program.
   - Aim: 10 samples and 3 paid pilots.
5. **Who to target (public sources only):**
   - Public bodies facing the **Apr 26, 2027** ADA Title II deadline: transit agencies, public universities, counties and cities. Their procurement portals list video and accessibility bids.
   - Independent post-production houses, as resellers.
   - Faith and lifestyle broadcasters found through public directories (e.g. the NRB member directory).
   - Streaming and FAST channel suppliers whose delivery lists ask for AD.
6. **Weeks 6–12, grow:**
   - Content around the deadline countdown (the home page band already does this).
   - LinkedIn posts with before/after clips.
   - Conferences: CSUN Assistive Technology (March) and NAB Show (April), just before the deadline.
   - A reseller program for post houses.
7. **Compete on what others don't do:** writer control line by line, a Netflix-guide check, the mix-ready package and stems, and the Spanish interface. Watch Synchrogen ($66 per seat per month + $1 per minute) and AI-only tools at $1–3 per minute.
8. **Keep the day job** until there are about 3 paying customers, or monthly revenue covers the gap. Decide the number in advance.

#### Playbook C: go independent without pitching (owner's idea, Dec 6, 2026; only if NarrateCue shows the success potential the owner expects)
- **Idea:** skip the CaptionLabs pitch altogether and build NarrateCue as the owner's own company.
- **Gate (hard):** a lawyer reviews the owner's employment terms first (private notes, not in this repository). Skipping the pitch doesn't remove the owner's obligations under those terms; the likely clean path is a signed written release or carve-out for NarrateCue, or waiting out the restrictions the lawyer identifies.
- **Until then:** keep building on own time, own devices and own accounts; no selling, no approaching buyers, no CaptionLabs clients or data; keep the evidence (Playbook B's separation rules apply).
- **Signals that would justify C over A:** measured results from timed Auto runs, outside interest (public-sector or post-house buyers via public channels), and a funding path (see "Funding the independent run").

#### Reused by both playbooks
The deck (generic, no company name or logo), the ROI model and the pilot plan. A version of the deck that doesn't mention a localization team is a small edit for Playbook B.

### Spec profiles beyond Netflix (planned Dec 5, 2026; research: docs/marketing/2026-12-05-018-task-18-ad-style-specs.md)
- **Three switches per project instead of one style:** *writing guide* (what to describe and how), *playback* (fit the gaps, pause the video for extended description, or a separate introduction) and *delivery* (what the client receives). The project saves the source and version of each, plus any client overrides.
- **Build first:** *Web & public sector* (WCAG 2.1 AA, for the ADA Title II clients) and *Education* (DCMP Description Key: diagrams, demonstrations, learner age). Both work with today's script and WebVTT exports.
- **Later, one destination at a time, each checked against a real delivery brief before it is labelled ready:** Prime Video, UK broadcast (Ofcom plus ITV/BBC/Channel 4 delivery), PBS Distribution / Canada (AMI, CRTC).
- **Spanish (Spain, Argentina):** together with script translation. UNE 153020 is a paid standard and AENOR restricts AI use: get permission before building on it, and never paste its text into prompts.
- **Rules:** our own wording for every rule; profile names are factual and never imply endorsement; final synthetic voice is "buyer approval required" by default. The Netflix guide stays the default reference (CLAUDE.md).
- **Owner decided (Dec 5, 2026):** Web & public sector and Education ship first; extended description (pausing the video) is offered in the pilot; Netflix stays the default, other profiles by choice per project.

### Screenplay ingest: use the shooting script to inform the AD (planned Dec 6, 2026, owner's request)
Test material: a 5-minute clip of a feature (burned-in timecode starts 10:35:53:04), its SRT (94 lines, 10:36:30–10:41:29) and the full 114-page screenplay PDF.
- **S0, fix first (small):** a script whose last lines run past the video's end is refused outright ("some lines fall outside the video"). The test SRT has 7 such lines. Instead, place the lines that fit, set the rest aside, and say "7 lines after the video's end were left out".
- **S1, read the PDF properly:** plain text extraction scrambles screenplay pages (tested: "sits in ready the to back kill seat somebody"). Use layout-aware extraction (`pdftotext -layout`, poppler, free), which keeps the columns, then classify each block by its indent: scene heading (`59 EXT. THE FOREST - DAY`), action, character cue, parenthetical, dialogue, transitions. Strip page headers and numbers, "(CONT'D)" and revision marks. Scanned PDFs (no text layer) fall back to a vision model per page. Also accept Fountain and Final Draft (.fdx) files, which are already structured.
- **S2, find the clip's place in the script:** the clip is only a few minutes of a 114-page script. Compare the transcript/SRT dialogue with the screenplay dialogue (word overlap, fuzzy, because the edit changes lines: script "Team TC, can you get a drone to see who Artemis is after" vs. the final "Hey, guys, let's get a drone on Artemis"). That finds the scene range (here scenes 59–64, pp. 43–46) cheaply, with no AI call.
- **S3, AI matching inside the range:** one AI pass lines up each screenplay block with the timeline: dialogue blocks anchor to transcript lines; action blocks are placed in the gaps between the dialogue they sit between. Each match has a confidence score; scenes cut from the edit ("62 OMITTED") or lines that don't match are marked "not in this cut".
- **S4, use it in drafting:** when a writer drafts a gap, the AI gets the screenplay action for that moment as *context*, together with the frames. Rules: the picture wins (the screenplay describes what was planned, not what was shot); never copy screenplay prose word for word (it's written for readers, not listeners, and may say things not on screen, e.g. "She looks like she's ready to kill somebody"); character names from the screenplay feed the Cast page, but only once they appear on screen or are named (Netflix: names when the audience learns them).
- **S5, in the editor:** a "Screenplay" panel showing the matched scene next to the current line, with its scene heading; a "from script" hint on drafts informed by it; a speaker-name suggestion from the character cues (the SRT already has "THE CONDUCTOR:" style labels).
- **Rules:** the screenplay is client material: stored privately in S3 like the video, never sent to the OpenAI agent, deleted with the project. Only the matched scenes go to the drafting AI, never the whole script.
- **Owner's decisions:** whether drafts may say "from script" to reviewers; whether the Cast page should take character names from the screenplay automatically or as suggestions.

### Intelligent ingest: the complications of ingest, simplified by AI (planned Dec 6, 2026, owner's request)
The owner's aim: the user drops in what the client sent, and the app works out the rest. Builds on One-drop upload (P1–P3) and Screenplay ingest (S1–S5). Test material: the three demo packages in `demos/` (each film's IMPORT-GUIDE.md has the stress files and what happened, Dec 6).
- **I1, find and explain, don't just refuse** (no AI call needed for most): each problem found on import is shown as a plain sentence with a one-click fix, never a dead end.
  - Encoding: read Latin-1 / Windows-1252, Windows Arabic (1256) and Hebrew (1255) subtitles and convert them to UTF-8, showing a sample of the text so the user can confirm it reads right (today: refused, "not UTF-8 text").
  - Wrong language: compare the script's language with the audio's (Whisper/Amazon Transcribe already report it) and warn: "These subtitles are French; the audio is English" (today: accepted silently).
  - Frame-rate drift: compare the script's timing with the transcript at the start and at the end; a steady stretch (24 vs 23.976 fps is 0.1%) is offered as a fix (today: accepted silently, 0.3 s late after 5 minutes).
  - A whole film's subtitles on a clip: **built Dec 6 (owner decided):** when the words clearly match (at least 3 lines, and half the lines on the clip), the lines that fall on the clip are kept and the rest counted as left out, even if fewer than half fit.
  - Music or silence turned into speech: Whisper invents lines over music (tested: 15 x "Watch your left." on a music-and-effects track with no dialogue). Flag repeated identical lines, lines with a high "no speech" score (Whisper's verbose output gives one per segment; never trust it alone), and lines where a voice detector (Silero VAD, free) hears no voice, and leave them out with a note. VAD can miss whispered speech, so set lines aside visibly, never delete them.
  - Files that aren't scripts: a PDF or a screenplay gets "this looks like a screenplay; it can't be placed on the timeline yet" instead of "not UTF-8 text".
  - Containers: accept MKV (and fold 5.1 sound down to stereo for the working copy), keeping the original.
- **I0, fast-start video on ingest (owner's idea, Dec 6, 2026):** every uploaded MP4/MOV is re-saved once at import with its index (the "moov atom") at the front (`ffmpeg -c copy -movflags +faststart`, no re-encode, no quality loss), so the editor and the Library can jump to any moment without downloading most of the file first; today a phone seek can be the slowest part of Play. Replaces the working copy instead of storing a second one, so no extra S3 cost; the original as delivered is kept only where the client's file must be returned untouched. Existing projects get the same pass once, in the background. Later, if phones still lag: a small phone-size copy (short keyframe spacing) for the editor only.
- **I2, AI sorting for the unclear cases:** a low-cost model reads a sample of any file the rules can't place (unknown role, odd caption format, names in a strange layout) and proposes its role and settings, shown as a suggestion with the evidence. Client files go only to the app's own AI providers, never to the OpenAI agent.
- **Already works (tested Dec 6):** WebVTT, BOM + Windows line endings, messy SRTs (short milliseconds, dots, tags, overlaps, wrong numbers), `NAME:` speaker labels, subtitles timed to the full film or starting at 01:00:00:00 (placed by matching the words).

### Cloud storage connections: work where the files already are (planned Dec 6, 2026, owner's request)
The user connects their cloud storage; NarrateCue takes the files from there and delivers the approved files back.
- **K1, bring in:** connect Google Drive, Dropbox, OneDrive/SharePoint, Box or the client's own S3 bucket (sign-in with the provider, read-only to start; least access: a chosen folder, not the whole drive). Pick a folder; its video and supporting files go through Intelligent ingest as one drop. Large files are copied server-to-server into our private S3 (the user's laptop and connection aren't involved).
- **K2, deliver back:** once a project is approved, the deliverables (AD script, WebVTT/SRT, mixed audio, VO package) are written to a chosen folder in the same storage, with a delivery note. Needs write access, asked for only at that point.
- **K3, watch a folder (later):** new files in a watched folder start a project by themselves and notify the owner.
- **Rules:** connection tokens stored encrypted (Secrets Manager or the database, never in logs); disconnecting removes them; the app never deletes or overwrites a client's original files; every copy in and out is recorded in the project history.
- **Things to check first:** Google's review for apps that read Drive files (restricted scopes need a security assessment; the `drive.file` scope with Google's file picker avoids it, but covers only the files the user picks, not the contents of a picked folder: so K1 starts with picking files, and "pick a folder" / K3 need the restricted scope and its assessment); Dropbox and Box app review; whether a ready-made connector service (several have free tiers) is cheaper than building each one.

### Auto: one button from approved cast to a finished AD version (planned Dec 6, 2026, owner's idea)
**Built Dec 6, 2026** (with the demo projects): an **Auto** button on each Library card and in the editor. It shows what it will do and the estimated AI cost (about 1–2 cents for a 5-minute clip with the default model), opens the Cast window first if the cast isn't approved and carries on after, then drafts every empty gap, voices every line and builds the AD track in one background job (Stop keeps what's done). Braille cells fill in beside the video (plain text for screen readers, a bar with reduce motion); when done, a check mark and the player switches to With AD and plays. Not built yet: the per-person "confidence I accept" setting (the script-approval gate covers it for now). **Demo clips:** the three clips in the bucket's uploads/demo/ fall under the 90-day uploads rule (uploaded Dec 6, 2026, so gone around early March 2027): re-upload them or exclude uploads/demo/ from that rule before then.
Once a project is in the Library, its cast is approved and the transcript's confidence is above the level the person accepts, an **Auto** button runs the rest by itself: draft every description, fit each one to its gap, voice it, build the AD track. While it runs, an animation beside the video shows the work as **braille cells filling in**, line by line; when it finishes, a check mark appears and the person can **play the AD version in the player** (the description track switched on) and review from there.
- **Needs first:** durable jobs (H2, step 2 of the current plan; built Dec 6, 2026) so a long run survives a deploy and shows real progress; the "confidence I accept" setting per person or project; the AI spending guard (each run checks the $3 daily project limit before it starts and says the estimated cost).
- **Rules:** nothing is approved automatically (every drafted line lands in Needs review); Auto can be stopped, and stopping keeps what was done; lines a person already wrote or locked are never touched.
- **Accessibility of the animation itself:** the braille animation is decoration for sighted people, so it is hidden from screen readers, which hear plain progress instead ("Drafting 12 of 40"); it respects "reduce motion" (a simple progress bar then).

### Accessible editor for blind and low-vision users (research 022; planned Dec 6, 2026, owner's request)
Research: docs/marketing/2026-12-06-022-accessibility-and-creators-research.md. Goal: a blind or low-vision writer, reviewer or creator can do the whole job alone (upload → cast → draft → fix timing → hear it → approve → export) with a keyboard, a screen reader (NVDA, JAWS, VoiceOver), a braille display or screen magnification. Baseline WCAG 2.2 AA plus the authoring-tool guidelines (ATAG 2.0).
- **A1. Script view for screen readers:** one time-ordered list (time, speaker, dialogue, gap, description, review state) with next/previous gap, jump to time and search; it stays in step with the visual timeline.
- **A2. Keyboard and screen reader end to end:** labelled controls, focus that stays put when a draft lands or a comment arrives, progress and errors announced (the new job progress bars already use live regions).
- **A3. Timing in words and numbers:** In/Out/Duration fields with step buttons and fit notes in numbers (built Dec 6, PR 3); still to do: undo, and a screen-reader pass of the fields with users.
- **A4. Hear line / Hear in context / Original only:** partly built (line preview with pre/post-roll, Original / With AD); add speed and say clearly that the voice is synthetic.
- **A5. Cast without pictures:** typed names and aliases; "needs a visual check" flag on a line that asks an invited sighted reviewer about one timestamp.
- **A6. High zoom and braille:** a one-column view that works at 400% zoom; system contrast; every warning as text.
- **A7. Command list and remappable shortcuts**, a short practice project.
- **Paid test first:** six people (two AD writers/reviewers, two creators, two people checking their own videos), about US$100 each for an hour (~US$600), their own equipment, consent separate from payment, no client footage. **On hold (owner, Dec 6, 2026):** the owner tests personally until the app is solid enough to present, or recruits volunteer beta testers (e.g. from colleges).
- **Creator market (later):** start with blind and low-vision creators of short videos (video podcasts, trailers, demos), paid as advisers before any "built with" claim; a free starter allowance on every plan, no proof of disability asked. The full-length audio download for YouTube is the gate before promising a "publish it yourself" workflow. Never overclaim compliance; disclose synthetic voices.

### AI listener check: a simulated blind-viewer pass (planned Dec 5, 2026, owner's request; build only if it can be arranged)
- **What:** after a script is approved, a second AI listens to the program *without the picture*: only the dialogue track plus the description lines, in timing order. It writes what it thinks happened, then a separate step compares that account with what the frames show and gives a rating.
- **Rating (draft):** a 1–5 "could you follow it?" score per scene, plus a short list of gaps ("who entered the room?", "what does the sign say?") and lines that over-describe or interpret (Netflix guide v2.5: describe, don't interpret). Each gap links to its moment in the editor.
- **What it is not:** it never replaces a blind or low-vision reviewer and never edits text by itself. It only flags lines; a writer decides. Labelled in the app as "AI listener check (simulated)". Its score is a pre-check before a human listening review, not a quality certificate.
- **How (cheap first):** step 1 text only: the transcript plus the AD lines go to a low-cost model (no audio or video sent), and the frame captions we already make are the "truth" to compare against. Step 2, later: feed the actual mixed audio to a model that listens, so timing, overlap with dialogue and voice clarity count too.
- **Cost and limits:** about one cheap model call per scene; runs only when a writer asks for it. Known risk: an AI "listener" knows the world differently from a blind viewer, so the pilot should compare its scores with a real listening review before anyone trusts them.
- **Owner's decisions:** whether the rating appears in client deliverables or stays internal; the score scale.

### Persona beta tests: AI agents as first-pass testers (planned Dec 6, 2026, owner's idea; P1 built, P2 when the owner asks)
Research (Dec 2026): UXAgent, UXCascade and SUTM find persona agents useful as a cheap first filter that refines a study before real people take part, never a replacement for them. Agents can report invented problems, so every finding needs evidence. Screenshot-driven agents are effectively sighted; a blind-user persona must work from the accessibility tree only (as in TaskAudit, CHI 2026). Automatic checks catch only about 30–40% of accessibility failures.
- **Personas (first set):** professional AD writer (fast, keyboard, knows the Netflix guide); QC reviewer (counter, filters, comments, Approve all); indie YouTuber on a phone (first time, cost-sensitive); public-sector or education compliance officer (law, exports, proof); blind or low-vision user (accessibility tree only, also judges the AD output); Spanish-speaking describer (the whole flow in Spanish).
- **How a run works:** the app runs locally in the session container with the demo films, the stand-in AI and Kokoro (no testers' data, no S3, no production database, no ElevenLabs). Each persona has a card (goals, skills, device, patience, language), a task (e.g. "make a final AD track for the demo film and download it") and a step limit. Each finding gives the step, a screenshot or announced text, a severity and the rule it breaks (WCAG, Netflix guide, our rules). Claude reproduces every finding before it reaches the owner's report artifact; the owner decides what is fixed.
- **Phases:** P1 persona cards plus the run setup, reusing `e2e/auto-flow.cjs` (built: docs/testing/persona-runs.md, docs/testing/personas/, e2e/persona-session.cjs, e2e/persona-drive.cjs). P2 first full run with the AD writer, the YouTuber and the blind user, then a findings report. P3 a short persona check, run when the owner asks (e.g. on a PR that changes the screen), checking that PR's UI forecast. P4 calibration: compare agent findings with real testers' and keep the personas that predict well; one or two paid real screen-reader users (ties to the paid test under "Accessible editor").
- **Delegation:** persona runs by Claude subagents in the session, or by a low-cost model through the API (rough estimate US$0.25–1 a persona run); the OpenAI agent may draft persona cards and task lists (research only: no app access, no data); Claude keeps the verification and triage.
- **Owner's decisions (Dec 6, 2026):** (1) engine: **Claude helper agents** in the session (no extra bill); (2) first personas: **AD writer, indie YouTuber, blind user**; (3) **yes, recruit paid blind and low-vision testers**: invitation drafted in docs/testing/blind-tester-invitation.md (amount, dates and contact still to fill in); (4) **persona checks run only when the owner asks** (manual trigger for now; no automatic run per PR).

### Localization suite: delivery rules shared by all four products (planned Dec 6, 2026, owner's request; research: docs/marketing/2026-12-06-021-netflix-localization-delivery-research.md)

The four products (A this AD app, B the TMS, C the rhythmo-band dubbing platform, D the Complete Localization DAW) share one **delivery-rules engine**, built once here and reused. Numbers below come from the agent's report with links; recheck each before a compliance claim (Claude's spot-check was blocked by the network).

**Shared core (build first, in this app):**
- **Delivery profiles.** One rule set per destination: Netflix branded, Netflix Primary VOD ingest, Prime Video, Apple; per language and audience (adult/children). The report's 53-locale subtitle table seeds the TMS profiles. Profiles are data, not code; the Netflix AD Style Guide stays the default here.
- **Pre-delivery check report.** Each finding is **Block** (definite failure), **Review** (needs a person) or **Missing rule** (no known requirement). Click a finding to jump to the line on the timeline. Same report in all four products.
- **Cut and version register.** Picture version, start timecode, frame rate and language variant on every asset; warns before something is delivered against the wrong cut. Joins Project timecode and frame rate.
- **Glossary (KNP-style).** Approved names, titles and recurring terms per language with notes; the AD guide also asks for a glossary of recurring descriptors across episodes. Joins the cast (C4) and pronunciation fixes.
- **Audio checks.** Dialogue-gated loudness and true peak by profile (Primary VOD: −27 LKFS ±2 LU, true peak −2 dBFS), sample rate and bit depth, channel count vs. declared channel map, silence, offset vs. drift (drift that grows over time points to a wrong frame rate).
- **File naming and manifests.** Names built from the profile's pattern (package ID, title, frame rate, language, layout, version), checked before export.

**A: this AD app (next, in order):**
1. **Check report for AD** (S–M): timeline bounds, empty or duplicate lines, every line approved, measured narration fits its gap, approved title, AD credits present, no narration over dialogue unless a reviewer allowed it.
2. **AD mix rules in the duck control** (S): in 5.1 the narration sits in the centre and only the centre dips; left/right dip no more than about 6 dB (12 dB sparingly); dips fade in and out within 5 s. The current one-slider duck keeps its default inside these limits.
3. **AD credits line** (S): narrated credit for AD studio, writer and voice, placed between the last picture frame and the credit roll; reminds the writer when it's missing.
4. **Handoff package for a studio's mixer** (M): timed script, pronunciation sheet, one WAV per line with cue IDs, 48 kHz/24-bit narration stem, named by the profile. Later: TTAL script and BWAV ADM once the formats are confirmed with a partner.
5. **Read subtitles aloud** (M): on-screen text and forced narratives that matter to the story are read verbatim in the AD; import the forced-narrative track so the writer sees them.
6. **AI voice disclosure** (S): mark each project's voice as "preview (synthetic)" or "final (approved)", and keep the record; whether a buyer accepts synthetic final narration is decided per title (not verified publicly).
7. **Localized AD depends on the dub** (later): a translated AD waits until the dub and forced narratives for that language are checked.

**B: TMS:** subtitle rules by platform, language and audience with jump-to-issue; one on-screen-text register that feeds both the forced-narrative track and full subtitles/SDH (forced narratives must also be in full subtitles); source, pivot and translation side by side with notes (puns, formality, gender); timing rules (2-frame minimum gap, closing small gaps, snapping to shot changes); per-platform formats (e.g. Japanese: IMSC 1.1 for Netflix, Lambda Cap for Prime Video).

**C: dubbing platform:** as-recorded dub script as a delivery asset (it must match the final takes word for word): one speaker per line, `NONE` for on-screen text, `WALLA` for indistinct crowd, a new line after a pause of about 2 s, reactions in brackets. Our cast tools (carry-forward, move lines, AI casting assistant) are the start of this. Selected-take vs. script reconciliation; audition and dub-card pack maker; clean character tracks and AAF for the mixer; premix QC bounce.

**D: Complete Localization DAW:** inherits A–C checks; batch validation of files made elsewhere (a quick win: useful while studios keep their own mixing software); multi-platform package builder; stems and ADM export last, after the handoffs are stable. Animation adds frame-accurate sessions and vendor manifests (one root CSV; every file needs a row).

**Questions for the owner:** which destinations and languages the first studios deliver to; whether they want a mixer handoff, a finished mix, or both; synthetic voice for preview only, or final too.

### Edit-suite plugins: NarrateCue inside Premiere Pro and similar tools (idea, Dec 6, 2026, owner's request)
Editors stay in their editing program; NarrateCue comes to them as a panel that talks to the app over the internet (sign in, pick a project).
- **Premiere Pro first (UXP panel).** Adobe's new plugin system (UXP, official from Premiere Pro 25.6) can read the sequence and add **markers**, so the panel could: send the sequence's in/out and timecode to a NarrateCue project, then bring the descriptions back as markers at their times, and import the AD voice-over WAV onto its own audio track. **Caption tracks can't be written by plugins yet** (Adobe says it's planned, no date), so the descriptions as captions stay a file import (our SRT) for now. Markers attach to the clip's source, not the timeline clip: the panel should put them on the sequence.
- **DaVinci Resolve next.** Resolve has a Python/Lua scripting API and "Workflow Integration" panels (Resolve Studio, Windows and Mac only). Recent versions can create subtitles and read/write OpenTimelineIO, a free open timeline format: an **OTIO export** from NarrateCue would also serve other editors.
- **Avid Media Composer:** no open plugin route found; reach it through files (AAF/EDL markers, SubCap captions), which our exports could add.
- **Order (Claude's suggestion):** 1. OTIO and EDL-marker exports (no plugin needed, works everywhere); 2. Premiere UXP panel (markers + VO track + "open in NarrateCue"); 3. Resolve panel. Needs first: an API key per person (so a panel signs in without a password), and the Final export check (built Dec 6) to decide what a panel may pull.
- Sources: Adobe Premiere UXP API docs (developer.adobe.com/premiere-pro/uxp), Adobe forum on caption APIs (Nov 2026), Resolve scripting docs (resolvedevdoc.readthedocs.io).

### Budget-conscious development: free tools and agents that take work off Claude (idea, Dec 6, 2026, owner's request)
Goal (owner): keep development cheap, balancing low cost against speed, **without lowering the quality of the end product**. Claude stays the one who writes and reviews the code; everything that can run by itself or be done by a free tool should.
- **Done Dec 6:** the browser check runs in GitHub Actions on every pull request (free allowance for private repositories: 2,000 minutes a month; one run takes a few minutes), with screenshots kept 14 days. Claude writes a check once per feature; it then runs forever at no AI cost.
- **To research (one short report, can go to a research agent):** free or open-source helpers for the repetitive parts: dependency updates (Dependabot, free on GitHub), code scanning (CodeQL, free for this use), accessibility checks in CI (axe-core), visual comparison of screenshots, free AI browser agents for exploratory checks (Browser Use, Stagehand) on a free Gemini allowance, local open models for drafts and translations, and low-cost AI review of pull requests. For each: what it would take off Claude, the cost, the setup effort, and the risk to quality.
- **Rules that stay:** no tool gets keys, client media, testers' data or emails; anything that writes code goes through a pull request the owner merges; checks must be repeatable (scripts beat "an AI clicked around").

### Two front doors: a CaptionLabs internal demo page and NarrateCue's own home page (idea, Dec 6, 2026, owner's request)
- **CaptionLabs internal demo landing page:** set up for the employer pitch (see Business playbooks): CaptionLabs colours, layout and the flow a CaptionLabs viewer would follow (the demo projects, Auto, the before/after player), hosted privately for that audience. **Owner's decision needed first:** CLAUDE.md says "CaptionLabs colours only; never the CaptionLabs name or logo in the app or decks", so as written the page could carry their colours but not their name or logo. A version with their name and logo would need that rule changed and, ideally, CaptionLabs' own OK.
- **NarrateCue home page for the independent run:** the public front door with our own logo and look (the landing page and beta sign-up in Sales and Soft launch above), aimed at studios, freelancers and the ADA/FCC deadlines.
- Both share one set of building blocks (hero, demo video with explainer cards, how it works, call to action), so the second is mostly a new theme and new text. Separate from the app's sign-in page.

### Funding the independent run (idea, Dec 6, 2026, owner's request)
Plan to cover some development cost (mostly AI usage, hosting, voices) without giving up control early.
- **Small investors first:** friends, family and LinkedIn connections, with a one-page summary, the demo video and a short deck (the partner deck adapted). Common simple paperwork for small early cheques is a SAFE or a convertible note; **money from investors is regulated (securities rules), so check with an accountant or lawyer in your country before taking any**, and never promise returns.
- **Non-dilutive options to research** (a research agent can do the first pass, public information only): accessibility and disability-inclusion grants and foundations, small-business innovation programmes (e.g. US SBIR/STTR if a US company; similar schemes elsewhere), cloud and AI credits for startups (AWS Activate, AI providers' startup programmes), university partnerships (ties in with the college volunteers), pre-sales or paid pilots with studios (the cleanest money: customers), and crowdfunding with an accessibility story.
- **Output wanted:** a short list ranked by fit, effort, timing and what each asks for (equity, reporting, eligibility), plus the first three to apply to.
- **Tailored plan (owner's request, Dec 7, 2026; full private version in Drive → AI Audio Describer → Sales, never in the repo):**
  - **Friend investor / sales partner:** keep money and any website or app work for the investor **separate** (developer hours are the scarcest resource). Paperwork: a SAFE with a valuation cap. Offer three options on the call: investor only; investor + 90-day sales sprint as an advisor (small vesting advisor equity, goals like 10 demos and 2 paid pilots); or a co-founder track that starts only after a sprint meets its goals (4-year vesting, 1-year cliff). First contact: a short friendly message and a live demo, no amount.
  - **Milestone tiers:** $2.5k = first paid pilot delivered; $5k = self-serve beta (sign-up, billing, word lists, QC report); $10k = launch with the first 10 paying accounts. Budgets come from real bills.
  - **Before any money (decisions for the owner + lawyer):** who owns the code and know-how (employment IP clause, the pending CaptionLabs contract); a company to invest in (LLC or C-corp); securities rules for a private offer.
  - **Public, revealing the least first:** startup credits → grants → "founding member" pre-sales (revenue, not investment) → supporter page → equity crowdfunding only after paying customers (it needs public financial disclosures). Public materials show the mission, live demo and public-domain before/after clips; they never show how the timing engine works, client names, the localization methods or the finances.
- **Company setup (owner, Dec 7, 2026: no company yet; "help me set it up"). Do this before taking any investment.** Steps, Claude guiding with paste-ready text, the owner doing the filings:
  1. **Choose the form with an accountant or lawyer** (one paid hour). A **Florida LLC** is cheapest and simplest (Sunbiz online, state fee about $125, plus $138.75 every year from the second year), but a SAFE is written for a corporation. A **Delaware or Florida C-corp** fits investors and SAFEs best, but costs more to run (an accountant for its own tax return). **Middle path:** an LLC now for pre-sales and grants, converted to a C-corp before the first SAFE. Decision for the owner.
  2. **Check who owns the app first** (lawyer): the employment agreement's IP clause and the pending CaptionLabs contract. Then **assign the app to the new company** in writing (code, the NarrateCue name, the domain, accounts). An investor buys into that assignment.
  3. **Registered agent and address:** a paid service (about $50–150 a year) keeps the home address off the public record.
  4. **EIN** (free, IRS online, minutes), then a **business bank account**. Move the app's bills (AWS, Neon, OpenAI, domain) onto it, so the costs are clean for taxes and investors.
  5. **Paperwork to keep:** operating agreement (LLC) or bylaws + founder stock with vesting (C-corp; file an 83(b) election within 30 days), the IP assignment, and a cap table (a simple sheet).
  6. **Then:** the SAFE (and FAST advisor agreement) reviewed by the lawyer for a fixed fee; credits and grants that require a company (many do).
  - **Delegation:** the OpenAI agent compares LLC vs C-corp costs and steps for Florida (public info only); Claude reviews it; the owner files. Fees above are from memory: confirm them on the state site before filing.

### Quick income streams: small builds that pay for themselves (planned Dec 7, 2026, owner's request; owner chose to plan 1, 2, 4, 5 and 6 first: service, public-sector pack, free subtitle tools, course + classroom)
Goal: money for development from things we can build in days, that cost little to run, and that use what NarrateCue already does. Adds to "Funding the independent run" (grants, credits, pre-sales) and "Described Classics". All money figures are **projected**, from the formula shown, not results. Prices marked *(to verify)* are from memory.

| # | Idea | Build (Claude) | Run cost | Owner time | Price (to test) | Projected per month: conservative · base · best |
|---|---|---|---|---|---|---|
| 1 | **Done-for-you AD service:** you sell finished AD (English + Spanish) to indie filmmakers, festival entries and YouTubers; the app drafts, you review and mix | $0: a one-page offer + sample reels from the demos | AI ~$0.10–0.40 per minute *(estimate)* | High: review takes about 1–2× the film's length | $15–25 per finished minute *(human AD is often quoted higher; to verify)* | jobs × minutes × price: 2×10×$15 = **$300** · 4×15×$20 = **$1,200** · 8×20×$25 = **$4,000** |
| 2 | **Public-sector compliance pack:** fixed-price AD for cities, counties and community colleges. The US ADA Title II web rule (WCAG 2.1 AA, which includes audio description of prerecorded video) now applies from **Apr 26, 2027** (population 50,000+) and **Apr 26, 2028** (smaller), after the DOJ's Apr 2026 extension | 1–2 PRs: landing page + quote form; needs the Web & public-sector spec profile and a described-video (WebVTT description) export | Same as 1 | Medium: sales emails, quotes | $8–12 per minute with review, or a fixed library price | deals × library minutes × price: 1×60×$8 = **$480** · 2×120×$10 = **$2,400** · 3×300×$12 = **$10,800** (lumpy, slow procurement) |
| 3 | **Self-serve credits:** creators pay as they go (Stripe Checkout), the AI drafts, they review in the app | 2–3 PRs: checkout, credit ledger, receipts; needs a company, terms and privacy page | Stripe ~2.9% + 30¢ *(to verify)*; AI cost per minute | Low | $1.50–3 per minute (AI-only tools charge $1–3, see Sales) | users × minutes × margin: 10×20×$1.20 = **$240** · 40×30×$1.20 = **$1,440** · 100×40×$1.50 = **$6,000** |
| 4 | **Free subtitle tools** that bring visitors: subtitle speed fixer (25↔24 fps etc., from research 033), encoding and BOM fixer (our stress files), "Is my video accessible?" checklist. Run in the browser, so they cost us ~$0 | 1 PR each | ~$0 | Low | Free; tip jar or "batch Pro" $5 | Mostly leads for 1–3; money small: **$0–50 · $100 · $300** (to measure) |
| 5 | **AD writing cheat sheet + mini-course:** generic, Netflix-guide-based know-how and practice clips from public-domain films, read by Kokoro | 1–2 days, mostly writing | Store fee ~10% *(to verify)* | Medium once, then low | $19–49 | sales × price: 5×$19 = **$95** · 20×$29 = **$580** · 60×$49 = **$2,940** |
| 6 | **Classroom licence:** AD and translation programmes use NarrateCue for practice (ties in with the college volunteers) | 1 PR: class accounts and a teacher view | Hosting + AI per student | Medium: outreach | $300–1,000 per class per term | classes × price: 1×$300 = **$300/term** · 3×$500 · 6×$1,000 |

**Suggested order (cheapest first, fastest to money):**
1. **Now ($0):** 1, the service: first money and real feedback. Start with an offer page and 2–3 demo before/afters.
2. **Next (1–2 PRs):** 4, the free tools, for visitors and leads. Then 2, the public-sector pack, timed to the 2027 deadline.
3. **When there's a company:** 3, self-serve credits (payments).
4. **Alongside:** 5, the course; 6, the classroom licence; then Described Classics as it grows.

**Owner's decisions:**
- Which streams to start.
- Service and payments need the company form ("Funding the independent run": LLC first). Payments are a money decision.
- ⚠️ Ideas 1 and 2 sell AD work directly. Check them against your CaptionLabs relationship and any non-compete before offering them (the ElevenLabs hold has the same open question).
- Never use client names, rates or CaptionLabs methods in any of this.

**Shared-core candidates:**
- The subtitle tools (4) are the start of the localization suite's subtitle core.
- The compliance pack (2) uses the spec-profile engine.

**Source:** [Federal Register, Apr 20, 2026: Title II compliance dates extended](https://www.federalregister.gov/documents/2026/04/20/2026-07663/extension-of-compliance-dates-for-nondiscrimination-on-the-basis-of-disability-accessibility-of-web); [ada.gov Title II web rule](https://www.ada.gov/title-ii-web-rule/); [EDUCAUSE: deadlines extended to 2027–2028](https://er.educause.edu/articles/2026/6/doj-and-hhs-extend-web-accessibility-deadlines-to-2027-2028).

### Festival pack for indie filmmakers (idea notebook, Dec 7, 2026; owner: "roadmap it")
A fixed-price pack sold before festival submission deadlines: described version, AD track and subtitles (English + Spanish). It's a packaged form of income stream 1 (the done-for-you AD service). A partner could sell it to film schools and festival programmers.
- **F1 Check the need first:** which festivals ask for captions, and which for AD (assumption to verify before selling).
- **F2 Mock landing pages (when agent credit is available):** the OpenAI agent drafts a few mock landing pages aimed at specific festivals' filmmakers (public-safe brief only; no client data). Claude reviews them; nothing is published without the owner's yes. Cost: a few dollars of agent credit; Gemini free tier as fallback.
- **F3 Offer:** one price per runtime band, a sample from the demos, turnaround, and the deliverables each festival asks for.
- Owner's decisions: price, and whether it conflicts with the employer relationship (same open question as income streams 1 and 2).

### Employer integration: if the 2-year contract is signed (planned Dec 7, 2026, owner's request; conditional)
**Built only after a signed contract and written permission.** Nothing touches the employer's systems, data or website before then. The platform and everything built on its pipeline stay the owner's. The employer's data, clients and deliverables stay theirs. The contract says who owns integration code, and the licence is non-exclusive (see the employer pitch).

- **What they use today (to confirm with the owner):**
  - A **Master Services Agreement (MSA)** with each client.
  - A **self-built web platform** (clients, orders, billing). It runs on the company's own server (seen Dec 7, 2026: a private network address behind an openresty web server), not a hosted platform.
- **Phase 0, discovery (1–2 weeks, read-only, with their IT's permission):**
  - Map their site's data: clients, orders, rates, invoices, users.
  - List the MSA terms the work must follow: deliverable specs, turnaround, data handling, confidentiality, acceptance.
  - A short report: what to connect first, and the risks.
- **Phase 1, NarrateCue API (2–3 PRs):**
  - A versioned API their site can call: create a project, upload media (presigned, private), check status, download deliverables.
  - **Webhooks** when a job is done.
  - Per-client API keys with their own limits, plus an audit log.
  - Their website then orders AD without anyone retyping it.
- **Phase 1b, plug into their media ingest chain (owner's request, Dec 7, 2026; details to confirm with their IT):**
  - **What they run today:** clients drop files on an online uploader → the files land on the employer's FTP server → **Telestream Vantage** picks them up and makes proxies from templates → the proxies go to a shared **SharePoint** folder everyone works from → transcription → subtitling → other services.
  - **Where NarrateCue joins:** as one more step after the proxy, next to subtitling. Nobody uploads twice and the client's process doesn't change.

    ```mermaid
    flowchart LR
      C[Client drops files<br/>online uploader] --> F[(Employer FTP)]
      F --> V[Telestream Vantage<br/>proxy from templates]
      V --> SP[(SharePoint<br/>shared proxy folder)]
      SP --> T[Transcription]
      T --> S[Subtitling]
      SP -. "I1: new proxy" .-> N[NarrateCue<br/>AD project]
      V -. "I2: Vantage step<br/>(alternative)" .-> N
      S -. "I3: transcript / SRT" .-> N
      N -. "I4: AD script, WAV,<br/>captions back" .-> SP
      S --> X[(Expedite upload:<br/>final video + SCC)]
      X --> D[Station Drop: embed captions,<br/>render MXF/MOV, email]
      N -. "I5: AD files and SCC<br/>(to ask them)" .-> D
      D --> B[Broadcasters]
    ```
  - **I1 SharePoint pickup (owner chose this entry point, Dec 7, 2026; 1–2 PRs):** NarrateCue watches one SharePoint folder through Microsoft Graph, with access to that one site only (`Sites.Selected`, granted by their IT). A new proxy there becomes a NarrateCue project automatically, named by their template. Free Graph API; no change to Vantage.
  - **I2 Vantage step (alternative, 1 PR):** their Vantage workflow gets one more delivery step that sends the proxy to NarrateCue's private inbox (S3, write-only for that step, no public access) or calls a NarrateCue webhook. Use it if they'd rather not grant SharePoint access. Vantage has a REST API and delivery ("Deploy") actions for this.
  - **I3 Reuse their transcript (small):** their transcription or subtitle output (SRT or Premiere text) is imported as the script, using the existing import and the Update 86 drift check. That saves our transcription cost and keeps one source of truth.
  - **I4 Deliver back (1 PR):** the finished AD script, voice-over WAV, described mix and captions are written to an "AD out" folder next to the proxy, named by their convention, with status in a small manifest file.
  - **I5 Delivery to broadcasters (to ask them first):** on the way out, the employer uses its own web-based delivery system (they call it "Station Drop"). It sends the broadcasters automatic emails when their files and closed captions are ready. **How it works today (owner, Dec 7, 2026):** for most deliveries the owner uploads the **final video and its matching SCC** with a file-transfer app called "Expedite" (name to confirm; possibly ExpeDat) to a server. Station Drop picks them up there, **embeds the captions** into the video, **renders the broadcaster's format** (for example MXF or QuickTime MOV) and delivers it, with the automatic email.
    - **So no API may be needed:** NarrateCue can put its files in the same server folder, in the same pairing (video + SCC), and Station Drop does the rest.
    - **What NarrateCue must get right:** an SCC whose timecode matches the final video's own start (often 01:00:00:00, with bars before it; the project timecode setting already handles this) and the 608 timing check from S5, so the embed never fails at the station.
    - **To ask them:** can Station Drop also place an **AD audio track** (described video / SAP, on the channels each broadcaster specifies) the way it embeds captions? If yes, NarrateCue delivers the AD mix or AD stem next to the video and SCC. If no, NarrateCue renders the described master itself.
    - NarrateCue never emails broadcasters itself; Station Drop stays the one delivery channel.
  - **Rules:** read only the folders they name; their media stays theirs and is deleted from NarrateCue on their schedule (MSA terms, Phase 2); no client media to AI agents; everything logged.
  - **To confirm in Phase 0:** the Expedite server folder and file pairing Station Drop expects, whether it can add an AD audio track, the formats each station receives, the Vantage version and licence (REST API and Deploy actions available?), the SharePoint site and folder layout, proxy template names and specs, the transcript format, and who at their IT grants access.
- **Phase 2, MSA terms in the pipeline (2 PRs):**
  - Each client account carries its MSA terms as **project defaults**: spec profile, deliverables, turnaround, data retention, and whether AI may be used on its media. The final check enforces them.
  - Orders link to the MSA version they were accepted under.
  - Billing data **exported** to their system (usage per order, per minute). NarrateCue doesn't replace their billing in this phase.
- **Phase 3, one place to run it all (larger; scope with the owner):**
  - Clients, orders and billing synced into NarrateCue, or NarrateCue embedded in their site with sign-in from it.
  - The localization suite inside: subtitles, translation, dubbing.
  - A CMS for their site, sales and marketing tools (CRM, outreach, demo films), and AI agents for drafting, review and QC.
  - Analysis and improvement of their website: speed, accessibility (their own WCAG compliance), conversion.
- **Rules:**
  - Their client data never goes into the repo, demos or outside AI agents unless the contract allows it.
  - Security to TPN standards (see TPN readiness).
  - Their IT keeps the keys.
- **Shared-core candidates:** the API, webhooks, MSA-terms engine and billing export serve every future studio customer, not only this one.
- **Rough effort:** Phase 0–2 about 4–6 weeks of Claude-built PRs. Phase 3 is scoped after Phase 2. These are estimates: the real cost depends on their site.

### TPN readiness: content-security certification for studio work (owner's request, Dec 6, 2026; research: docs/marketing/2026-12-06-025-tpn-readiness.md)
Goal: make NarrateCue something a studio or streamer's vendor team can approve for pre-release media, through the Trusted Partner Network (MPA): register as a service provider offering software as a service, with an **application + cloud** assessment against the MPA Content Security Best Practices v5.3.2 and its AI supplement. Shields: **Blue** = self-assessment (free and private; public with paid membership), **Silver** = accredited assessor, valid two years, **Gold** = every finding fixed and verified. Membership $250/year (self-employed) or $1,000/year (up to $2M revenue); assessor and pen test quoted separately.
- **T0 (weeks 1–2, software + notes):** MFA for admin, shorter presigned links, a per-project **"no AI upload"** switch (no drafting, Whisper or AI review calls; imported scripts, manual writing and the in-app voice still work), a content-flow map from upload to deletion, the vendor list.
- **T1 (weeks 3–8):** MFA for everyone, project-level access checks on every file and job, an **audit log** (sign-ins, opens, downloads, exports, deletes, AI calls; one year), deletion and restore tests, free scanners in CI (Semgrep, OSV-Scanner, Gitleaks; ZAP against staging), short policies (TPN+ templates), then the free Blue self-assessment and its gap report.
- **T2 (when a buyer asks for a Shield):** membership, an accredited app/cloud assessor, an independent pen test, fix findings for Silver, then Gold if required.
- **Owner decisions:** can the first studio pilot run without outside AI; ask OpenAI, Anthropic and Google for zero-data-retention terms; when to pay for membership and an assessor. Pre-release media sent to an AI provider needs the content owner's written approval per project (MPA AI supplement).
- **One-person company:** separate admin and daily accounts, protected audit records, and an independent reviewer for deletions and emergency access; confirm with TPN what it accepts.

### Described Classics by NarrateCue: a content engine that funds development (planned Dec 7, 2026, owner's idea; owner chose: roadmap + Phase 0 next, brand "Described Classics by NarrateCue")

**First film (owner, Dec 7, 2026): *Nosferatu* (1922)**, the unrestored Internet Archive file (`nosferatu.-1922` / `Nosferatu.1922.mp4`, no sound). Sound: our narration, the intertitles read aloud, and public-domain or CC0 music recordings (each recording's licence checked). It replaces *Night of the Living Dead*, whose music isn't cleared. Shortlist and risks: `docs/marketing/2026-12-07-032-film-shortlist.md`. Before publishing: a lawyer confirms EU and UK status, and a private test upload checks for claims.
Goal: revenue for development with almost no owner time, by making NarrateCue its own first customer. Public-domain films get audio description (English, later Spanish) and become several products each.
- **Why not generic trend content:** YouTube's July 2026 policy update makes mass-produced, generic or repetitive content non-monetizable, judged per channel, whatever the tool (techcrunch.com/2026/07/20/youtube-clarifies-policies-around-ai-slop-and-upsetting-videos/, tubefilter.com/2026/07/13/youtube-inauthentic-content-monetization-policy-update/). Our original, human-reviewed AD script is the added value; every upload is also a live demo of the app.
- **One film, several products:** full film with AD on YouTube; "Audio Movies" podcast episode (film sound + AD); 3 Shorts/Reels/TikToks ("what a blind viewer hears", chosen by the moments detector); Spanish version; later licensing of the described catalog (free streaming services, schools, libraries: through licensing teams, no open submission, per vitrina.ai/blog/fast-channel-strategy-content-owners-2026); digital products from generic know-how (AD-writing templates, subtitle cheat sheets); a newsletter drafted by the OpenAI marketing agent.
- **Weekly pipeline:** pick a title (trends and anniversaries, vidIQ) → download from the Internet Archive with a public-domain check (copyright renewal; music and restorations checked separately; keep the source record to dispute false claims) → NarrateCue Auto drafts, Kokoro voices (ElevenLabs on hold), mix → **owner approves (about 10 minutes)**: nothing publishes without a person → package → scheduled publish → weekly numbers report.
- **Phases:** 0. **Built Dec 7, 2026 (owner chose film + podcast; Shorts moved to the next PR):** "Publish pack" on finished projects (Library card and editor More exports): film with AD (MP4, picture copied), audio movie (MP3 with an optional spoken intro and outro, chapters every ~8 minutes on scene cuts, named after the first description), YouTube chapter list to copy. **Shorts built Dec 7, 2026 (owner chose blurred fill, 720×1280):** 3 vertical clips of 30–60 s, starting and ending on scene cuts, picked for the most description, with the described sound and burned-in subtitles (title at the top, yellow descriptions, white dialogue); none for films under 30 s. Copy templates in docs/marketing/2026-12-07-030-described-classics-copy.md. Original plan for 0: (film with AD, podcast MP3 with chapters, 3 auto-cut shorts; useful to every user). 1. Four manual weeks, one film a week. 2. Automated weekly run and report. 3. Spanish channel, digital products, newsletter, licensing pitch at about 50 titles.
- **Honest expectations:** about $0 in the first 3–6 months (YouTube Partner Program thresholds, from memory, to verify: 1,000 subscribers plus 4,000 watch hours, or 10M Shorts views in 90 days). Early value is marketing, a demo library and pitch proof; money later from licensing and sponsors. Costs: AI drafting per film (a few dollars, estimate) and storage.
- **Guardrails:** only reviewed, good AD under the NarrateCue name; no trailers or modern clips; no testers' or clients' media, ever.
- **Owner decisions (Dec 7, 2026):** first title *Night of the Living Dead* (1968), after the public-domain check (incl. its library music); voice stays Kokoro (ElevenLabs still undecided); domain email later, so startup-credit applications wait.

### Custom voice (owner's own voice, EN + ES) (planned Dec 7, 2026; plan: docs/voice/custom-voice-test.md)
- Step 1 (now): Kokoro community voice tuner, run in a sandbox on the server's processor; owner records English and Spanish; test only, not used in the app or demos until the owner decides.
- Step 2 (later): Qwen3-TTS (Apache 2.0) on a free Google Colab graphics card if step 1's likeness is weak. Not on the office Mac; the owner's PC graphics card (RX 580) isn't supported.
- Spanish voice-overs in the app need Spanish pronunciation added to the Kokoro engine (its own PR).

### Suite direction (owner, Dec 7, 2026)
NarrateCue is the first product of a connected suite: NarrateCue → shared localization core (delivery-rules engine, timecode, glossaries, audio QC) → subtitles and translation → dubbing → a localization DAW (web + desktop). Products share real foundations, not one giant app; each PR notes what could become shared.

### Beat the field: one connected chain, built in modules (planned Dec 7, 2026, owner's request)
**Angle (owner):** fully automated rivals (e.g. Seen Aloud, LEXI AD by Ai-Media, Subly) take **one finished video** and return a description. NarrateCue takes **what a client actually sends** (several files, odd frame rates, a Premiere timeline) and returns **every master they need**. Studio vendors (3Play Media) already post finished work back to video platforms (Kaltura, Brightcove, Wistia): that's parity we need, not an edge.

**Rule: modular, and everything is connected.** Each module does one job and reads and writes the same project record (assets, timeline in ms, timecode and frame rate, spec profile, jobs). Modules never call around it, so any new module (subtitles, dubbing, the DAW) plugs into all the others for free. Each module is also reachable through the API, so a Premiere panel, the employer's website or a platform connector are just other front doors.

```
Ingest ─▶ Project record ◀─▶ Rules engine (spec profiles, QC)
             │   ▲
             ▼   │
   Writer ─▶ Voice ─▶ Mix ─▶ Conform (frame rates, versions)
                                │
        Exports ◀───────────────┼──────────▶ API + webhooks
           │                    │                 │
   Edit-suite bridge     Platform post-back   Employer site, panels
```

| # | Module | What it does | Beats / matches | League categories it lifts | Builds on |
|---|---|---|---|---|---|
| E1 | **Ingest engine** | One drop of a client's whole package: videos, captions, scripts, Premiere transcripts, EDL/XML. Roles found by content, versions matched by timecode and words, problems shown with a fix to approve. | Beats single-file tools | Files, Review | One-drop P1a/P1b, Intelligent ingest, Cloud storage connections |
| E2 | **Conform engine** | Reads the real frame rate (23.976, 24, 25, 29.97 DF/NDF, 50, 59.94); converts AD timing between them (pulldown, PAL 4% speed-up with pitch-corrected voice); one script → every territory master; warns when a cut changed. | Beats everyone listed | Files, Rules | Project timecode (built), Cut and version register, sync research (033) |
| E3 | **Edit-suite bridge** | OTIO and EDL marker exports first (no plugin), then a Premiere Pro panel (UXP: send in/out and timecode, bring back markers and the AD voice-over track), then Resolve. | Beats self-serve tools; editors stay in their tool | Files, Review | Edit-suite plugins section, E4 |
| E4 | **API + webhooks** | Per-client keys, create project, private upload, status, deliverables, "job done" notices, audit log. | Matches studio vendors | Security, Proof | Employer integration Phase 1 |
| E5 | **Platform post-back** | Finished AD published back to YouTube, Vimeo, Kaltura, Brightcove, Wistia (as an extra audio track, a described version or a WebVTT description track, per platform). | Matches 3Play | Files | E4, Publish pack |
| E6 | **Rules engine** (shared core) | Spec profiles, delivery QC, loudness, naming, Final export check: one engine for AD, subtitles and dubbing. | Beats everyone listed | Rules, Security | Localization suite, Spec profiles |
| E7 | **Voice and language** | Spanish AD voice, custom voice, extended AD (pause the picture), voice labelled synthetic. | Closes our biggest gap | Voice, Lang | Custom voice, Phase 3 |
| E8 | **Trust layer** | Security step T0/T1, VPAT for the editor, blind and low-vision listener panel. | Needed to sell to studios and schools | Security, Proof | TPN readiness, Accessible editor |

**Order (Claude's suggestion; owner decides):** E1 one-drop P1b plus frame-rate detection → E3 OTIO/EDL exports (cheap, visible) → E4 API keys and webhooks (unlocks the panel, the employer's website and post-back) → E2 conform to other frame rates → E3 Premiere panel → E5 post-back → E7 and E8 alongside. Each step adds a league-table snapshot on the replies page.
**Rough effort:** E1–E4 about 6–8 PRs; E2 conform 2–3 PRs; the Premiere panel 2–3 PRs. Estimates until scoped.
**Shared-core candidates:** E1, E2, E4 and E6 serve subtitles, dubbing and the DAW unchanged.
**Watch list:** LEXI AD (Ai-Media), fully automated, claims drafting up to 75% faster than manual (ai-media.tv one-pager, 2026). Add to the league table once scored.

### Colab Pro jobs: heavy media and AI work off Claude and off paid APIs (owner, Dec 7, 2026; owner chose all four)
The owner has Colab Pro. Claude writes ready-to-run notebooks (saved in the private Drive folder "Claude Chat docs"); the owner opens one, picks a GPU (L4 preferred, T4 fine) and presses play; results come back as a zip for Claude to assemble. Research stays with the Gemini/OpenAI agents. Notebooks can't be tested here (no graphics card), so each ships with a troubleshooting section, and the first run is a test.
- **C1 Voice studio:** Qwen3-TTS (Apache 2.0) clone from a 10-15 s clip and its exact words; English and Spanish; batch narration of any script (pitch, marketing, AD lines) into a zip. Built Dec 7 for the pitch video (`NarrateCue-Qwen3-voice v2`); lesson: the T4 image's PyAV breaks faster-whisper, so reference words are set by hand or with the transformers Whisper pipeline.
- **C2 Voice changer test:** Seed-VC (zero-shot, 1-30 s reference; license to confirm, one mirror says GPL-3.0) and later fine-tuning Qwen on more recordings for a closer likeness. Only voices whose owner agreed.
- **C3 Described Classics drafts:** an open vision model (Qwen-VL family) drafts AD from frames in the dialogue gaps, and Whisper large transcribes; output is a timed script the app imports, so the person still reviews every line. Public-domain and demo media only, never client or tester media. Aim: per-film API cost toward $0.
- **C4 Film restoration:** upscale and clean old public-domain films (Real-ESRGAN family) and separate music from dialogue (Demucs) for cleaner AD mixes. Long runs (an hour or more per film).
- **Two voice tiers (owner, Dec 7, 2026):** Kokoro stays the in-app voice for drafts and playback (fast, on the server's processor). Qwen3-TTS is the "best" voice for final AD, not in the app yet: it needs a graphics card (about 15 min for 5 min of audio on a free T4). Plan: V1 "Render final voice on Colab": the app exports the approved AD lines as a script, the Voice studio notebook renders them, and the zip is imported back as each line's newest take (same take system as today; text never changed). V2 later: a rented GPU worker (cost estimate first) so it runs from a button. Licence check on any cloned voice before paid use.
- **Rules:** the owner's voice files stay in the owner's Colab session and private Drive; no keys in notebooks; Colab Pro has no background execution, so the browser tab stays open while a job runs.

### Planned: synthetic voice labelled in final files (owner, Dec 7, 2026; small)
Final audio and video files say "synthetic voice" (and the voice used) in their metadata, so AI-made narration is identifiable downstream; working downloads stay named DRAFT. Fits the Final export and Publish pack.

### Planned later: speed and sync testing (owner, Dec 7, 2026: "playback looks good, roadmap more testing for later")
Where it stands:
- PR 77: a speed change briefly pauses the narrator and restarts it in step.
- PR 78: the timing readout (`?sync=1`).
- The owner's test after PR 78: playback looks good.

What to test later:
- **Device matrix:** Chrome, Safari and Firefox on a computer; iPhone and Android. Speeds 0.5x to 2x. Changes made mid-line. Several minutes of play at each speed. A slow connection (phone network).
- **Each run:** watch the `?sync=1` readout. The gap should stay under 0.15 s, and the "Corrections" count should stay near zero while playing steadily.
- **Automated check:** a browser test (`e2e`) that plays the demo at 1x, 1.5x and 2x and fails if the narrator's gap goes over 0.15 s. The test browser has no real speakers, so it can't hear buffered sound: the device matrix stays a manual check.
- **If drift comes back:** keep the narrator in step by nudging its speed slightly (e.g. ×1.02 for a moment) instead of jumping. That's the common practice; see `docs/research/2026-12-07-033-frame-rates-sync.md`.
- **Linked:** the ingest engine's version matching (warn → fix with approval → fail with export steps), same research doc.

### Ideas parked (worth knowing, not worth building yet)

- On-demand Q&A during playback ("what's on screen now?") — ViDscribe shows
  it works; it is a player feature, not a production-tool feature.
- User-chosen description detail levels (brief / standard / rich).
- Automatic CRITIC-style character-accuracy scoring on the golden set.
- Ducking as editable automation (gain envelopes) in the Pro Tools
  export (owner, Dec 5: later). Side-chain ducking in the mix engine
  (item 22) may make it unnecessary.
- AD for Atmos / 7.1.2 deliveries (VO on separate beds per Netflix archival
  spec) — only when a client asks.
- Watch S.4322 and the AVMSD revision for quality rules that may become
  requirements.

### Next up: from the owner's iPhone test (Dec 6, 2026, evening; build when credits reset)
In this order (the first two block real review work on a phone):
1. **"Could not preview this line" on iPhone.** The message is Safari's NotAllowedError: Play starts the voice and video only after the take has downloaded, and by then iOS no longer counts it as the person's tap. Fix: start (or "unlock") the audio and the video inside the tap itself, then load into them; make one reusable audio player for previews instead of a new one each time. Check on a real iPhone.
2. **Double audio on Play.** Line Play and the AD track (or a second preview) sound together on the phone. Fix: one audio player for everything the editor plays, so starting one stops the other; test with the AD track on and off.
3. **Video panel on phones:** the drag bar between the video and the lines doesn't resize well, and the video gets cut off while editing. Fix: the video pinned at the top at full width, with a button to collapse it to a small strip (and back); remember the choice.
4. **Both / Dialogue / AD is unclear.** Those buttons only choose which lines the list shows; they don't change what you hear, so the owner expected them to switch the sound. Fix: label them "Show:" and put a clear sound choice by the player.
5. **"AD only" in the player's track menu,** next to Off, Dialogue and Dialogue + AD (descriptions as captions without the dialogue).
6. **Header shows the brand colour bar again** (it disappears after the first screen on some loads): small check.
7. **Library sound choice (owner, Dec 6, 2026; built in PR 63):** Original / +AD / AD ONLY buttons under a Library card's video once its AD track is built; the choice is remembered per project. +AD dips the original under each line; AD only mutes it. On iPhones, +AD plays the original at full volume (iOS ignores a video's volume; mute still works). It plays the AD track as last built (the editor shows when it needs a rebuild). **Later:** play the mastered "described audio" mix when it's built (true ducking on iPhones too), a compressed AD track (P2), and keep AD tracks in S3 so a server restart doesn't hide the buttons until the track is rebuilt.
8. **Lead-in, Finalize and Library mixer (owner, Dec 6, 2026; built in PR 66):**
   - **Lead-in:** no description starts in the first 0.5 s (`AD_TIMING.LEAD_IN_SECONDS`), so its voice isn't clipped when a player starts. New scripts open their first slot at 0.5 s; moving a line's In earlier is refused; the final check blocks audio finals for a line inside it, with a one-click **Fix** that moves only its In (words, take and status stay, if it still fits).
   - **Lock all approved** in the Final export window: locks each approved line with the take of its words; lines without one stay approved and are counted.
   - **Finalize** in the editor's top bar: once the final check passes for audio, marks the project done and builds the AD track from the locked takes. Not ready: opens Final export with what's left. Any later change to a line undoes it by itself (stored as the script's audio fingerprint).
   - **Library:** Original / +AD / AD only show under every video; +AD and AD only are greyed with a note and three steps to make it ready until the project is finalized and its track built. Then **Mixer** opens the editor's stem player (mute, solo, volume per lane) under the card.
   - **Decision (owner confirmed Dec 6, 2026; may revisit after beta feedback):** Fix keeps an approved or locked line's status because only its start moves by under 0.5 s and the take is the same; a normal move still sends it back to review. The lead-in is 0.5 s; tune it in `shared/constants.ts`.
   - **Next:** iPhone audio unlock for the mixer (iOS needs a tap before the voice-over can play), and keep AD tracks in S3 so a restart doesn't rebuild them.
   - **Built (Dec 7, 2026): finished files kept past a release** (owner chose the lean option, kept as long as the video). The live server starts on an empty disk at every release, so the AD track (and its waveform), the described audio MP3 and the Publish pack (film + podcast) are also kept in the private bucket under `uploads/derived/<project>/` (the uploads area: no new permissions; the 90-day rule applies). After a release they come back by themselves the first time they're needed; Finalized projects keep +AD / AD only. Big downloads come straight from S3 through 15-minute private links. The described WAV (about 1 GB for a feature film) isn't kept: after a release, Make again brings it back at no cost. Kept files are deleted with the project and treated as gone once its video expires. Code: `server/services/kept-files.ts`.
9. **Items 1–6 built in PR 67 (Dec 6, 2026; check on a real iPhone):**
   - **One voice player** (`client/src/lib/voice-player.ts`) for line Play, Listen and takes. It is "unlocked" inside the tap (a tiny silent sound) so iOS lets the voice start once it has downloaded; starting one voice stops any other, so two never sound together. The editor video, the Library card and the mixer are unlocked the same way (a muted start and pause inside the first tap).
   - **Phones:** the video sits at the top at full width, sized to fit (no drag bar), with **Hide video / Show video** above it; the choice is remembered on that phone.
   - **"Show:"** before Both / Dialogue / AD, with a tip that it doesn't change the sound; the mixer's radio says **Sound**.
   - **AD only** in the player's captions menu (descriptions without the dialogue).
   - **Brand stripe** stays on top while a page scrolls (the editor header now sits just under it instead of covering it).
   - **Next:** a sound choice right by the editor's player (Original / +AD / AD only, like the Library), if the "Show:" label isn't enough in the beta.
10. **Captions timed to the voice-over (owner, Dec 6, 2026, after watching Sintel with +AD on an iPhone; built in PR 68):**
   - The Library player has the editor's caption choices (Dialogue, Dialogue + AD, AD only) in its own captions menu, whichever sound is chosen (Original, +AD, AD only), full screen too.
   - A description's caption lasts as long as its voice-over (the take the AD track plays), not the whole slot, on every player. A line with no voice yet keeps its slot. With Dialogue + AD, dialogue under a description comes back as soon as the voice ends.
   - One set of rules for both players (`shared/captions.ts`); the Library reads them as WebVTT from `/api/script/:id/captions.vtt?mode=dialogue|all|ad`.

### Planned: subtitle exports by spec (owner, Dec 6, 2026; Netflix first)
Subtitle and caption exports (SRT, WebVTT, later TTML/IMSC) checked and shaped to a chosen spec, like the AD spec profiles:
- **Netflix English first** (Timed Text Style Guide + Subtitle Timing Guidelines). Numbers from a first look, to confirm against the official English pages before building: at most 42 characters per line, at most 2 lines (one line unless it doesn't fit), minimum duration 5/6 s (20 frames at 24 fps), maximum about 7 s, reading speed limit per audience (adult vs children; other Netflix languages use 17 and 13 characters per second), a minimum gap between events in frames, and timing around shot changes (end 2 frames before a cut, or at least 0.5 s after it).
- **Owner, Dec 6, 2026: Netflix English only for now** (adult 20 and children 17 characters per second, 42 characters per line, 2 lines, 5/6 s to 7 s, 2 frames between events; checked by research job 027 against the official pages).
- **Later (owner, Dec 6, 2026), in this order unless a client asks otherwise:**
  - **DCMP Captioning Key** (US education): 32 characters per line (offline guide), 2 lines (3–4 when needed), 130 / 140 / 160 words per minute by grade level, 40 frames to 6 s.
  - **BBC subtitle guidelines:** 160–180 words per minute, 37 characters (teletext) or rendered width for online video, avoid crossing cuts.
  - **FCC caption quality** (US TV) and **WCAG 2.2 captions** (web): no numbers, quality rules (accurate, in sync, complete, placed well), so these profiles flag lines for a person to check rather than fail them.
- **Built (PR 71, Dec 7, 2026): Netflix English.** More exports → "Subtitles to Netflix rules (SRT)…": Dialogue or Dialogue + AD, Adults (20/s) or Children (17/s). Long lines are split at sentence or clause ends and re-broken so line one never ends on a small word (articles, prepositions, conjunctions; English and Spanish lists, from the owner's localization house rules); gaps under 0.5 s are closed to 2 frames; short subtitles are stretched to 5/6 s where there is room. Words are never changed: what still breaks the rules (too fast, too short, too long) is listed with its time. Rules in `shared/subtitle-spec.ts`; route `GET /api/script/:id/subtitles`. Not yet: snapping to shot changes (the moments detector has the cuts; next step), TTML/IMSC.
- **What it does:** an export window with the spec chosen, a check list like the Final export one (lines too long, too fast, too short, too close), one-click fixes that only re-time or re-break lines (never rewrite words without asking), and the spec named in the file's notes.
- **Delegation:** the OpenAI agent reads the official guides and returns a table of rules per spec with links (no client data); Claude reviews it and turns it into one profile table in `shared/`, like `server/services/netflix-ad-standards.ts`.
- **Decision for the owner when building:** which specs after Netflix, and whether captions for viewers who are deaf or hard of hearing (sound cues like [door slams]) come in the same PR.

### Planned: AD voice-over tightened to the action (owner, Dec 6, 2026)
Goal: each description is heard right as its action happens, between sound effects and character reactions, not just anywhere in its gap. A plan in three steps, cheapest first:
1. **See the moments (free, no AI). Built in PR 69:** the film is searched once in the background (ffmpeg; `server/services/moments.ts`, kept in the file's metadata). Each description's timing panel shows "Start at a moment" chips: a cut (start there) or a sound hit (start 0.3 s after it). A chip moves the whole line if it fits there, else only its In, through the normal timing rules. A line whose voice starts on a loud sound shows a small amber note. Tunable: `CUT_SCENE_SCORE`, `HIT_JUMP_DB`, `HIT_BELOW_LOUD_DB`. **Tuned (PR 70, Dec 6, 2026)** on the first 5 minutes of three public-domain films chosen by the owner (documentary and commercial/education first): a NASA education film (*Real World: NEEMO*), an industrial documentary (*Steel: A Symphony of Industry*, 1936) and an educational film (*The Procrastinator*, 1952). Findings:
     - **Cuts:** the 0.3 setting found 109 / 41 / 13 cuts; checked by eye, cuts just above it were real, so it stays (research job 027 suggested 0.4). Old black-and-white film misses some soft cuts (about 5 of 8 between 0.2 and 0.3 were real): **later**, an adaptive detector (PySceneDetect `detect-adaptive`) for archive footage.
     - **Sounds in the gaps:** narrated films have few (1–3 per 5 minutes), so the 9 dB rule stays.
     - **Sounds under dialogue:** hundreds of jumps were the narrator starting a sentence. They are now **hidden unless the writer ticks "Also sounds under dialogue"** (owner's choice, remembered per browser) and must jump 15 dB to count. The stem splitter below is the real fix.
     - **Later (owner, Dec 6, 2026): tune on the other kinds of programmes:** drama and film (Sintel, Tears of Steel), animation and kids', sport and live events, music videos, trailers and ads, lectures and screen recordings.
   **Next:** markers on the video's progress bar. Original plan:
   - Find shot changes with ffmpeg (scene detection) and loud sound moments (hits, door slams, music stings) from the original audio.
   - Show both as markers on each line's timeline in the editor.
   - Add a "Snap In to the next cut" or "just after the sound" button.
   - Add a check that flags a description starting over a loud sound effect or inside a reaction (a breath or laugh found by the transcription).
   - **Stem splitter on upload (owner's idea, Dec 6, 2026):** split the original sound into dialogue and M&E (music and effects) when a video comes in, with an open-source model (Demucs-style source separation; the research job 027 checks which run on a CPU-only server and how long a 5-minute clip and a 2-hour film take).
     - **Clean dialogue track:** silences between lines are easy to find, so dialogue In/Out times get tighter (better gaps for descriptions, better subtitle timing).
     - **M&E track:** the moments detector looks for sound hits there instead of in the full mix, so speech no longer hides or fakes a hit.
     - **Also useful later:** ducking only the dialogue under a description, and an M&E stem for dub and AD deliveries when a client has none.
     - **Cost and size:** separation is heavy, so it runs as a background job (maybe on a bigger worker, or only on request) and the stems are kept in S3 (private, like the video).
     - **Decision for the owner when building:** automatic on every upload, or a button per project (money: server time).
2. **Split long lines (free):** a description with two actions ("She draws her sword. The dragon lands.") can be voiced as two pieces, each placed at its own moment. The words stay as written; only where they are heard changes. The final check makes sure each piece still fits.
3. **AI sync check (optional, cost shown first, like the AI review score):** send a few frames around a line to a vision model. It answers whether the action is on screen when the voice starts and suggests a better In time. The owner accepts or skips each suggestion; nothing moves by itself.
- **Netflix rule kept:** don't describe an action before it happens (no spoilers), so snapping suggests times at or after the moment, never before.
- **Delegation:** a short OpenAI agent research job on open-source shot and sound-event detection (PySceneDetect, ffmpeg scdet, audio onset detection) and how professional AD writers time lines. Then Claude builds step 1.

### Screen sizes and mobile (planned Dec 5, 2026)
- **Step 1 (done):** a drag bar between the script and the video (remembered per browser, double-click resets, arrow keys work). The toolbar toggles moved into a Settings menu, the SRT and JSON exports into a More exports menu, and line buttons wrap instead of being cut off.
- **Step 2:** three layouts by window width: wide side by side, medium with the video pinned on top and collapsible, phone layout.
- **Step 3:** the same for the Library, Upload, Cast and Testers pages. Check at 4 widths, keyboard-only use and 200% zoom (WCAG 1.4.10 Reflow).
- **Phone fixes (PR 60, Dec 6, 2026, from the owner's iPhone test):** editor toolbar on its own row with arrows beside it (no longer covering icons), nothing wider than the screen, account bar folded into a round button, home header without the tagline on phones, Library card buttons in workflow order (Cast, Auto, Open editor), "Script added" shown in green, Open editor waits while Auto prepares, time left on Auto's progress, "Loading take N…" when a take is only being fetched, and no play on a card tap on touch screens.
- **Playback speed (owner, Dec 6, 2026):** P1 (built in PR 61): keep each take's audio on the device and fetch the next lines ahead, jump the video while the audio loads, and fetch less on phones and in Data Saver. P2 (later, roadmap): keep a compressed copy of each take (AAC, the format iPhones handle best; Opus has had Safari bugs) next to the WAV, about 6x less data per line; a few cents a month in S3. Fast-start video is I0 under Intelligent ingest.
- **Mobile M1:** phone review mode, one line at a time with big Play, Approve and Comment buttons, built for VoiceOver and TalkBack. **M2:** add to home screen (PWA). **M3:** store apps through Capacitor, only if partners ask. Test media playback on a real iPhone: home-screen apps on iOS 26 had audio and video resume bugs reported.

### App in other languages (L0–L2 built Dec 5, 2026; Spanish only for now, owner's decision)
- **Built:** react-i18next with English texts as keys (`client/src/i18n/`), Spanish in `locales/es.json` (AI first draft, "tú", Latin American Spanish, fixed glossary: audiodescripción, toma, reparto, pausa, locución). Language button on the sign-in page, the home page header and the bottom bar; the choice is remembered in the browser; `<html lang>` follows it so screen readers switch voice. Dates follow the language. `scripts/i18n-extract.cjs` wraps new texts; the test `app-language.test.ts` fails if a text is not wrapped or has no Spanish.
- **Not yet:** messages that come from the server (errors such as "Wrong name or password.") are still English; the choice is per browser, not saved on the user's account; decimals stay "2.6" (Mexico style). The owner reviews the Spanish before testers see it.
- **Original plan:**
Separate from translating descriptions: this is the app's own buttons and messages.
- **L0:** pull every user-facing string into message files (react-i18next, free, open source), with English as the source. Plain-language rules apply to every language.
- **L1:** a language button on the home page and in the header. The choice is remembered per user, and the browser language is used the first time. Spanish first (US and Latin America), matching the translation roadmap.
- **L2:** dates, numbers and durations shown in the chosen language's format; a check that every string has a translation; longer languages tested so the layout doesn't break.
- **Who translates:** an AI first draft, then a fluent person checks it before release. The owner reviews Spanish.
- **Owner's decisions:** which languages after Spanish; whether the marketing home page and the app share one switch.

## One rules engine, two products (owner: explore, Dec 7, 2026; build after Update 86)

Half exists: AD rules (`shared/timing.ts`, `retime.ts`, `final-check.ts`) and subtitle shaping to Netflix English
(`shared/subtitle-spec.ts`, used by the subtitle download). Shot cuts come from the moments detector. Netflix per-locale
limits (60+ languages) are in `docs/marketing/2026-12-06-021-netflix-localization-delivery-research.md`, Appendix 2.

- S1 One core: shared Rule / Issue / Profile / report shape for AD and subtitle checks. No visible change.
- S2 Languages as data: es-419, es-ES, fr, pt-BR, ... with separate subtitle and SDH reading speeds.
- S3 Shot-change rule from detected cuts (verify Netflix's exact frame windows first).
- S4 "Check a subtitle file": upload SRT/VTT + video, QC report and a fixed copy (timing and line breaks only, words untouched).
- Could become the shared localization core (subtitles, dubbing); moving it into code shared with other projects needs the owner's yes.
- **S5 Broadcast closed captions: SCC (CEA-608), English and Spanish** (owner, Dec 7, 2026: the employer exports many SCC files for broadcast, on both the English and the Spanish side). Nothing is built yet. **Order (owner chose, Dec 7, 2026): build right after S1**, before S2–S4. Plan:
  - **Export SCC** from any project's captions: pop-on by default (roll-up and paint-on later), 29.97 drop-frame timecode, a channel per language as the broadcaster's spec says (commonly CC1 English, CC3 Spanish). Also offer an **SCC of the AD text** for broadcasters that ask for it.
  - **A "Broadcast CC (608)" profile** in the rules engine: 32 characters a row, up to 4 rows (2 for most pop-on), row placement that avoids lower-third graphics, speaker IDs, ♪ for music and [brackets] for sounds, and the FCC caption-quality points (accurate, in sync, complete, well placed).
  - **608 timing gotcha:** 608 sends only 2 characters per video frame, so a pop-on caption has to be loaded before it shows. Captions too close together don't fit. The writer computes the load time and the check flags captions that can't be sent in time.
  - **Spanish characters:** á é í ó ú ñ Ñ ç are in the basic set; ¿ and ♪ are "special" characters; ¡ and the capitals Á É Í Ó Ú Ü are "extended" characters, which some decoders drop. The writer sends a plain fallback letter first, as the standard allows, so an older decoder still shows a readable letter.
  - **Import SCC** as a script (for the employer integration, I3, when their subtitling output is SCC), using the Update 86 drift check.
  - **Proof, not hope:** every exported SCC is decoded again (ffmpeg's 608 decoder or libcaption) and compared with the source text in tests, with a Spanish test file full of accents, ñ, ¿ and ¡.
  - Later: 708 (digital) captions embedded in the video file, and MCC files.
  - Shared-core candidate: the SCC reader and writer belong in the subtitle core.

## Way down the road: a development hub (owner's idea, Dec 7, 2026)

The private "Claude replies" page grows into one hub for managing development across all the owner's projects:
every project listed with a link to its own replies page, each one's roadmap, "You are here" and Go now visible
in the same layout, plus a combined "waiting on you" list. Step 1 (done): a portable blueprint,
`docs/ops/replies-hub-blueprint.md`, the owner gives to Claude in another project to build the same page.
Later: one hub page that reads each project's summary. No shared code between projects without the owner's yes.

## Tidy-up and file naming (owner asked, Dec 7, 2026)

Naming rule for internal files (Drive, Colab, renders, decks): `nc_<area>_<topic>_<yyyy-mm-dd>[_v2][_PRIVATE].<ext>`,
lowercase, hyphens, no spaces. Areas: sales, legal, colab, voice, demo, specs, marketing, ops, archive.
Code keeps its own conventions; repo docs use `docs/<area>/<yyyy-mm-dd>-<topic>.md`.

Drive layout under "AI Audio Describer": Sales, Legal (private), Colab, Voice (private), Demo, Specs,
Claude Chat docs (only what Claude reads), Archive (the Replit-era copy stays whole: it is 2025 evidence).
The file-by-file checklist is the private Drive doc "NarrateCue tidy-up checklist (PRIVATE)" (names stay out of the repo).
The Drive connector can't move or trash files it didn't create, so the owner does the Drive moves; Claude does the repo.

- T0 (urgent, owner, $0): deactivate the old Replit-era AWS key whose file is in `attached_assets/` (done when the key is inactive).
- T1 (done, Update 85; Claude, one PR, owner's yes: structural): remove `attached_assets/` and `replit.md`; dedupe `docs/marketing/`
  (task file + result pairs), move research into `docs/research/`; move employer, raise and partnership docs out of the
  repo into private Drive; one git-ignored `scratch/` folder; add the naming rule to the runbook and CLAUDE.md.
- T2 (owner, ~15 min): Drive moves and deletions from the checklist.
- T3 (ongoing): new files follow the rule; Colab zips land in Drive "Colab".

## Things to verify before relying on them

Several numbers above come from vendor pages or secondary sources: OpenAI
deprecation dates, ElevenLabs speed range on the TTS endpoint, vendor prices,
ADA Title II applicability details. Each is checked against the primary
source at the point it is implemented.

## Sources

- ViDscribe (CHI EA '26): https://pmc.ncbi.nlm.nih.gov/articles/PMC13157971/
- AutoAD III and CRITIC: https://arxiv.org/abs/2404.14412
- AutoAD-Zero: https://arxiv.org/abs/2407.15850
- Shot-by-Shot: https://arxiv.org/abs/2504.01020
- StrAD: https://arxiv.org/abs/2608.12549
- Describe Now (DIS '25): https://dl.acm.org/doi/10.1145/3715336.3735685
- "Better Than Nothing" or Not Enough?: https://dl.acm.org/doi/full/10.1145/3663547.3759702
- RNIB AI AD evaluation (Aug 2025): https://media.rnib.org.uk/documents/AI-Generated_Audio_Description_Report_August_2025.pdf
- Gemini video understanding: https://ai.google.dev/gemini-api/docs/video-understanding
- OpenAI speech to text: https://developers.openai.com/api/docs/guides/speech-to-text
- ElevenLabs timestamps: https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps
- ElevenLabs speed: https://elevenlabs.io/docs/help-center/product/core-capabilities/text-to-speech/can-i-change-the-pace-of-the-voice
- Netflix AD Delivery Specification: https://backlothelp.netflix.com/hc/en-us/articles/360060568773-Audio-Description-Delivery-Specification
- Netflix Dubbing and AD Archival Specs: https://backlothelp.netflix.com/hc/en-us/articles/360002110287-Dubbing-and-Audio-Description-Archival-Asset-Specifications
- AD dip values study (CNAM, 2023): https://www.cnam.ie/app/uploads/2023/06/20230619_Investigating-a-Standardised-Approach-to-Setting-Audio-Description-Dip-Values_vFINAL-1.pdf
- ITU-R BS.2434 (loudness): https://www.itu.int/dms_pub/itu-r/opb/rep/R-REP-BS.2434-2018-PDF-E.pdf
- WCAG technique H96: https://www.w3.org/WAI/WCAG22/Techniques/html/H96.html
- AD support in HTML video: https://adrianroselli.com/2023/12/ad-support-in-html-video.html
- Extended AD (Brightcove): https://studio.support.brightcove.com/ai-features/content-suite/extended-audio-description.html
- FCC AD expansion: https://www.commlawcenter.com/2026/12/audio-description-requirements-expand-to-nielsen-television-designated-market-areas-121-to-130-on-january-1.html
- ADA Title II extension: https://www.federalregister.gov/documents/2026/04/20/2026-07663/extension-of-compliance-dates-for-nondiscrimination-on-the-basis-of-disability-accessibility-of-web
- S.4322: https://www.congress.gov/bill/119th-congress/senate-bill/4322/text/is
- EAA and AV media: https://www.taylorwessing.com/en/interface/2025/media-hot-topics-2025/access-to-audiovisual-media-services-under-the-european-accessibility-act
- UNE 153020: https://accessibilitas.es/en/2019/08/une-1530202005-audio-description-for-people-with-visual-disabilities-requirements-for-audio-description-and-preparation-of-audio-guides/
- Vendor pricing comparison: https://synchrogen.app/audio-description-vendors

### Localization know-how carried into NarrateCue (brief Dec 6, 2026; owner approved Dec 7, 2026)
From the owner's own localization methods (general know-how only: no client names, word lists, templates, contacts or rates in the app, the repo or the OpenAI agent).
- **Order approved by the owner:** (1) line breaks that never strand a small word, **built in PR 71**; (2) next PR: a word list and its check, plus a test that locks imported subtitle timecodes and cue counts byte for byte; (3) then a QC report download (MQM-style score, problems graded Critical / Major / Minor, open decisions) and a voice-talent script export (timecode, text, pause marks `//` short, `--` medium, `[PAUSA]` dramatic) with a lock after approval.
- **With translation:** per-language speaking rates (the one table in `shared/constants.ts`), learning from reviewer edits (suggested word-list entries, each approved by a person), flagging names the transcript wasn't sure of instead of guessing.
- **Later:** read the on-screen text (OCR; a description quoting it must match word for word; matched by time ±3 s and at least 2 shared words), a locked reference text (a quote must match its licensed source word for word), a client review link with numbered notes at a timecode.
- **Word list (owner, Dec 7, 2026):** tied to a **client account or a private user**, not to one project, so several projects share it. Entries: preferred term, words to avoid, register (tú/usted), names kept as they are. The editor underlines a mismatch and the Final export check lists it; it **never replaces a word by itself**. Matching ignores articles and grammar changes (noun vs verb) and keeps short names. **The developer can read the lists to keep training the app.** *Decision / data rule for the owner and the lawyer:* this needs the client's or user's consent in the terms of use (what is read, by whom, for what), and a client's list must never be shown to another client.
- **Target market added (owner, Dec 7, 2026): faith and ministry programming** (weekly sermon programmes, scripture on screen, Spanish and Italian), next to education and the public sector. The word list, on-screen text check and locked reference text make NarrateCue a strong fit. Pitching to the owner's employer's existing clients is a lawyer question (private notes).

