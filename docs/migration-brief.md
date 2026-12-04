# AI Audio Describer — Migration Brief and Build Plan

Dec 4, 2026 · @Paradigm Shifter · Moving AIAudioDescriber off Replit

## Bottom line

**AIAudioDescriber is worth moving.** It is not a toy prototype — it is a working TypeScript monorepo with a real processing pipeline, and the most valuable thing in it is not the code volume but the **domain encoding**: a 300-line implementation of the Netflix Audio Description Style Guide v2.5, an 8-rule professional validation layer, gap detection tuned to a 0.5-second professional threshold, and OCR-to-AD segment handling that most commercial vendors skip entirely. That is a year of localization knowledge written down as software. It would not come back from re-prompting.

**What the move actually involves is small.** The app is standard Node/React/Postgres — nothing Replit-specific except two Vite dev plugins and the `.replit` config file. There is no lock-in to escape, just a download.

**Three things to be clear-eyed about:**

1. **The pipeline stops one step short of a deliverable.** It produces a timed, validated, Netflix-compliant *script*, and a voice picker that writes a voice name to a segment. Nothing renders that voice. Nothing mixes a described track. There is no TTS service and no mix service in the codebase. Two new modules close that, and they are the two you are best qualified to spec.
2. **There are real defects, and one is a correctness bug that would embarrass you in front of a client.** See §5. None are hard to fix; all are much easier to fix with the code in a repo where tests can run.
3. **Three different speaking-rate constants are in use across the codebase.** Timing validation currently disagrees with itself depending on which code path runs. This is the single most important thing to fix first, because every timing guarantee in the product rests on it.

> **Scope discipline.** This stays a *production tool* that makes CaptionLabs faster and cheaper at audio description — not a second product launch. The CaptionLabs growth plan already has a content-engine MVP in front of J and a budget ask under $3,500. Keep this one internal and unglamorous until the AD service line has paying customers.

## Step 1: get the code out of Replit

Do this first. Everything else in this brief assumes the repo exists.

### Option A — download the zip (fastest, \~2 minutes)

1. Open **AIAudioDescriber** at `replit.com/@paradigmshifter/AIAudioDescriber`.
2. In the Files panel, click the **three-dot menu** at the top.
3. Choose **Download as zip**.
4. Unzip it somewhere permanent — not Downloads. Something like `~/Projects/ai-audio-describer`.
5. Delete `node_modules/` if it came along, plus the junk from testing: `uploads/`, `thumbnails/`, `ocr/`, `attached_assets/`, and the stray `_audio.mp3uploads/` folder in the root.
6. Attach the folder here (desktop app, **+** menu → **Add folder**) or hand it to Claude Code.

### Option B — push to GitHub (better if you want history and a backup)

1. In the Replit workspace, open the **Git** pane in the left sidebar.
2. **Connect to GitHub**, authorize, and create a new **private** repo named `ai-audio-describer`.
3. Commit and push.
4. Clone it locally. From then on the repo is the source of truth and Replit is just an old copy.

**Option B is worth the extra three minutes.** It gives you version history, a backup that isn't tied to a Replit subscription, and a clean place to branch from when we start changing things. If the work is going to live in Claude Code, you want git anyway.

### Before the first commit, add a `.gitignore`

The repo has one, but confirm it covers these — some of them held nearly 200MB of OCR cache at one point:

```
node_modules/
dist/
.env
.env.local
uploads/
thumbnails/
ocr/
attached_assets/
*.mp3
*.mp4
*.wav
eng.traineddata
```

`eng.traineddata` is the Tesseract English model — about 15MB, and it redownloads on install, so it does not belong in git.

### What you can safely drop in the move

- `.replit`, `replit.md`, and the two `@replit/vite-plugin-*` dev dependencies. Nothing else references them.
- `attached_assets/` — old uploads from testing.
- `jest.config.js` and the existing tests only if you are replacing them; the test infrastructure is thin (replit.md notes 5 of 6 passing, which means one has been failing for a while).

### What must not be lost

