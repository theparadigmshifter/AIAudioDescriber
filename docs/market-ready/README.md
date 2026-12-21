# NarrateCue market readiness plan

[Antigravity workbench handoff](antigravity.md) · [Local release and future Zol10 updates](zol10-release.md)

**19 December 2026 · Update 100 · Local development · Hold public launch**

[Advanced vision and AD quality control](vision-qc.md) · [Competitive research and price checks](competition.md) · [Zol10, AI Studio and automation](handoff.md) · [25-ticket backlog](backlog.json) · [Existing product roadmap and decisions](../roadmap.md)

## Sprint 13 · Finding a vessel or hand again

[Object review](acquisition.md) now rechecks weak detections, a tilt that hides the hand and a possible release. It recovered five previously missed movements. A small shift in the playhead can still hide an exchange. Both actions in a separate webcam clip were missed. [Run the local comparisons](../../golden/vision/README.md#sprint-13-object-review) and keep the results out of automatic narration.

## Sprint 12 · Checking the frames between samples

[Temporal review](temporal-review.md) recovered the remaining withdrawal in the two original scenes. It requires fresh evidence on both sides of a missed detection. The same QC 2 questions remain available to Zol10. [Run the validation checks](../../golden/vision/README.md#sprint-12-temporal-review) locally. Independent positive recordings and listener feedback remain outstanding.

## Sprint 11 · Rechecking missed withdrawals

[Adaptive review](adaptive-review.md) retries a missing hand or tilted vessel on the same source frames. At 360p and 167 ms later, both test scenes now show the approach and withdrawal. A new test 167 ms earlier missed one withdrawal. Keep the feature optional and verify each question. [Replay the Sprint 11 archives](../../golden/vision/README.md#sprint-11-adaptive-review) with the historical flags.

## Sprint 10 · Following small props around other people

[Person and prop review](person-props.md) follows one grip through a shot, checks for competing hands and faces, and flags incomplete evidence. The original clips yielded all four red-drink movements. Lower resolution and shifted timing each lost both withdrawals. Review remains mandatory. Test other performers and locations before expanding use.

## Sprint 9 · Local object detector trial

[The detector comparison](detector.md) recovered the two earlier misses when the worker could follow a palm or a distinct feature on a bottle. Both methods missed four actions in two new clips with a different drink. Keep the detector optional and the questions review-only. The two clips became development cases for Sprint 10.

## Sprint 8 · Review objects in motion

[Object review](object-review.md) adds three source-frame jumps for possible movement toward or away from the mouth and possible changes of hands. Reviewers can see when tracking breaks. The editor keeps these questions separate from script suggestions and approvals. Additional windows from the same collection exposed missed movements. Sprint 9 tested an optional detector on additional footage.

## Sprint 7 · Evidence for movement suggestions

[Movement QC](movement-qc.md) adds face-relative brow analysis, side-view hand tracking and a three-point evidence score. The local detector recovered all five earlier misses. The held-out drinking scenes exposed missed hand movements. Keep suggestions in the review workflow and prioritize hand occlusion before automatic drafting.

## Sprint 6 · Local Zol10 review

The [Final summary](zol10-api.md) lets a signed-in local reviewer check text and audio separately. Contract tests cover permissions, stale references, missing QC and planning fallback. The [AI Studio handoff](ai-studio.md) includes a synthetic preview. Adoption in the umbrella app remains a separate step.

## Sprint 5 · Head turns and interactions

[Selective turn analysis](turn-refinement.md) improved the local benchmark from 9 to 13 matches out of 18 and removed duplicate suggestions in the paired shot. Seven of eight additional turns matched. Next, evaluate brow lifts and hand movements. Human review remains required.

## Sprint 4 · Movement benchmark

[Five sampling settings](movement-benchmark.md) were tested on 20 excerpts of recorded movement and two generated controls. The editor default matched 9 of 18 marked changes. Next, improve paired turns and validate on separate footage with real dialogue. Keep human review.

## Sprint 3 · Movement review

[Interpret movement](visual-review.md) offers local suggestions for visible gestures, expressions, paired turns and camera movement. Reviewers can jump to both frames and listen at a possible narration start. NC19 stays open until comparisons on labeled moving footage show which observations are dependable.

## Sprint 2 · Scene and dialogue

[Check scene and dialogue](scene-check.md) is available in the editor's timing controls. It uses local picture and sound analysis to find narration windows around a selected source moment. The original drafting and Final paths remain unchanged. NC17–NC19 have working local components. Semantic interpretation and word-level alignment still need validation.

## Sprint 1

[Local changes, test results and remaining risks](sprint-01.md) cover the mixer, compatibility checks, keyboard review, usage accounting and the first cue timing prototype. NC01–NC04 are complete locally. NC05 and NC17 are in progress. Public release and unattended delivery remain on hold.

## Decision

Start with **small captioning, localization and post-production teams delivering short prerecorded video**. They already have someone who can listen and sign off, and they feel the cost of late revisions. The first sale to test is a supervised job for a partner. The first user is the owner acting as editor and mixer. Expand to self-service only after another operator can finish independently.

**Proposed promise** — Turn a captioned clip into a reviewed description track, a playable master and a record of what changed. When the client supplies a new cut or corrects a name, show exactly which moments need another listen.

The deciding metric is **human minutes per accepted source minute**, including import, correction, listening, mixing, QA and rework. Measure time to first draft and elapsed delivery time separately. Faster drafts count only if blind and low-vision listeners can still follow the story or complete the task.

| Buyer choice | Why it matters | NarrateCue's test |
|---|---|---|
| Frazier or OOONA | Professional editing, spotting or mixing is already available. | Can a second editor revise a delivered cut without repeating the whole review? |
| ViddyScribe, Audible Sight or a bundled host | A fast first draft can be inexpensive and extended AD is available elsewhere. | Does the buyer save enough paid review time to justify switching? |
| 3Play or Verbit | Managed QA and delivery reduce operational burden. | Will a studio trust the files and evidence enough to accept the job and order again? |

This is a testable positioning choice. There is no head-to-head proof yet. [The research](competition.md) covers every product in the saved search, professional alternatives and newer signals. Direct vendor sites were blocked. Recent public video descriptions and the repo's December research support a shortlist, with commercial terms still to verify.

## Product advantage to test

**Give editors a reason to trust each cue.** A character hides a key while speaking. NarrateCue should catch the action, protect the chime that follows, and describe it in the next safe pause. Selecting the cue should play the original moment, the chosen narration and the mix. The reviewer can see why the line was chosen and what needs another listen.

The [vision and AD quality plan](vision-qc.md) sets out the runtime agents, provider comparisons, editorial rules, threshold controls and feedback training path. The existing revision workflow becomes more valuable when a corrected name or new cut invalidates only affected evidence, takes and checks.

**Pilot scope.** Automatically assemble an AI-checked candidate, preview mix and exception list. Run the new quality policy alongside the existing human process. Test whether reviewers can spend less time on routine cues without missing consequential errors. Keep today's human approval and lock requirements for Final. After validation, consider an explicit opt-in for unattended private delivery under a separate server policy.

## What is ready and what is risky

The [earlier market report](../marketing/2026-12-05-013-narratecue-market-research.md) described a missing final mix. Update 100 now contains [mixing](../../server/services/mix.ts), [described audio](../../server/services/described-audio.ts) and a [film and podcast pack](../../server/services/publish-pack.ts). **Verify those outputs first.** The release problem has changed.

| Keep and build on | Close before promising the capability |
|---|---|
| Resumable uploads, transcript import, cast approval, automated drafting and nine background job types | [Current limits](../../shared/limits.ts) are 15 minutes per source file, 2 GB per upload and 5 GB storage per user. Scope the first offer accordingly. No feature-length or archive SLA. |
| Comments, takes, pronunciation controls, actual duration checks, private projects and separate [Final text and audio checks](../../shared/final-check.ts) | [Review permissions](../../server/routes/review.ts) allow project participants to approve. Use a designated operator for supervised jobs. Require enforced reviewer roles and history before offering client sign-off. |
| Timed scripts, placed voice-over and per-line takes, described audio and playable film paths | Verify end-of-programme audio, mix levels, sync, repeatable download and re-import. Add a revision report and invalidate stale outputs. |
| Invited accounts, AI usage guard, media retention logic and upload scan integration | Verify active settings and deletion in the intended environment. [Some scan errors allow processing with an alert](../../server/services/malware-scan.ts). Choose and document a policy before sensitive material. |
| Existing Zol10 workbench, matching job names, local fallback and related ZeroRunStudio tools | The optional local health route requires a session. Three remote generation routes remain absent. A planned job can look successful. Preserve existing behavior and add versioned contract tests before promising live execution. |

### Before Sprint 1

Checked AIAudioDescriber a88cb92 with Node 24.22.3 and FFmpeg 7.1.5. The [CI definition](../../.github/workflows/ci.yml) uses Node 22 and Debian Bookworm for its main check. These results describe the original checkout. See the [retest](sprint-01.md) for the current working tree.

| Check | Observation | Consequence |
|---|---|---|
| TypeScript, no emit | Passed | Retain the existing type gate. |
| Full Jest run without a test DB | 578 passed, 3 failed, 20 skipped out of 601. Late asynchronous log warnings also occurred. | Reproduce with a fresh cache and matching release environment. Do not mark the suite green. |
| Media fixtures | Stereo mix 6.656 s and described WAV 6.741 s against 8 s. Short 38.997 s against 40 s. | Measure each render stage and protect the last audible event. Do not mask a lost ending by adding silence. |
| Two targeted reruns of 20 media tests | 4 failures, then 3 using a fresh temporary directory. Both WAV checks failed again. The short passed once. Missing-audio response was 409 instead of expected 404 on both repeats. | Investigate test ordering, retained metadata and runtime behavior separately. See the [mix diagnosis](sprint-01.md#mix). |
| Two database suites on a new isolated PostgreSQL 16 database | New York time gave 18/19 passing. The ledger lookup after project deletion failed. Running database and process in UTC gave 19/19. | Check UTC boundaries and deletion accounting before trusting daily costs. No conclusion that data was lost. |
| Sibling NarrateCue bridge, workbench, command hub and vision route tests | 18/18 passed in neurolynx-bci. | Useful local coverage. No live bridge, provider, real browser, production build, deployed service or listener test was performed here. |

## Twelve-week pilot sequence

Weeks are proposed review windows from kickoff, assuming one maintainer, parallel help on independent work and scheduled human reviewers. A failed gate moves the next step. All development starts locally. External tests, customer contact, payments, publishing and deployment are separate decisions.

| Window | Owner and tickets | Deliverable and exit condition |
|---|---|---|
| Days 1–5 | Media NC01, integration NC02, accessibility NC03 in parallel | Locate the first stage that loses samples, freeze all nine job fixtures and record a keyboard-only baseline. No feature expansion until the duration failure is characterized. |
| Week 2 | Media NC04, reliability NC05 | Fix supported render paths or reject incompatible configurations. Validate the ledger in two time zones and interrupt a job mid-render. No short Final or duplicated charge. |
| Weeks 3–4 | Integration NC06, accessibility NC07, delivery NC08 | Read-only Final summary in a local fixture, keyboard review with focus retained and a delivery report tied to a specific revision. A changed input makes a previous Final ineligible. |
| Weeks 5–6 | Evaluation NC09, delivery NC10 | Use six cleared clip types. Correct a name and reconform one revised cut with human confirmation. Replay the package in a second editor. Optional Gemini evaluation NC15 runs separately if approved. |
| Weeks 7–8 | Assurance NC11, human review NC12 | Rehearse permissions, restore, deletion and failure recovery. Once approved, compensate blind and low-vision reviewers and retest defects. Optional NC16 proves one sandbox job across apps. |
| Weeks 9–11 | Pilot lead NC13 | After approval, run two partner jobs. Compare matched incumbent effort, quality, actual cost, file acceptance and reorder intent. Keep weekly issue review and a named support contact. |
| Week 12 | Owner NC14 | Review the scorecard. If all pilot gates pass, offer invite-only paid access at the tested scope. Otherwise fix the weakest gate and repeat the affected job. No automatic general release. |

## Advanced vision and QC work alongside the pilot

| Window | Local tickets | What to demonstrate |
|---|---|---|
| Week 2 | NC17 | A visual event can occur during speech and have a separate narration window. Preserve existing Zol10 job and report contracts. |
| Weeks 3–4 | NC18–NC21 | Map protected sounds, compare frame sampling, track reveals, critique drafts independently and jump to timecoded QC findings. The deterministic checks in NC21 feed the NC11 pilot rehearsal. |
| Weeks 5–8 | NC22–NC23 and optional NC15 | Replay [21 synthetic decisions](qc-cases.json), measure actual takes, test bounded repairs and compare automatic decisions against independent review. The Gemini comparison is optional. |
| Weeks 9–12 | NC24 if authorized | Test learning from eligible feedback on separate titles. Retain a reversible model and profile history. No training on client media. |
| After week 12 | NC25 if authorized | Decide whether any profile has enough evidence for unattended private Finals. Require explicit delegation, sampled audits and immediate rollback. A calendar date alone cannot unlock it. |

The original three starting tickets remain first. These are proposed windows for parallel work. If capacity is limited, prioritize reliable delivery, the deterministic QC report and accessible review. Advanced automation can stay in evaluation without delaying a supervised pilot.

### First work session

1. **Media engineer** — Run the three [targeted media suites](handoff.md#repeatable-checks) ten times with unique cache directories and fixed input audio. Probe programme, raw voice, processed voice, ducked programme, summed mix, master and muxed output. Compare 48 kHz sample counts, first and last audible markers, channel layout, loudness and peak. Compare the release image with the local runtime. Preserve a minimal failing fixture.
2. **Integration engineer** — Build synthetic consumer and producer fixtures for a dry-run manifest, real job states, stale revision and denied Final. Include the 1.2-second gap discrepancy, missing remote routes and WAV/MP3 versus MP4 distinction. Keep all writes local to NarrateCue until sibling work is approved.
3. **Accessibility engineer** — Extend the existing synthetic browser flow to time one review round. Record what happens when a draft arrives while typing, a take runs long, focus jumps to an error, and a previous approval is invalidated. Capture missing announcements and keyboard traps.

## What earns the premium

**Example acceptance test.** A client supplies a new 29.97 drop-frame cut and corrects the pronunciation of a recurring name. The editor sees the affected cues with enough audio before and after to judge timing. The system proposes mappings, marks ambiguous matches and leaves locked originals intact. The reviewer confirms each affected line, compares original and described sound, locks the new takes and exports. A second editor opens the package at the right start time. A link to the old revision cannot deliver it as the new Final.

The package should contain a timed script, a placed narration WAV and cue sheet, the agreed described master, and a readable report plus JSON. Include source revision, frame rate and time basis, language, voice provenance, approval record, QC warnings, measured duration, loudness, peak and file checksums. Store reviewer identifiers privately. Distinguish narration-only from the full described mix. Only promise the formats the partner actually tested.

Keep separate DRAFT and Final paths. Respect the existing dialogue-overlap warning rule. Require a human to listen to flagged events before pilot acceptance. A critical missed instruction or covered line of dialogue fails the pilot even if an automated check is green.

## Pilot scorecard

All numbers below are **proposed decision thresholds**, not observed product performance or legal standards.

| Gate | Evidence needed |
|---|---|
| Technical release candidate | Full checks pass on the intended build. Ten consecutive runs per supported runtime retain first and last audio anchors. Target exact expected PCM sample length, and decoded A/V sync within one source frame after accounting for codec delay. Probe exports after download and restore. |
| Safe delivery | Zero stale Finals, wrong-project disclosures or duplicate paid effects in the agreed fault cases. Resolve all critical issues. Document deletion, retention, backup restoration, scan exceptions, provider use and incident ownership. |
| Listener value | At least five compensated blind or low-vision participants across the panel, with at least two independent listens per clip. Aim for ≥90% correct answers on prewritten essential-event questions and zero unresolved critical errors. Report individual misses and counts. A small panel is directional. |
| Independent operation | Two screen-reader users and one magnification user, who may overlap with the panel, can review, correct, replay and export without sighted rescue. Test NVDA with a supported browser and VoiceOver with Safari. No keyboard traps or lost edits. |
| Revision advantage | On at least six matched revision tasks, target ≥30% lower median human minutes per accepted source minute versus the incumbent, without more critical errors. Track failed deliveries separately and include rework. |
| Paid demand | Two accepted pilots, positive contribution on each including operator labor, and at least one paid repeat commitment before expanding access. Record why a buyer declines. |

For the six clips, use dialogue-heavy drama, quiet visual action, dense slides or STEM, a software demo, a recurring-name series and a timecoded recut. Start from the [existing golden set](../../golden/README.md) and add rights-cleared material. Include under-dialogue events, false emotional inferences, handoffs, camera reveals and intentional silence in the [paired vision tests](vision-qc.md#benchmark-and-promotion-tests). Test standard AD first. When a critical visual cannot fit, flag it for editorial choice. Never accelerate speech beyond approved limits to make a metric look good.

## Offer and next investment

Use the existing [owner price hypotheses](../marketing/2026-12-05-market-research-and-90-day-plan.md#owner-decisions-dec-5-2026) as interview prompts. Test **$100 for up to 30 source minutes** across separate eligible files, each ≤15 minutes, one English voice, one standard master profile and one correction round. At full use that is $3.33 per source minute. Define any human service separately. The proposed $2–4/min studio range and $29–49/month freelance range need evidence before publishing a price. Do not offer unlimited retries or unlimited minutes.

- Record source minutes, editor and reviewer minutes, waiting time, AI, voice, compute, storage, transfer, support, revisions, fee and acceptance. Keep customer identities and actual rates outside the repo.
- Contribution = collected fee − provider and infrastructure costs − labor hours × loaded hourly cost − other variable costs. Include the founder's work at a replacement rate for pricing. Keep cash outlay separate. Break-even labor minutes = 60 × (fee − nonlabor variable costs) ÷ loaded hourly cost.
- If at least two of the first six clips lose essential facts to dense speech, prototype **extended AD** with explicit pauses and an alternate longer master. Retest captions, descriptions, chapters, seeking and sync against its own timeline. Never deliver that longer mix as an alternate track on unchanged video.
- If two paying partners require the same destination, prioritize one tested handoff or connector. If the recurring cost is new cuts, invest in frame-aware conform and OTIO/EDL. If two buyers request the same Spanish variant, test pronunciation, narration and native listener review before advertising it. A translated interface is insufficient evidence.
- Keep live AD, long-form archives, a full DAW, custom voice cloning and broad LMS coverage out of the first launch. Revisit per lost deal. Before public self-service, add enforced project roles, onboarding and billing limits, load testing, support coverage, published terms, accessibility evidence and a demonstrated rollback.

## How to use the work queue

The [JSON queue](backlog.json) tracks local implementation. No agent or scheduled action is running. A future coordinator can list dependency-ready tasks with this read-only command from the repo root. Check week, available owners and overlapping files before assigning work. Mark a ticket done only after retaining the agreed evidence. Status decision always requires a separate owner decision.

```bash
node --input-type=module -e '
import {readFileSync} from "node:fs";
const {tickets} = JSON.parse(readFileSync("docs/market-ready/backlog.json","utf8"));
const done = new Set(tickets.filter(t => t.status === "done").map(t => t.id));
for (const t of tickets) if (["in_progress", "planned"].includes(t.status) && t.depends.every(d => done.has(d)))
  console.log(t.id, t.status, t.lane, t.task);'
```

See the [engineering handoff](handoff.md) for ownership boundaries, the route map, local test commands, Gemini limits and the prompt for a later AI Studio import.
