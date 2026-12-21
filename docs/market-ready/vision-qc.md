# Advanced vision and audio description quality control

**Product proposal · 17 December 2026 · NC17–NC25**

[Launch sequence](README.md) · [Work queue](backlog.json) · [Decision examples](qc-cases.json) · [Zol10 handoff](handoff.md)

**Build an editor that can explain why it chose a line, why it belongs at that moment and why the final soundtrack passed.** Let an operator choose how much the system may handle on its own. The commercial test is whether the operator can listen to fewer routine cues while catching more consequential mistakes.

[Sprint 3](visual-review.md) implements a local, reviewer-operated first pass for visible movement. Evidence links, pause estimates and shot-change warnings are available. Narrative relevance, independent critique and calibration on human performances remain open.

[Sprint 4](movement-benchmark.md) compares five sampling settings with timed reference actions. No setting supports unattended acceptance. [Sprint 5](turn-refinement.md) adds selective local checks on likely turns and groups supported paired turns. Independent evaluation and listener testing remain open.

## What changes in the proposed three-stage pipeline

1. **Map the soundtrack and the picture on separate timelines.** The first answers when narration can play. The second answers what the audience needs to know. Actions, reactions and reveals often happen under speech. Limiting vision to silence would miss them.
2. **Spend extra frames where they change the interpretation.** Start with the current cut-aware sampler. Test 2 and 4 frames per second around uncertain events, then short native-frame-rate excerpts and higher-resolution crops when justified. Four samples per second are 250 ms apart. A shorter glance can fall between samples. Preserve the surrounding shot so a crop cannot reverse who did what.
3. **Write for the ear and measure the take.** Use active verbs, natural rhythm and the user's style profile. A character or word estimate guides drafting. The actual rendered voice, cues on either side and protected sounds determine fit. Timing metadata in milliseconds does not guarantee millisecond accuracy.
4. **Run independent checks before and after mixing.** Check the draft against source evidence, then listen to the rendered result and inspect the delivered file. A good script can still produce a poor mix or a truncated download.

### Worked example · synthetic scene

[The local timing test](../../shared/__tests__/cue-evidence.test.ts) now replays [this case](../../contracts/narratecue/v1/key-and-chime.json) from supplied observations. The [editor now checks picture changes, speech and sound rises](scene-check.md) directly on saved media. Interpreting the action and drafting from that interpretation remain separate work.

During a line of dialogue, a woman slides a key beneath a cup. Her partner turns toward the door. A close-up reveals the empty table just after a chime.

| Evidence | Editorial and timing decision |
|---|---|
| At 00:14:01.800 the key moves, while dialogue continues. The hand, key and cup remain visible together. | Record the handoff as a visual event. Preserve its time even if the spoken cue starts later. Do not infer that she is betraying anyone. |
| Speech ends at 00:14:02.400 and resumes at 00:14:06.100. | The nominal gap is 3,700 ms. After the current 200 ms end margin it offers 3,500 ms, or 52 characters at the current reference rate. |
| A protected chime occupies 00:14:02.400–00:14:03.000, including its decay. | The available continuous window is now 00:14:03.000–00:14:05.900, or 2,900 ms and 43 characters. Do not subtract the end margin a second time. |
| Candidate line — “She slides the key under the cup.” | 33 characters. A hypothetical 2,650 ms take ends at 00:14:05.650 with 250 ms to spare. A 3,050 ms take fails by 150 ms. Test an alternate take or a shorter new candidate. |
| A later shot identifies the woman. | Keep the name out until the audience learns it. If the proposed slot would spoil a reveal, miss the next scene boundary or narrate something already explicit in sound, reconsider placement or abstain. |

The [current prompt](../../server/services/gap-describer.ts) restricts action to what occurs inside the gap. A future event-backed mode needs a separate prompt with explicit event IDs and allowed narration times. Keep the old behavior as the control.

## Runtime agents and their responsibilities

These roles operate **inside a proposed NarrateCue run**. The engineers in the [development plan](handoff.md) build and test them. Use ordinary code for timing, policy, storage and file checks. Only use a model where interpretation adds value.