These are the files carrying the actual intellectual property. I read each one directly from the Replit workspace to confirm it is intact:

| File | Why it matters |
| --- | --- |
| `server/services/netflix-ad-standards.ts` | The Netflix v2.5 implementation. Interfaces, the full standards object, the validator, and the compliant-prompt generator. Also contains the **mix spec** for the service that doesn't exist yet |
| `server/services/enhanced-ad-generator.ts` | The GPT-4o generation path, including the long system prompt that encodes the WHO/WHAT/WHEN/WHERE/HOW framework |
| `server/services/ad-validation.ts` | The 8-rule professional validation layer with severities, auto-fixes, and batch validation |
| `server/services/speaker-detection.ts` | Pitch/timbre/silence analysis with confidence scoring |
| `server/services/ocr-service.ts` | Tesseract pipeline with text-type classification |
| `server/services/transcript-analysis.ts` | Scene, genre, mood, and narrative analysis that feeds description context |
| `server/services/ai-suggestion-engine.ts` | The multi-category suggestion system |
| `shared/schema.ts` | Drizzle schema — needs changes (§5) but is the data model |

If anything goes wrong in the move, those eight files are what to recover first. The React client is the most replaceable part of the codebase.

## What's actually built

Verified by reading the source, not by trusting the changelog. `replit.md` documents through January 2025; the workspace was last touched 4 December 2026, so treat the changelog as a floor rather than a description of current state.

### Stack

React 18 + Vite + TanStack Query + wouter + shadcn/Radix + Tailwind on the front. Express + TypeScript (ESM) + Drizzle ORM + Neon serverless Postgres on the back. Multer for uploads, AWS SDK v2 **and** v3 both present, fluent-ffmpeg with `@ffmpeg-installer/ffmpeg`, Tesseract.js v6, OpenAI SDK v5.10.

### The processing pipeline, stage by stage

| Stage | Where | State |
| --- | --- | --- |
| Upload, validate, store | `routes/`, `services/s3.ts` | Working. Audio and video, 500MB cap, MIME validation, S3 with presigned URLs |
| Audio extraction from video | `services/video.ts` | Working. ffmpeg with libmp3lame and a WAV fallback |
| Transcription | `services/openai.ts` | Working. Whisper in `verbose_json` for per-segment timing |
| Speaker detection | `services/speaker-detection.ts` | Working. Pitch, timbre and silence analysis with confidence scoring; interactive naming dialog in the UI |
| Dialogue gap analysis | transcription path | Working. Identifies insertion windows; 0.5s professional threshold |
| Thumbnail extraction | `services/video.ts` | Working. 320×240 frames at segment starts, emotion-tagged |
| OCR / on-screen text | `services/ocr-service.ts` | Working. Tesseract with confidence thresholds and type classification (title, subtitle, caption, graphic, other); becomes its own segment class |
| Transcript analysis | `services/transcript-analysis.ts` | Working. Genre, mood, setting, visual style, narrative structure, speaker-name suggestions |
| AD generation | `services/enhanced-ad-generator.ts` | Working. GPT-4o, JSON mode, temp 0.6, returns description plus alternatives and compliance notes |
| Netflix compliance scoring | `services/netflix-ad-standards.ts` | Working, with caveats (§5) |
| Professional validation | `services/ad-validation.ts` | Working. 8 rules across timing, content, and language, with severities and auto-fixes |
| Script editing with video sync | `client/` | Working. Two-column editor, bidirectional sync, auto-scroll, click-to-jump, colour-coded segment types |
| Export | `routes/script.ts` | Working, limited. `.srt` and `.json` only |
| **Voice rendering (TTS)** | — | **Does not exist** |
| **Audio mixing** | — | **Does not exist** |

### The thing worth understanding about the Netflix file

`netflix-ad-standards.ts` is not a config file with a marketing label on it. It encodes:

