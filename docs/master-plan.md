# NarrateCue → Complete Localization DAW: the merged master plan

> **On hold (owner, Dec 6, 2026).** Work continues on the NarrateCue plan in
> `docs/roadmap.md` only. Nothing here is scheduled; decisions D1–D6 are open.

*Dec 6, 2026. Merges the owner's ChatGPT master plan ("Complete Localization
DAW: definitive master plan") with what is already on record in
`docs/roadmap.md`. The roadmap stays the detailed, day-to-day list; this file
is the big picture and the order of work. Nothing here is legal advice.*

## In one paragraph

The ChatGPT plan was built from our roadmap, so the two mostly agree: the
same four products (A NarrateCue, B Localization TMS, C Dubbing Studio,
D Complete Localization DAW), one shared delivery-rules engine, NarrateCue
first, and the same prices to test. It adds five things we didn't have
written down: **the company framing** (an audiovisual-localization technology
company, not "an AD app"), **a stabilization gate before any paid pilot**,
**a hybrid web + desktop architecture** for the DAW, **a founder profile**
(LinkedIn, resume, portfolio) and **metrics** to run the business by. Below:
the decisions that are yours, what I fact-checked, and one merged order of
work.

## Decisions for the owner

| # | Decision | My recommendation |
| --- | --- | --- |
| D1 | **Independent path.** The ChatGPT plan says you chose to go independent. The roadmap still has Playbook A (pitch to the employer first: raise and security) ahead of Playbook B (go solo). Which one is current? | If independent: Playbook B applies as written. A lawyer hour and a **written release before any launch**, the brand-colour rule in CLAUDE.md changes to NarrateCue's own palette, the private client-list analysis is deleted, no employer clients are contacted. Either way, the lawyer comes first. |
| D2 | **No paid pilot before Phase 0 is done** (the ChatGPT plan's release gate). | Yes. A pilot on a shaky build costs more trust than it earns. |
| D3 | **Desktop DAW timing.** | Not before Phase 5. The first "DAW" feature is web-based: checking files made in Pro Tools or Premiere against a delivery profile. See the licence note under Fact-check. |
| D4 | **Which documents to write next.** ChatGPT suggests a full PRD and architecture spec for all four products. | A smaller step: a **shared-core data model spec** (project, cut/version, timecode, track/cue/take, language, approvals, delivery profile). A four-product PRD written before NarrateCue has a paying customer would mostly be guesswork. |
| D5 | **The three suite questions** already in the roadmap: which destinations and languages the first studios deliver to; mixer handoff, finished mix or both; synthetic voice as preview only, or final too. | Answer them from the first 15–20 customer interviews rather than from guesswork. |
| D6 | **Your title.** ChatGPT suggests "Founder & Audiovisual Localization Technology Architect". | Good. Use it once D1 is settled, since a public founder title before the release could raise the ownership question early. |

## Fact-check of the ChatGPT plan

**The "December 6 engineering audit"** isn't in our repo (ChatGPT read it from
the file you uploaded). I checked its points against the code:

| Audit claim | What the code says |
| --- | --- |
| 104 TypeScript errors | **True.** That's our recorded baseline. |
| Build doesn't type-check; no CI | **True.** `npm run build` skips `tsc`, and there's no `.github/workflows`. |
| Legacy AI routes | **True, probably.** `server/routes/generateAD.ts`, `ai-suggestions.ts` and `analysis.ts` (`enhance-ad`) are older paths. Check what still calls them before removing anything. |
| Local-disk / single-server assumptions | **Partly true.** Uploads go to S3, but working copies, thumbnails and the AD track WAV are written to local folders. |
| Transcription tied to the web server process | **Likely.** Check during Phase 0. |
| Missing server-side upload enforcement | **Mostly wrong.** `server/security/uploads.ts` enforces size, file-count and type limits on the server. What's missing is **per-user usage limits and an AI spending cap.** |
| Reachable fake processing route; broken save path | **Not found.** The fake generator was replaced in Phase 1.5, and Save was fixed Dec 5. Worth a second look in Phase 0. |

**Market claims:**
- *Adapt "Nuance 2.0", September 2026:* **I couldn't verify it.** Adapt's
  Nuance platform exists (AI transcription, translation, voice, scripting
  and mixing, with regional experts), but I found no dated 2.0 announcement.
  Check it before putting it in a deck.
- *Nimdzi $72.6B (2025) / $73.4B (2026):* not checked. It's the whole language
  industry anyway, not our addressable market (ChatGPT says so too).

