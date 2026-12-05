# Full walkthrough review — 5 Dec 2026

One project taken from sign-in to export, the way a new writer would. This
was a local copy of the app, with a 40-second test clip, a laptop-sized
window (1366×768) and screenshots at every step. Ratings: **🔴 blocks the
job**, **🟠 confusing or easy to get wrong**, **🟡 polish**.

What couldn't be tested locally: Amazon Transcribe and AI drafting need
the cloud (the local copy has no route to them), so those steps used a
script file and a hand-typed description. The live site does them.

## The big picture

The core works: upload, transcript, cast, descriptions, timing checks,
voice preview and the project zip. **The journey has no clear end.** The
mix engine (voice ducked under the programme, delivery loudness) is built
and tested but has **no button in the app**. A writer can't get a finished
described video or audio track from the app yet. They get SRT files and a
script. That is the single biggest gap between "promising tool" and
"product".

The second theme: **the app doesn't say where you are in the job**. A
first-time user sees a dashboard of system status tiles, then a long editor
full of toggles. Nothing says "step 3 of 6: write descriptions".

## Step by step

### 1. Sign in
- 🟡 The product name differs in three places: "AI Audio Describer" (sign
  in), "AI Audio Description" (header), app.narratecue.com (address).
  **Owner decision: the name.**