- A **priority order** for what to describe when time is short — plot-critical dialogue, then main-character actions, then relevant supporting characters, then essential visuals, then setting, then secondary detail.
- **Person-first language enforcement** and explicit instructions to avoid assumptions about race, ethnicity, or gender identity.
- **Genre-specific handling**: age-appropriate vocabulary and direct audience address for children's content; respect for dramatic pauses and silence in horror and suspense.
- **Voicing standards**: casting by age, quality, and accent; matching volume, pace, rhythm, and emotional tone.
- **Technical requirements**, which matter enormously for the work still to be done: `centerChannelMix: true`, `dipCenterChannelOnly: true`, and a **dip range of −6 to −12 dB**.

That last line is the specification for the mixing service that hasn't been written. The standard was captured; the implementation just stops before it. For anyone who has mixed a described track in Pro Tools, that is a short walk.

### Routes

`ai-suggestions.ts` · `analysis.ts` · `generateAD.ts` · `library.ts` · `netflix-ad.ts` · `ocr.ts` · `script.ts` · `transcribe.ts` · `workflow.ts`

Plus middleware for error handling, request logging, and async safety. The structure is reasonable — service layer separated from routes, shared types across client and server. It will survive the move without restructuring.

## Where the pipeline stops

&#91;embedded content: AD pipeline · 7 stages built, 3 still to build\]

Everything above the dashed line runs today. Everything below it has to be written.

### Why that split is good news

The stages that exist are the ones that are **hard to get right and slow to do by hand**: finding every gap long enough to hold a description, knowing which visual information is plot-relevant, writing to a professional standard, and checking the result against it. That is the expensive part of an audio description job, and it is the part a captioning shop without localization depth would have to hire for.

The stages that are missing are the ones **you already do every day**. Rendering a voice is an ElevenLabs call or a booth session. Mixing a described track — ducking the programme audio under the narration and encoding a secondary track — is a Pro Tools session you have run hundreds of times. The codebase even has the spec written down: dip the centre channel only, −6 to −12 dB.

### What this means for the two missing modules

They do not need to be clever. They need to be correct and repeatable:

- **Render voice** takes a segment's text, voice selection, and target duration, and returns an audio file that fits the gap. The interesting constraint is that TTS output length is not perfectly predictable, so this needs to measure what came back and either re-render at an adjusted rate or report that the description must be shortened. That feedback loop into the editor is the feature that makes the whole tool worth using.
- **Mix and encode** takes the programme audio and the rendered segments with their timestamps and produces a described track. ffmpeg is already a dependency; `sidechaincompress` or a scripted gain envelope handles the duck. Output as a separate audio file first — muxing into a secondary audio track in the container comes later and is a delivery-format question, not a mixing one.

**Neither is a research problem.** Together they are a focused week, and they convert the tool from something that produces a document into something that produces a deliverable.

## Defects found during extraction

These came out of reading four files. A full pass will find more. Ranked by what they cost you.

### 1. Three different speaking rates — fix this first

The codebase uses three incompatible constants for how fast narration is spoken, and which one applies depends on which code path runs:

| Location | Rate | Used for |
| --- | --- | --- |
| `netflix-ad-standards.ts` → `validateTimingConstraints` | **2.5 words/second** | Netflix compliance timing check |
| `enhanced-ad-generator.ts` system prompt | **2.5 words/second** | Word cap given to GPT-4o |
| `ad-validation.ts` → Gap Duration Compliance | **25 characters/second** | The professional validation rule |
| `ad-validation.ts` → Character Count Standards | **15–25 characters/second** | Min and max length bounds |
| Documented generator path (per `replit.md`) | **2.8 words/second, 18 chars/second** | A third standard again |

A description can pass one validator and fail another on the same gap. Worse, the auto-fix in `ad-validation.ts` truncates to the character-based limit while the generator wrote to the word-based limit, so **the auto-fix can cut a description that was correctly sized.**

**Fix:** one constant, in `shared/constants.ts`, derived once. Pick characters per second — it is more robust across languages than words per second, which matters the moment this touches Spanish. Every validator and every prompt reads from that one value. This is a half-day change and it makes every timing guarantee in the product true for the first time.

