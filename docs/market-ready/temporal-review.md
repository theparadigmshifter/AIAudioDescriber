# Sprint 12 · Checking frames between samples

19 December 2026 · [NC19](backlog.json) · [Sprint 11](adaptive-review.md) · [Reproduce the comparison](../../golden/vision/README.md#sprint-12-temporal-review)

**Keep object questions review-only.** A bottle or hand can be visible for just a few frames. The new check looks for additional support for a withdrawal when the original samples show movement but the detector loses the tilted vessel. It cannot establish drinking, intention, ownership or a person's identity.

## Editor and integration

Run `npm run dev:detector` with the [verified local detector](detector.md#local-setup). In a line's timing controls, check the scene and dialogue, choose a picture change and select **Interpret movement**. Verify **Before**, **Key frame** and **After** for each question. Look for changes in the grip, other people and shots. If the evidence is ambiguous, leave the action out. Check dialogue and protected sounds separately before writing.

The [AI Studio handoff](ai-studio.md) retains the same QC 2 response. Extra frames are internal evidence. They never replace the original jump times or change the selected line, speech protection, rendering, approval or training. No weights or detector settings are needed in a sibling app. Standard startup leaves this detector off unless explicitly configured.

## Retry rules

1. The [worker](../../server/vision/person_props.py) first requires a confirmed approach, a continuous grip in one shot, measurable movement away from the mouth and a moving feature on the far side of the hand. Existing crop and rotation checks get the first opportunity to resolve a missing detection.
2. Only a remaining candidate with adjacent observed grips can request a burst. [The service](../../server/services/prop-burst.ts) decodes from the same source origin. It picks the nearest new timestamp strictly on each side, within 110 ms and inside the two neighboring sample times. A detected cut, duplicate pixels, a missing side or invalid frame timing prevents confirmation.
3. Both new frames must pass fresh hand, mouth, face, feature and rotated vessel checks. An ambiguous association or conflicting prop blocks the addition. The worker verifies an existing candidate. The main pass keeps its original before, focus and after indices. The existing merge rules and mandatory tracking warning still apply.

There is at most one request for two RGB frames, sent over the worker pipe. The worker receives no source path or credentials. A secondary decode has a three-second timeout. The burst has a five-second acceptance deadline including decoding. The parent declines it if more than 22 seconds have elapsed on the 30-second worker clock. Expired or unavailable supplementary evidence leaves the original questions in place. The original hard process timeout can still fail the whole review.

The optional offline profile counts the extra frames supplied in `burstFrames`, records elapsed wall time in `burstMs` and flags whether both views passed in `confirmed`. Burst time is included in `retryMs`. A confirmed candidate can still be suppressed by the merge. Only the final questions count as observations.

## What changed in the measurements

A match consumes one label of the same kind within 500 ms. The [Sprint 11 run](../../golden/results/2026-12-19-adaptive-occlusion.json) is frozen. The [Sprint 12 run](../../golden/results/2026-12-19-temporal-occlusion.json) kept every earlier observation. Only one of its 19 windows needed new frames.

| Repeated scenes | Sprint 11 | Sprint 12 | Extra questions |
| --- | ---: | ---: | ---: |
| H.264 at 640 × 360 | 4/4 | 4/4 | 0 |
| Playhead 167 ms later | 4/4 | 4/4 | 0 |
| Playhead 167 ms earlier | 3/4 | 4/4 | 0 |
| Six controls | 0 questions | 0 questions | 0 |

The first red-bottle scene, viewed from 231.633 s, previously lost the withdrawal. Both neighboring frames supported the tilted bottle. The original key frame at 232.767 s was 333 ms ahead of the label. The two-frame check took 2.44 seconds in a standalone development run and 4.00 seconds in the shared benchmark. One example is insufficient to predict typical latency.

### New probes after freezing the method

| Probe | Matched | Extra questions | Evidence |
| --- | ---: | ---: | --- |
| Red scenes, 83 ms later | 2/4 | 0 | The first scene never started a person crop. The second retained both actions. |
| Handoff, 83 ms later | 0/1 | 0 | Ten of 23 crops had an associated grip. The person track broke twice. |
| Earlier driver's withdrawal, 68.9 s | 1/1 | 0 | The original tracker located it at 68.7 s. |
| Green-bottle cycle, 378.1 s | 0/2 | 0 | Seven of 23 crops had an associated grip. The person track broke twice. |
| Passenger turn and moving similar bottles | 0 questions | 0 | Neither control triggered the person crop pass. |

These probes matched **3 of 8** labeled actions. There were no extra object questions. A retry cannot repair a missing initial track. The handoff uses a different detection path, so improving vessel confirmation alone will not fix it.

The extra timing cases repeat known actions. The [new windows](../../golden/vision/temporal.json) use other selections from the local driving and conveyor recordings. The green-bottle windows were visible in earlier exploratory material. All positive examples still come from the same driving recording. An attempt to locate an independent public recording was blocked by the network. There are no independently labeled positive recordings or blind listener results here. These measurements describe development behavior only.

## Verification

The type check and production build passed. The build still warns about chunks larger than 500 kB. All 47 Python vision tests passed. All 84 application suites passed on a normal-priority rerun, with 677 tests passed and one optional HTDemucs test skipped because its weights were absent. The initial low-priority run exceeded the five-second limit on a WAV regeneration test. Both runs used an isolated test database.

All 28 bridge checks and the local Zol10 and ZeroRun replays passed. English and Spanish Chromium tests exercised the keyboard controls on the separate speech-overlay fixture. The recovered withdrawal was verified through the service. The private validation command rejected a development hash and processed a synthetic test pattern without extra questions. The pattern is excluded from the results.

The initial 27-window comparison stopped on its last window with an incomplete detector pass during concurrent tests. The benchmark now saves completed windows to the ignored cache and can verify their inputs on resume. Production timeouts remain unchanged.

The [completed rerun](../../golden/results/2026-12-19-temporal.json) retained identical sample clocks and object observations across all 27 original windows. It matched all ten labeled actions with zero extras, retained 19.712 seconds of protected speech across five controls and never requested a burst. The median review took 9.11 seconds, the slowest took 23.81 seconds and the worker peaked at 613 MiB. Concurrent load varied. These are development timings. Resuming from the completed checkpoint produced identical output. The current and historical archive checks passed.
See [Sprint 13](acquisition.md) for the follow-up on these misses and the new timing probes.

## Next decision

Keep NC19 open. For Sprint 13, prioritize the point where tracking starts and the point where one person's grip ends. The new misses appeared before a two-frame retry could help.

1. Compare a second sampling phase against the current first pass on the new 83 ms shift. Count how often the vessel is seen twice, how many grip tracks start and where they break. Keep both grids on the same source clock. Never assemble a handoff from unrelated people or across cuts.
2. Keep the green-bottle cycle, shifted exchange and shifted red scenes as regression cases. Measure each action once per window. Report wrong-person assignments separately from extra and missing actions. Test processing time under realistic load.
3. Use the [additional-recording validator](../../golden/vision/README.md#testing-additional-recordings) for authorized, independently annotated footage with different performers, genuine handoffs, neutral objects and natural dialogue. Freeze the method before opening the results. Have blind and low-vision listeners compare comprehension and the impact on dialogue before considering unattended drafting.