**Things we both might not know (desktop audio):**
- **JUCE 8** (the plan's suggested audio framework) is AGPLv3 or a paid
  licence. In 2024 there was a free Starter tier up to about $20k revenue,
  then about $40/user/month (Indie) or $175 (Pro). Check current terms
  before relying on it. AGPL would force us to publish our own source code.
- **Tracktion Engine** (a ready-made DAW engine built on JUCE) is GPLv3 or
  its own commercial licence, separate from JUCE's. A closed-source DAW
  would need both licences.
- Both are C++. Our app is TypeScript, so a desktop app means a native
  audio process next to an Electron/Tauri shell. That's a big new skill
  area: one more reason to keep it for Phase 5.

## The merged order of work

Each phase ends with something you can test, show or sell. Item numbers and
names refer to `docs/roadmap.md`.

### Phase 0: Stabilize (now; about 2–3 weeks of sessions; high usage)
1. CI on GitHub Actions: type check + tests + build on every PR.
2. Type errors 104 → 0, in small PRs grouped by folder; then `tsc` becomes part of the build.
3. Retire the legacy AI routes once nothing calls them.
4. **Durable jobs:** one job table (transcribe, draft, voice, mix, export) with progress, retries and no duplicates, so a restart doesn't lose work.
5. **One AI budget layer:** every paid OpenAI/ElevenLabs call goes through it, with per-user limits and a monthly cap.
6. Visible save failures (tested), plus one automated end-to-end test of the main journey (upload → cast → draft → approve → export).
7. Local-disk files (thumbnails, AD track) move to private S3, so the app can run on more than one server.

**Exit:** green CI, zero type errors, jobs survive a restart, and the
end-to-end test passes.

### Phase 1: The professional AD product (the roadmap's "Next", unchanged order)
Project timecode and frame rate → one-drop upload P1b → takes T2/T3 → Voice
all → Mix and Review page → Export panel (loudness presets) → line review PR2
(QA gate before export) → suite A1–A6 (AD check report, 5.1 duck limits,
credits line, mixer handoff package, read on-screen text, synthetic voice
label) → roles → Web & public sector and Education profiles.

**Exit:** you run a real job start to finish, a reviewer approves it, every
export comes out, and the same project rebuilds the same files.

### Phase 2: The shared core (inside this app, no microservices)
Delivery profiles as data, the Block / Review / Missing rule check report,
the cut and version register, glossary, job manager (from Phase 0), approval
history and usage records. NarrateCue is the first user of each. *This is a
structural change: I'll propose the folder layout before building it.*

### Phase 3: TMS and subtitles (roadmap Phase 5 + suite B)
SRT/WebVTT/TTML-IMSC export → more imports → subtitle editor and checks →
translate approved AD (es-419, then es-US) with the per-language rate table →
translation memory → client/series glossaries → batch jobs.

### Phase 4: Dubbing Studio (suite C), only with a partner studio
Script prep, cast (our C1–C4 tools grow into this), rhythmo-band, takes vs.
script reconciliation, character tracks and AAF, premix QC.

### Phase 5: The DAW
Starts in the browser with **batch validation of files made elsewhere** and
the multi-platform package builder. Then a desktop prototype (licence
decision first). Milestone: a mixer opens a localization project, works on
it and delivers a validated result without rebuilding it by hand.

### Phase 6: Enterprise
SSO, API and webhooks, cloud-folder integrations, more profiles and
languages, Atmos. Only when customers ask.

## Business track (runs alongside, mostly owner + OpenAI agent)

| When | What | Who |
| --- | --- | --- |
| Days 1–30 (to ~Jan 5) | Lawyer hour (D1). LLC, bank account, domain email if independent. 15–20 customer interviews (script by agent). LinkedIn + resume package. Apply for AWS Activate credits. | Owner; agent drafts |
| Days 31–60 (to ~Feb 4) | 5–7 min demo recorded on cleared media (never the Gambit clip). Landing page with deadline checklist. Pilot proposal + scorecard. Security & privacy page. | Owner records; agent drafts copy; Claude builds the page |
| Days 61–90 (to ~Mar 6) | 3 supervised pilots ($100 / 30 min, free 3-min sample), **only if Phase 0 is done**. Measure writer minutes per finished minute, mix time, AI cost per minute, revisions. First case study. | Owner + Claude |
| March–April 2027 | CSUN (March) and NAB (April), just ahead of the **Apr 26, 2027** ADA Title II deadline. | Owner |

Day 90 lands right before CSUN and seven weeks before the ADA deadline, so
the timing works in our favour.

**Targets (ours, not industry benchmarks):** 15–20 interviews, 3 pilots, 2
paying customers, 2 case studies, and a measured cost per finished minute.

## Hand-offs to save Claude usage
- **OpenAI agent** (no client media, keys or emails): LinkedIn headline/About and resume (from the ChatGPT drafts); interview script; pilot proposal and scorecard; landing-page copy; a first-pass financial model (prices, costs, break-even); a competitor check that verifies Nuance 2.0. Claude reviews each one.
- **Owner by hand:** lawyer, company setup, demo recording and voice-over takes, interviews.

## Kept from both, not building yet
On-demand playback Q&A; user-chosen detail levels; CRITIC-style scoring;
ducking automation export; Atmos/7.1.2; native mobile apps; a plugin
marketplace; microservices; a custom audio engine.

## The guardrail
The DAW is where we're going; NarrateCue is how we get there. If a task
doesn't help sell NarrateCue or build the shared core, it waits.