### 2. The schema stores times as integer seconds

```
startTime: integer("start_time").notNull(), // in seconds
endTime: integer("end_time").notNull(),     // in seconds
```

The entire product reasons about **sub-second** timing — the gap threshold is 0.5s, the buffer is 0.2s, Whisper returns millisecond precision — and then rounds it all to whole seconds on write. A description placed at 12.4s is stored as 12. On a tight gap that is the difference between fitting and talking over dialogue.

**Fix:** migrate `start_time` and `end_time` on `script_segments` to `numeric` or to integer **milliseconds**. Milliseconds are the safer choice: no floating-point comparison problems, and it is what every broadcast format expects. This is the one change that genuinely needs care, because existing rows have to be converted.

### 3. The feet-to-metres replacement is factually wrong

In `enhanced-ad-generator.ts`, `applyNetflixPostProcessing`:

```
enhanced = enhanced.replace(/(\d+) feet/gi, '$1 meters');
```

This **relabels the unit without converting the number.** "20 feet" becomes "20 meters" — a description that tells a blind viewer a distance is more than three times what it actually is. It is a factual error introduced automatically, invisibly, into an accessibility deliverable. If that shipped to a client it would be very hard to explain.

The same function has `football field` → `soccer field`, which silently changes the meaning of American content, and `/blind (\w+)/gi` → `'$1 who is blind'`, which turns "blind spot" into "spot who is blind."

**Fix:** delete `applyNetflixPostProcessing` entirely. Every transformation in it is either wrong, unnecessary (GPT-4o already writes present tense when the prompt says so), or a judgement call that belongs to the human editor. Mechanical find-and-replace on prose written by a language model adds risk and removes nothing. If you want the verb-strengthening suggestions, surface them to the editor as suggestions — do not apply them silently.

### 4. The past-tense detector fires constantly on false positives

In `ad-validation.ts`:

```
const pastTensePatterns = [/\b\w+ed\b/, ...]
```

This matches **red, bed, shed, sacred, hundred, crowded, named, tired, curved, pointed, bearded** — a large share of ordinary descriptive vocabulary, and particularly the words an AD writer uses. The writer will see a present-tense warning on nearly every segment and will quickly learn to ignore all warnings, which defeats the validation layer entirely.

The same bug is in the generator's `/(\w+)ed\b/g` replacement, which is only harmless because its lookup table has ten entries and it no-ops otherwise.

**Fix:** drop the regex approach. Either check against a list of known irregular and common past-tense verbs, or let the model do it in a validation pass. A warning system that cries wolf is worse than no warnings.

### 5. The profanity rule contradicts the Netflix standard it sits next to

`ad-validation.ts` has a "Professional Content Standards" rule that hard-fails any description containing a short list of profanity. But Netflix v2.5 — implemented in the very next file — lists **censorship avoidance** as a quality requirement, and the AD writer's job is to describe what is on screen, including a scene where a character's shirt carries profanity.

**Fix:** downgrade to `info` severity, or scope it to children's content via the genre flag that `netflix-ad-standards.ts` already carries.

### 6. Public-read ACLs on client media

`replit.md` records that a **public-read ACL option** for S3 objects was added, modelled on an example. If that path is reachable for real uploads, client media — unreleased sermons, pre-broadcast programming, patient-education video — could be sitting on a publicly addressable URL.

**Fix:** audit every `putObject` call, remove the public-read option, and serve everything through presigned URLs with short expiry. The code already has `@aws-sdk/s3-request-presigner` as a dependency. Do this before any client content goes near the tool, and before you write the data-handling statement the CaptionLabs plan calls for.

### 7. Two AWS SDKs, and in-memory storage in a database-shaped app

`aws-sdk` v2 and `@aws-sdk/client-s3` v3 are both dependencies. v2 is in maintenance mode. Pick v3 and drop the other — it is dead weight and a second surface for credential handling.

Separately, `replit.md` notes `DATABASE_URL` is set but "using in-memory storage for development." Confirm which `storage.ts` path is live. An in-memory store that looks like a database is how a day of work disappears on restart.