| Stage | Responsibility | Result and failure behavior |
|---|---|---|
| Coordinator | Snapshot cut, language, audience, profile, allowed providers, model versions, cost and retry limits. Check access, scan status, cast and transcript readiness. | Persist a run ID and stage state. Resume only unchanged stages. Stop on cancellation, expired rights, stale input or exhausted budget. |
| Sound editor | Combine word timings, speaker turns, voice activity, caption drift, optional dialogue stem and sound hits. Mark lyrics, laughter, plot sounds and deliberate silence. | Produce protected intervals with reasons and uncertainty. A hit detector alone cannot identify a meaningful quiet sound. Flag disagreement between speech sources and allow a reviewer to protect an interval. |
| Visual observer | Scan the full timeline cheaply for cuts, text changes, motion and reactions. Reinspect uncertain regions. Identify actor, action, object, recipient, gaze, posture, spatial relationships, on-screen text and camera motion. | Store observed events with source times, shot and frame references, alternatives, occlusion and visibility. Distinguish camera movement from subject movement. Ambiguity triggers reinspection or review. |
| Continuity editor | Use approved cast, recurring props, prior accepted events and first-reveal times. Track what is already audible. | Keep a project-scoped, time-bounded story record. Corrections invalidate dependent claims. Never promote an earlier guess into fact or import another client's identities. |
| Writer and scheduler | Rank essential events above atmosphere. Offer a concise line, a richer alternative or intentional silence. Find a legal adjacent interval without pre-empting a reveal. | Record selected event IDs, rationale, latest useful time and cue bounds. If no safe slot exists, queue a human choice or flag an extended version. Do not silently discard an essential event. |
| Independent critic | Inspect the source before seeing the proposed line or writer's confidence. Then compare supported facts, omissions, redundant audio, pronouns, chronology and style. | Return specific disputed claims with evidence. A second prompt on the same model can share the same errors. Unresolved disagreement goes to review even when both scores are high. |
| Voice and mix operator | Render the candidate, measure speech bounds, check pronunciation and compare with protected audio. Listen back computationally for dropped words or wrong names and examine the mixed file. | A back-transcript is a warning signal. Recheck actual voice intelligibility, duration, peak, clipping and sync. Preserve every prior candidate and locked take. |
| QC controller | Apply the versioned rule profile and the user's automation policy to current evidence. | Return pass, review or block with timecoded reasons, retry history and evidence. Only the server can authorize a Final. |

Sound and picture analysis can run concurrently. Write and evaluate only after their evidence is available. Share deduplicated frame references inside the authorized project. Key each stage by source revision, relevant input hashes, policy, model and prompt version. Reuse successful work on retry. A failed provider must never silently reroute private content.

### Emotional detail that remains faithful to the picture

- Prefer “Her smile fades. She folds the letter twice.” over declaring a hidden motive. For an uncertain expression, describe the movement that is visible. Leave an unsupported emotional label out.
- Test gaze shifts, a held breath, tension in the hands, changes in distance and who initiates contact. Include neutral faces, glasses, varied skin tones, low light, partial views and fast cuts. Record false positives as well as misses. No biometric identification or personality scoring is required.
- Use camera language when the choice of framing carries information. “The view widens. A second chair stands empty.” can preserve a reveal. A pan or zoom that adds no meaning can remain unspoken.
- Keep interpretation as a reviewer-visible hypothesis with supporting and conflicting evidence. A profile can favor concise, cinematic or instructional wording. It cannot turn a guess into a fact. Test emotional engagement with listeners separately from factual accuracy.

## QC console inspired by Vidchecker