- 🟡 The sign-in page is a bare box. A one-line welcome ("Describe your
  video for blind and low-vision audiences") and the brand mark would make
  it feel like a product.

### 2. Library (home)
- 🟠 The top row is for developers: "AWS S3 Disconnected", "OpenAI API
  Inactive", "Storage 0.0GB / 5GB". A writer can't act on any of it.
  Replace with a short "Your projects" header and a big **New project**
  button. Keep system health on an owner-only page.
- 🟠 Nothing says what to do first. For an empty library: "1. Upload a
  video → 2. We transcribe it → 3. Name the cast → 4. Write or draft
  descriptions → 5. Mix and export."
- 🟠 Project cards show internal words: "Transcript: Auto Generated /
  Custom Uploaded", "Edit Script". Better: "Transcript ✓ (Amazon) ·
  2 speakers · 14 of 22 descriptions written · last edited 2 h ago", one
  main button **Open**, and the rest under a "⋯" menu (Upload script,
  Cast, Delete).
- 🟡 "Upload Script" doesn't say what kind of file it wants. Add a small
  hint: "Premiere transcript (.txt) or captions (.srt)".
- 🟡 The sample project shows "Duration: 2:12" for a 40-second clip (old
  sample data). Real uploads show "Duration: Unknown" until processed. Read
  the length at upload (ffprobe already runs).
- 🟡 Delete sits next to the main button in bright red. Move it into the
  "⋯" menu, behind the confirmation it already has.

### 3. Upload
- 🟡 After a file is picked, the button reads "Add to Library". "Upload
  and transcribe" says what will happen. Transcription then starts on its
  own, which is good.
- 🟠 When transcription fails, the card says only "Connection error." It
  should say what to do: "Couldn't reach the transcription service. Try
  again in a minute; if it keeps failing, tell the owner."

### 4. Script import (new today)
- ✅ The SRT was placed by its timecodes: 4 lines, KEEPER and MARA as the
  cast, with a clear summary.

### 5. Editor: first impression
- 🟠 The toolbar has 10+ controls of equal weight. Group them:
  **Write** (Draft all, Cast), **Settings** (Children's content, Best
  quality, Auto-scroll) and **Deliver** (Download project, SRTs, JSON, Save
  all). Put Settings in a gear menu and Deliver in one **Export ▾** button.
  The narrow-window arrows (added today) help, but fewer buttons is better.
- 🟠 A 1-second gap (0:00→0:01) shows as a normal "Audio Description"
  card inviting text that can't fit. Grey out gaps too short to use ("too
  short to describe") or fold them away. The timing module already knows
  the minimum.
- 🟡 "Speakers" in the side panel just lists names. Clicking a name could
  jump through that person's lines, or open their Cast card.
- 🟡 "Playback Info" (segment 1 of 9, auto-scroll: active) is debugging
  information. Replace it with progress that matters: "Descriptions: 2 of 5
  written · 1 too long".

### 6. Cast
- ✅ Pictures, play-the-moment, merge and approve all work.
- 🟡 After approving, nothing points to the next step. A toast with a
  button, "Cast approved — Draft all descriptions?", would guide the
  writer on.

### 7. Writing a description
- 🔴 **Clicking "Click to add audio description…" opens the box but
  doesn't put the cursor in it.** Typing straight away goes nowhere. The
  same click also starts playback. Focus the text box on open.
- 🟠 "Listen" is offered on an empty description and then errors ("This
  description is empty"). Disable it until there is text.
- 🟠 The Netflix check is a separate pop-up, behind a button that appears
  only on hover, and Esc doesn't close it. Run the check as you type and
  show problems under the text box. The rules already run on save.
- 🟡 Character count, available time and estimated duration are useful.
  Show them as a small bar (green / amber / red) rather than "Characters:
  0/87 | Est. duration: 0.0s".
- 🟡 The voice picker sits on every description. A per-project default
  voice in Settings, overridable per line, keeps cards cleaner.

### 8. AI on one description (new today)
- ✅ Opens, drafts, can be edited, and saves on "Use this".
- 🟠 Error text is technical, e.g. "Failed to generate file URL: Could not
  load credentials from any providers". Show a plain message and keep the
  detail in the server log.

### 9. Voice
- ✅ Kokoro (free, local) renders a line, trims silence and speeds up
  within limits (tested earlier on real clips).
- 🟠 No "voice all" button: each line needs a separate Listen click. A
  "Render all voices" with a progress bar (like Draft all) is the step
  before the mix.

### 10. Mix and export
- 🔴 **No final mix in the app.** The engine is built (`server/services/mix.ts`:
  ducking, harsh-edge fades, loudness to delivery spec) but not wired in.
  Needed: a **Review & mix** page: play the programme with every
  description voiced and ducked, adjust the duck, then **Export**.
- 🔴 Exports are text only. The zip has SRTs, a readable transcript, the
  script JSON and the cast list. Missing:
  - described audio track (WAV, 48 kHz/24-bit, matching the source
    channels);
  - mixed programme audio;
  - a described video (MP4 with the mixed audio);
  - WebVTT `kind="descriptions"`.
  All are on the roadmap (items 22–24).
- 🟠 "Download project" and the SRT buttons sit in the toolbar with no
  sign of what's ready. An Export panel can show what each file is for:
  "For a broadcaster: WAV + SRT"; "For the web: MP4 + VTT".

## Housekeeping found along the way
- The old script editor page (`enhanced-script-editor.tsx`) is still in
  the app.
- Server routes from the old design are still live:
  - `/api/suggestions/*`
  - `/api/analysis/*`
  - `/api/generateAD*`
  - `/api/netflix-ad/generate`
  - `/api/ocr/*`
  Each is code that can break or cost money. Remove what the editor no
  longer uses.
- Some error messages pass raw server text to the screen.

## Suggested order
1. Quick wins (a day): focus the text box on open; disable Listen when
   empty; Esc closes pop-ups; plain-language errors; grey out tiny gaps;
   one name everywhere. **Done Dec 5, 2026, except the name (owner's
   choice pending).** Short gaps (under 1.5 s, `AD_TIMING.SHORT_GAP_SECONDS`)
   are folded and skipped by Draft all.
2. **Render all voices + Review & mix page + audio/video export** (the
   missing end of the journey; roadmap 20–24).
3. A welcoming Library: project cards with progress, a step guide, a
   simpler toolbar, a "what's next" nudge after each step.
4. Housekeeping: remove the old editor and unused routes.