> **None of these are reasons not to move the project.** They are the normal residue of building fast in a browser IDE without tests. They are listed here because fixing them is much easier in a repo with git and a test runner than it was in Replit — which is most of the argument for moving.

## Target architecture after the move

Keep the stack. It is a sensible choice and rewriting it would throw away the only thing that matters — the domain logic. What changes is the environment around it.

| Concern | On Replit | After the move |
| --- | --- | --- |
| Source of truth | The Replit workspace | A private GitHub repo |
| Running it | Replit's always-on container | `npm run dev` locally; deploy later, when there is something to deploy |
| Database | Neon serverless (keep) | Neon for shared work, or local Postgres via Docker for development |
| File storage | S3 bucket `ai-audio-description-uploads` | Same bucket, presigned-only access, lifecycle rule to expire temp objects |
| ffmpeg | `@ffmpeg-installer/ffmpeg` plus a system package | Keep the npm installer; it makes the project portable |
| Secrets | Replit Secrets | `.env` locally, gitignored; a real secret store if it is ever hosted |
| Tests | One Jest config, thin coverage, one failing | Jest kept, with tests on the timing math first |
| Dev loop | Browser IDE | Claude Code against the repo |

### What to add that does not exist yet

- **`shared/constants.ts` as the single source of timing truth.** It already exists as a file; make it authoritative. One speaking rate, one buffer, one minimum gap, one maximum description length formula. Everything imports from there.
- **Tests on the timing math, before any new feature.** Given a gap of *n* seconds, what is the maximum description? Given a description, does it fit? These are pure functions with no I/O, they are the heart of the product, and they are currently wrong in three different ways. They are also the easiest thing in the codebase to test.
- **A `docs/` folder** with this brief in it, so the reasoning travels with the code.
- **A `CLAUDE.md`** at the repo root so Claude Code picks up the conventions automatically — the timing constant rule, the "no silent text transformation" rule, and the Netflix standard as the reference for AD output.

### What to deliberately leave alone for now

- **Authentication.** It is thin, and that is fine while this is a single-operator internal tool. It becomes urgent the moment a client logs in, and not before.
- **The React client.** It works. Do not redesign it while the backend is in motion.
- **Multi-tenancy, billing, user management.** All of these are product features for a business decision that has not been made (§10). Building them now is how the tool stops being useful.

## Build order

Sequenced so that each step is verifiable before the next one depends on it. Effort estimates assume you are steering and the coding is handed off.

### Phase 0 — Land it (half a day)

1. Export from Replit, push to a private GitHub repo, clone locally.
2. `npm install`, confirm it builds and the dev server starts.
3. Strip the Replit-specific dev plugins and `.replit`.
4. Write `.env` from the variable list in §9, confirm S3 and OpenAI connect.
5. Commit. **This commit is the safety net** — everything after it is reversible.

### Phase 1 — Make the timing honest (1–2 days)

6. Consolidate every speaking-rate constant into `shared/constants.ts`.
7. Write tests for the timing functions. Make them pass.
8. Migrate `script_segments.start_time` and `end_time` to milliseconds, with a conversion for existing rows.
9. Delete `applyNetflixPostProcessing`.
10. Fix the past-tense regex, downgrade the profanity rule.

**Nothing new gets built until this phase is done.** Every feature added on top of inconsistent timing inherits the inconsistency, and the two modules in Phase 3 depend entirely on timing being correct.

### Phase 2 — Close the security gap (half a day)

11. Audit every S3 write, remove public-read, move to presigned URLs with short expiry.
12. Drop `aws-sdk` v2.
13. Confirm which storage path is live; if it is in-memory, wire it to Postgres properly.
14. Add a lifecycle rule on the bucket so temp media expires.

### Phase 3 — The two missing modules (about a week)