The linked [Vidchecker overview](https://www.telestream.net/vidchecker/overview.htm) was inaccessible from this workspace. In [Telestream's own file QC presentation](https://www.youtube.com/watch?v=BTjaRf_8U54&t=51s), the vendor describes jumping to issues, templates, watch folders, integration, selected automatic fixes and reports at 0:51–2:27. I checked the presentation transcript. The following AD design is a proposal, with no claim of parity or current vendor licensing.

**Operator workflow** — Choose a saved profile, queue one project or a batch, run checks, inspect exceptions, approve eligible fixes, recheck affected stages and compare the two reports. Start with a local queue of explicitly selected projects. Add a watched folder only after testing file completion, duplicate detection, project isolation and exclusion of generated output.

| Check family | Example findings | Proposed response |
|---|---|---|
| Source and timeline | Missing stream, wrong cut, variable-frame-rate mapping error, offset captions, unreliable speech boundary | Hold invalid input. Show drift and the affected time span. Require confirmation of a new time map. |
| Narrative coverage | Missing key action, unread safety text, wrong person or recipient, invented motive, premature name, repeated audible fact | Reinspect the source or propose a new draft. A missing critical event or disputed identity prevents unattended acceptance. |
| Placement | Measured overrun, collision with another cue, covered dialogue, obscured chime, narration too far from action | Try a bounded new candidate in an eligible slot. Keep dialogue overlap as a warning in the existing Final rules. The unattended policy can still route it to a person. |
| Voice and language | Wrong glossary pronunciation, omitted word, unintended voice switch, excessive acceleration, unsuitable delivery | Generate a separate take only when permitted. Keep written and spoken forms distinct. Escalate unresolved wording or performance choices. |
| Audio and mix | Dropout, click, clipping, low speech level, over-ducking, buried speech, profile loudness or peak miss | For a permitted technical fix, remaster a copy and remeasure both levels and intelligibility. Never normalize away missing audio. |
| Delivery | Wrong channel layout or language tag, wrong duration, missing end marker, stale fingerprint, missing approval, incorrect filename or hash | Stop affected Final delivery. Regenerate only from authorized current assets and verify the downloaded copy. |

Build on [shared rule profiles](../../shared/rules/profiles.ts), [reports and issues](../../shared/rules/core.ts), [Final adapters](../../shared/rules/adapters.ts), [take checks](../../shared/audio-qc.ts) and [server gating](../../server/services/final-check.ts). Keep block and warn severity compatible. Store review routing, evidence and repair status separately. A missing mandatory check must never be counted as a passing check.

**Accessible inspection.** Provide a keyboard-first list sortable by time, type, severity, confidence and status. Selecting a finding plays the source, isolated voice or mix with surrounding context. Announce current time, evidence, expected and measured values, repair and recheck status. Offer before/after listening, undo, assignment and a reasoned dismissal for allowed warnings. Preserve focus during updates. Export a readable report and machine-readable JSON with rule version, revision, cue ID, time range, evidence reference, decision, action, actor type and result. Keep names, raw media and signed URLs out of shared reports.

## User thresholds and fully automated runs

Separate **quality thresholds** from **permission to act**. Today's [rule score](../../server/services/line-score.ts), [AI review](../../server/services/ai-review.ts) and [bulk approval](../../server/routes/review.ts) remain useful. A score of 95 does not establish a 95% probability of correctness. An average can hide a single serious mistake.

| Mode | What a run can finish | Where it stops |
|---|---|---|
| Assist | Suggestions and evidence | User chooses each change. |
| Automatic draft | Analysis, proposed script, voice, preview mix and QC report | Existing authored text and locked takes remain untouched. Exceptions can be worked on separately. |
| Review exceptions | Run the entire candidate workflow, recheck permitted repairs and list only exceptions plus sampled QA | Pilot output remains DRAFT until an authorized reviewer completes today's approval and lock requirements. |
| Unattended delivery · later opt-in | For validated profiles, a run with no exceptions may create a private Final under an explicit owner-approved delegation policy. | Requires new server-side authorization and audit semantics. Never impersonate a reviewer or reuse human locks. A failed check, mandatory audit, stale input or absent delegation stops automatic delivery. External publication is separate. |

**Proposed controls.** Per project choose content profile, required evidence, minimum scores by dimension, protected sounds, tolerated warnings, maximum spend, processing time, repair attempts, sampling rate and allowed actions. Show the estimated share of cues routed to people on a benchmark before saving a threshold. Organization restrictions set the ceiling. A user can make the profile stricter. Only reviewable preferences can be relaxed.

### Example decision order

1. Refuse an unauthorized or stale request. A missing required check, failed integrity test or unresolved Final block prevents the affected delivery. In the fixtures, candidateClearedForFinal represents server clearance under the proposed future policy. It can never be supplied by a user or inferred from the score. Evaluate draft eligibility separately so an unapproved candidate can still be previewed.
2. Route protected-sound collisions, unresolved critic disputes, essential omissions, uncertain identity or missing evidence to a person. Current owner-approved warnings retain their existing meaning for manual exports.
3. Compare every required dimension to its own threshold. The [synthetic cases](qc-cases.json) use evidence 95, editorial 90 and voice 90 on a 0–100 scale for testing only. Unknown scores fail closed for unattended use. A higher score on another axis cannot compensate.
4. Permit at most two authorized repair attempts per cue, within a run-wide spend and time limit. Restrict repairs to fresh candidates, new takes or technical copies. Re-evaluate all affected stages, including adjacent cue timing. Do not overwrite any authored text or alter a locked original. Stop repeated identical repairs.
5. Randomly route some would-pass cues for audit. Group the run by the most restrictive outcome. Retain the reasons and actual policy version. Existing manual approval remains available under existing rules. When a model, language, profile or source changes, invalidate incompatible scores and return unvalidated automation to shadow mode.

## Feedback and training

1. **Capture a decision, not just a thumbs-up.** Record the proposed event and cue IDs, versions, edit category, timing change, chosen take, reviewer reason, listening outcome and whether the warning was useful. Separate factual correction, style preference, timing, pronunciation and audio defect. A bulk approval, skipped cue or silence from a user is not a verified training label.
2. **Adapt within a project first.** A confirmed pronunciation, preferred wording or intentional silence can become a reversible project preference. Keep settings tenant-scoped. Using a correction to finish a job gives no permission to train a model. Existing commitments against training on client media remain in force.
3. **Build a separate learning set.** Use owned, synthetic or specifically licensed examples with documented rights for training. Require a separate opt-in for any eligible feedback contribution, record provenance, retention and revocation, redact identifying details and exclude private recordings and client media. No online updating of production weights. Quarantine conflicting labels for adjudication.
4. **Train the smallest useful component first.** Compare fixed rules with an offline ranker trained on adjudicated A/B choices and a calibrator predicting whether a candidate needs correction. Keep factual risk separate from style preference. Split by title or series before training, keep the test split untouched and evaluate on unseen cuts. Only consider tuning a generator if recurring defects persist and rights allow it.
5. **Release like software.** Version the dataset, prompt, weights, profile and evaluation report. Run the challenger invisibly alongside the incumbent, assess it with reviewers, then enable it for a small authorized group. Track drift by language and genre. Roll back on a severe missed error, data-rights issue or regression. A revoke request must trace affected datasets and models for removal, replacement or retraining according to the agreed policy.

## Benchmark and promotion tests

Use the same six clip classes in [the launch plan](README.md#pilot-scorecard). Add targeted scenes with fleeting glances, ambiguous gestures, a prop changing hands, a camera reveal, speech over action, a meaningful sound in a pause and a cut with nothing worth describing. Annotate observable facts, timing uncertainty, reveal boundaries, protected sounds and “say nothing” cases before running models.

| Experiment | Compare | Decision |
|---|---|---|
| Visual sampling | Current 3–8 inside frames plus context vs 2 fps, 4 fps and adaptive bursts | Track critical-event recall, false action claims, event timing error, frames processed, cost and latency. Keep the cheapest configuration that meets the quality gate. |
| Editorial value | Current gap prompt vs event-backed writing vs writing plus independent critique | Compare who-did-what accuracy, critical omissions, spoilers, comprehension, engagement preference and active revision time. Measure how often the critic fixes a real problem and how often it rejects a good line. |
| Timing and voice | Existing transcript pipeline vs alignment and protected-sound mapping, using the same voices | Count audible dialogue collisions, masked effects, missing ends, hard accelerations and failed renders. Check against human timing annotations and the decoded output. |
| Automation | Candidate policy in shadow mode vs independent human decisions | Report coverage, critical escapes among auto-passes, unnecessary referrals, cost per accepted minute and correction time. Count missing outputs. Do not let a system pass by referring every cue. |

**Proposed promotion bar.** Show all pilot scorecard gates, no critical regressions, at least 15% less median correction time versus current NarrateCue and measurable listener preference or comprehension benefit before enabling a more expensive path. The separate commercial target is 30% less total human effort versus the buyer's workflow. Report counts, denominators and uncertainty. Small pilot results guide development only.

Before unattended Final, agree a maximum critical escape rate and minimum automation coverage with the operator. For example, zero failures in 300 independent would-pass decisions puts the one-sided 95% binomial upper bound just below 1% (1 − 0.05^(1/300)). Cues in one film are correlated. Sample across independent titles and assess clustered uncertainty. Do not treat 300 adjacent cues as independent evidence. Keep human review for under-tested profiles and require explicit approval of the new release policy.

## Provider review and order of experiments

The supplied model names and performance claims are leads. No new model endpoint, pricing, context size, upload allowance, license or hardware requirement was verified live. Links below are verification targets. Avoid hard-coding a model ID into the roadmap contract.

| Candidate | Suitable experiment | Verify before investment |
|---|---|---|
| [Gemini video](https://ai.google.dev/gemini-api/docs/video-understanding) and [Files](https://ai.google.dev/gemini-api/docs/files) | First external challenger, using the existing [golden adapter](../../server/services/describers/gemini-video.ts). Compare window and whole-clip reasoning against current frame input. | Check available model IDs including the supplied 4 and 3.8 labels, mode, audio support, sampling, limits per file versus account, cost, retention and deletion. Current windowing uploads the whole file first. Physically trim locally if only a window may leave. No 20 GB or multi-hour product promise. |
| [TwelveLabs](https://docs.twelvelabs.io/) | Test Pegasus-style event extraction and Marengo-style search for repeated scenes or motifs only if continuity errors justify indexing. | Retrieval similarity does not prove identity. Measure retrieval accuracy, indexing cost, isolation, deletion and incremental updates after a recut. |
| [OpenAI Responses](https://platform.openai.com/docs/api-reference/responses) | Test structured critique with supported image inputs, using the existing frame path as the baseline. | Treat “GPT-6.3 Astra”, “video_read” and MP4 understanding via a file upload as unverified. Require a documented modality and a disposable capability test before planning native video. |
| [Qwen3-VL](https://github.com/QwenLM/Qwen3-VL) and [Qwen3-Omni](https://github.com/QwenLM/Qwen3-Omni) | First self-hosted challenger for bounded visual windows. Test audio-aware reasoning separately. | Check exact checkpoint license, RAM/VRAM, throughput, supported inference backend, timestamps and total GPU cost. A remotely rented GPU is external processing. |
| [InternVL](https://github.com/OpenGVLab/InternVL) and [Molmo](https://molmo.allenai.org/) | Test the proposed InternVL 3.5 for small text and fine detail, Molmo 2 for object location and transfers. | Measure gains on hard scenes and false claims. Add a specialist only if it improves accepted output enough to justify its cost. |
| [Whisper](https://github.com/openai/whisper), [AssemblyAI](https://www.assemblyai.com/docs) | Compare alignment and diarization against existing Amazon Transcribe, caption import, speech onset and stem paths. | Speaker diarization, word alignment and sound classification are separate tasks. Validate each on labeled audio. |
| [ElevenLabs](https://elevenlabs.io/docs), [Hume](https://dev.hume.ai/), [Gemini speech](https://ai.google.dev/gemini-api/docs/speech-generation) | Compare natural prosody and pronunciation with the current local voice on identical scripts. | Verify actual TTS model availability separately from video, voice rights, language, render variability, cost and fit. Keep silent test doubles for CI. |

Start with local fixtures and the existing pipeline. For external experiments, verify the provider's current documentation and terms, then require cleared media and a budget. Benchmark one change at a time. No remote service is required to open or use this plan.
