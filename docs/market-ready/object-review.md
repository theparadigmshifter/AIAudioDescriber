# Sprint 8 · Object movement review

19 December 2026 · [Backlog NC19](backlog.json) · [Vision setup](visual-review.md#local-setup) · [AI Studio preview](ai-studio.md)

## Review a moment

Open a saved line, choose **Check scene and dialogue**, select a picture change or use the playhead, then choose **Interpret movement**. A possible object movement appears as a question.

1. Compare **Before**, **Key frame** and **After**. For a possible handoff, check the original grip, the overlap and the release. Watch the surrounding shot at normal speed.
2. If tracking paused, check that the same object stayed in view. When speech overlaps, listen for what the dialogue already explains.
3. Decide whether the action changes the story. A bottle near a mouth leaves open whether anyone drank. Two hands on one object can belong to one person. Leave uncertain details out.

These controls only seek the video. Object questions have no gesture score, script text, suggested narration slot, approval or training effect. They do not change Auto or Final. An empty result still needs manual review.

## What runs locally

The [worker](../../server/vision/object_motion.py) uses OpenCV to follow distinct saturated color regions and MediaPipe to locate mouths and hands. It looks for motion relative to a stable mouth with hand support on multiple frames. For a larger region it checks one nearby grip, two separated grips on consecutive samples, visible separation of the first hand and continued proximity of the second. It loads the extra full-frame hand detector only when a moving region qualifies. No new model download is needed.

The worker stops tracks at detected cuts, intervals over 360 ms and ambiguous matches. A mouth observation can span a single missing marker or mouth sample. A possible transfer allows up to two uncertain grip samples after overlap, including at most one missing marker. The key frame always has direct evidence. Short gaps trigger a warning. The rules cannot recognize object type, verify contact, identify people or establish a transfer of ownership. Similar colors, cropped hands, fast motion, bright backgrounds and missed cuts can confuse them. Warm or neutral props can be invisible to this method.

The [service](../../server/services/visual-review.ts) runs object checks on the initial samples only, maps all three indices back to source times after any face refinement and drops observations crossing cuts found by either pass. The optional [QC 2 envelope](../../shared/visual-review.ts) adds up to four review questions within 1.8 seconds each. Only kind, indices and a gap flag leave the worker for each object observation. Plain reports and QC 1 are unchanged.

## Local evidence

The [benchmark](../../golden/vision/README.md#sprint-8-object-observations) uses 15 four-second windows. The [recorded results](../../golden/results/2026-12-19-objects.json) retain source times and resource measurements. A match requires the correct direction or possible handoff with a key frame within 500 ms of the label.

| Windows | Matched actions | Extra object questions |
| --- | ---: | ---: |
| Ten development windows, including seven controls | 4 of 4 | 0 |
| Five additional windows, including three controls | 0 of 2 | 0 |

The development set includes two approaches, one withdrawal and one handoff. The [Sprint 7 hand detector](movement-qc.md) still missed all three marked hand events in the drinking clips. Its target is crossing shoulder height. Object questions measure a different action.

The first pass on the five additional windows returned no observations. Reviewing the sampled frames corrected two coarse labels. At about 59 seconds a cut reveals a bottle already near a mouth. Around 386 seconds a cut removes the bottle from view. Neither shows a continuous movement. The first window is now a cut control. The later window still contains a genuine approach. Both the withdrawal near 63.3 seconds and the approach near 383.7 seconds were missed. The first lost face landmarks and the second lacked a continuous small marker near the mouth. The rerun uses stricter ambiguity and motion checks. Keep these windows as regression data after this inspection.

All positive cases come from the same Intel IoT DevKit driver recording. The labels were made during development. No independent reviewer or listener panel has scored these clips. The single handoff and lack of extra questions in this small sample cannot establish production reliability.

## Next decision

Keep NC19 open and object observations review-only. Compare the current rules with a local object detector on separately licensed footage. Label the action and timing before running either system. Include neutral cups, phones near faces, two-handed adjustments, identical props, people crossing, camera cuts and objects leaving the frame. Reserve unseen performers and locations. Separate visible contact from inference, report misses and extra questions per minute under real dialogue, and have blind and low-vision listeners judge whether the description improves comprehension. Keep automated drafting disabled for these observations pending that evaluation.

## Verification

The four matched key frames were at 66.800, 70.800, 72.467 and 367.000 seconds. The first approach and the handoff carried tracking warnings. The median elapsed time for a four-second window was 7.09 seconds. The slowest window took 9.74 seconds and the highest reported worker peak was 443 MiB. The shared machine was also running checks and builds. Repeat the measurement in isolation before setting a response-time budget.

All 83 application suites passed with 674 tests passing and one optional HTDemucs test skipped because the model was unavailable. The 18 worker tests passed. Both TypeScript checks and the production build passed with an existing bundle-size warning. English and Spanish Chromium checks used a trimmed clip with an object question during protected speech. Keyboard jumps reached all three frames, preserved the line timing and kept the panel within its container at 390 px. The 28 contract tests and the local Zol10 and ZeroRun replays passed. The Sprint 7 hand benchmark was rerun and the three historical reports reproduced from their saved measurements. No live consumer or provider was connected.