15. **`services/tts.ts`** — takes segment text, voice ID, and target duration; returns an audio file plus its measured duration. Needs a re-render or report-back loop when the output overruns the gap. ElevenLabs first since you already work with it; keep the interface provider-agnostic so a booth recording can be dropped in as the same kind of artefact.
16. Surface overrun back into the script editor as a per-segment warning with the measured number, not an estimate. **This is the feature that makes the tool genuinely better than doing it by hand** — nobody else tells the writer the real spoken length before the mix.
17. **`services/mix.ts`** — takes programme audio plus rendered segments with timestamps; ducks the programme under each description and returns a described audio track. ffmpeg is already there. Follow the spec already in `netflix-ad-standards.ts`: centre channel only, −6 to −12 dB.
18. Extend export: described audio track as a file, and the script as WAV-plus-marker-list for Pro Tools so a human mix stays an option.

### Phase 4 — Make it usable on real jobs (ongoing)

19. Batch processing — a folder of files, not one at a time.
20. Per-client voice and terminology presets, the same lexicon idea as the captioning side.
21. Descriptive-transcript export, which is nearly free from the data already held and is a sellable deliverable in its own right.

> **Stop after Phase 3 and use it on a real job before building Phase 4.** One paid audio description delivered end to end through this tool will teach you more about what it needs than any amount of planning. It will also tell you whether the economics in the CaptionLabs plan hold up.

## The seed prompt

Once the repo is on disk and attached, open with this. It is written to orient a fresh session fast and to stop it from wandering into a rewrite.

```
This repo is AIAudioDescriber, just moved off Replit. It is an AI audio
description platform: it ingests video, transcribes with Whisper, detects
speakers and dialogue gaps, runs OCR for on-screen text, generates audio
descriptions with GPT-4o against the Netflix Audio Description Style Guide
v2.5, validates them against professional rules, and lets a human writer
edit the result in a script editor synced to the video.

I am a localization and dubbing director, not a coder. I steer and approve;
you write the code. Explain decisions in plain language and tell me when a
choice is mine to make rather than yours.

READ FIRST: docs/migration-brief.md. It documents what works, seven known
defects, and the build order. Follow that order. Do not start on new
features before Phase 1 is finished.

The single most important rule in this codebase: there must be exactly ONE
speaking-rate constant, in shared/constants.ts, and every validator and
every prompt derives from it. Right now there are three different values in
three files and they disagree. Fixing that is task one, with tests.

Second rule: never silently transform text that a human or a model wrote.
There is a function that rewrites descriptions with regex find-and-replace
and it introduces factual errors. Suggestions go to the editor; they are
never applied automatically.

Start by reading the repo structure and docs/migration-brief.md, then tell
me your plan for Phase 1 before you change anything.
```

**Put this brief in the repo as `docs/migration-brief.md` before you start.** Export it from this page as Markdown and drop it in. A session that can read the reasoning will make far better decisions than one working from a prompt alone — and it means you do not have to re-explain the project every time you open it.

### Also worth adding: a `CLAUDE.md` at the repo root

Short, and it loads automatically every session:

```
# AIAudioDescriber

AI audio description platform. See docs/migration-brief.md for full context.

## Non-negotiables
- ONE speaking-rate constant, in shared/constants.ts. Never hardcode a rate.
- Times are stored in milliseconds, never whole seconds.
- Never silently rewrite model- or human-authored description text.
- Netflix AD Style Guide v2.5 (server/services/netflix-ad-standards.ts) is
  the reference for all description output.
- S3 objects are private. Presigned URLs only. Never public-read.

## Owner
Not a coder. Explain in plain language, flag decisions that are mine,
and propose before making structural changes.
```

## Environment and external services

### Variables to carry across

From the Replit Secrets pane into a local `.env` (gitignored):

| Variable | Purpose | Note |
| --- | --- | --- |
| `OPENAI_API_KEY` | Whisper transcription, GPT-4o generation and analysis | The main running cost |
| `AWS_ACCESS_KEY_ID` | S3 | Rotate during the move — the old key has been sitting in a browser IDE |
| `AWS_SECRET_ACCESS_KEY` | S3 | Same |
| `AWS_REGION` | `us-east-1` |  |
| `S3_BUCKET_NAME` | `ai-audio-description-uploads` |  |
| `DATABASE_URL` | Neon Postgres connection string | Confirm whether it is actually in use |
| `ELEVENLABS_API_KEY` | Not present yet | Needed for Phase 3 |

**Rotate the AWS keys as part of the migration.** Not because anything is known to be wrong, but because credentials that have lived in a browser-based IDE with an AI agent that can read the filesystem are exactly the ones worth cycling when you get the chance. It costs five minutes in the IAM console.

### Running costs, roughly

| Service | Driver | Order of magnitude |
| --- | --- | --- |
| OpenAI Whisper | Per minute of audio | Cents per minute of source |
| OpenAI GPT-4o | Per description, plus analysis calls | Cents per segment; a feature-length programme with many gaps adds up — worth measuring on the first real job |
| ElevenLabs | Per character rendered | Depends on tier; a programme's worth of description is a modest character count |
| AWS S3 | Storage plus egress | Small if the lifecycle rule expires temp media |
| Neon | Free tier is likely sufficient for a single-operator tool |  |

**Measure the per-programme cost on the first real job**, because it becomes a direct input to the audio description rate card in the CaptionLabs plan. The margin assumption there is that AD bills at roughly 3–4× the per-minute rate of captioning for comparable labour. API cost is a small part of that, but it should be a known small part rather than an assumed one.

### External dependencies with no key

- **ffmpeg** via `@ffmpeg-installer/ffmpeg`. Keep the npm route; a system install makes the project less portable.
- **Tesseract** via `tesseract.js`, with `eng.traineddata` downloaded on first run. Gitignore the model file.

## Decisions to make before the first commit

Four of these are mine to recommend and yours to decide. The last one is the only one that really matters.

### 1. GitHub or just a local folder?

**Recommend GitHub, private.** Three extra minutes, and it gives you history, a backup independent of any subscription, and somewhere to branch from. Given that the point of this move is to work on the code rather than just run it, version control is not optional.

### 2. Neon or local Postgres?

**Recommend keeping Neon** for now. It already works, the free tier covers a single-operator tool, and swapping the database while also fixing the schema is two risky changes at once. Revisit if you ever want to work offline.

### 3. Keep the stack or rebuild?

**Keep it.** The temptation with an inherited codebase is to start clean, and it is almost always wrong. The stack is conventional, the structure is reasonable, and the value is in eight service files that would have to be ported either way. A rewrite would cost weeks and gain nothing but familiarity.

### 4. ElevenLabs or a human booth for Phase 3?

**Build the interface for both.** Netflix v2.5 has real opinions about voicing — casting for age, accent, and emotional quality, matching the pace and tone of the content — and those are judgement calls a synthetic voice does not make well on premium work. But for a 200-video institutional backlog at a price that wins the job, synthetic is the only way the economics work. Treat a rendered segment and a recorded segment as the same kind of artefact and the tool serves both markets.

### 5. Is this an internal tool or a product?

This is the one that shapes everything else, and **it does not need answering yet — but it does need not-answering deliberately.**

The case for internal: it makes CaptionLabs faster and cheaper at a service line that is being launched right now, with real deadlines and real prospects. Every hour spent on it pays back in margin on work that is already being sold. It needs no auth, no billing, no onboarding, no support.

The case for product: the memory of this project has always been pointed at investor pitches, and the market is genuinely underserved at the price points below $9/min.

**Recommend internal-only through at least Q1.** Not because the product case is wrong, but because the sequencing is: a tool that has delivered ten real paid audio descriptions is a dramatically better product pitch than one that has delivered none, and the fastest route to those ten jobs is the CaptionLabs growth plan already in motion. Build the production tool, win the AD accounts, and let the product question answer itself with evidence.

The practical version of that: **do not build multi-tenancy, user management, or billing in Phase 3.** If the product decision comes later, those are a month of work on a validated tool. Built now, they are a month of work on an assumption.
