# Sprint 3 · Review movement locally

18 December 2026 · [Scene timing](scene-check.md) · [Backlog](backlog.json) · [Vision plan](vision-qc.md) · [Zol10 handoff](handoff.md)

In the editor, open the time range of a saved description line. Choose **Check scene and dialogue**, select a picture change or choose **Use playhead**, then **Interpret movement**. Without a selection, the check centers on the line start.

1. Use **Before** and **After** to verify the suggested change against the video. Watch the surrounding shot. A face turning to the right could be incidental. A hand rising may be essential if it signals someone to stop.
2. Jump to **Possible start** to listen. The preview waits for the observed change and uses the first contiguous pause that fits the displayed phrase in the interface language. It protects the same dialogue and sounds as the scene check. A warning identifies a detected shot change between the action and pause.
3. Decide whether the action belongs in the description. All suggestions are alternatives evaluated individually. Several can compete for the same pause. Character capacity is an estimate. Check the actual voice and mix separately. The preview leaves text, timing, takes, approvals and exports unchanged.

[Frame evidence](movement-qc.md#reading-the-score) counts one check for visible image change and up to two supporting checks with adjusted start or end frames. Use the Before and After controls to verify the action at every score. Missed actions remain possible, particularly for hands holding objects.

## Local setup

Tested on Linux with Python 3.12, FFmpeg, Chromium and CPU inference. From the application directory with the usual Node dependencies installed, run

```sh
python3.12 -m venv .venv-vision
.venv-vision/bin/python -m pip install --only-binary=:all: -r server/vision/requirements.txt
E2E_CHROMIUM_PATH=/usr/bin/chromium npm run check:vision
```

The installation downloads pinned packages, including the MediaPipe models. OpenCV needs system libraries including libGL. The [worker](../../server/vision/observe.py) runs offline. The server uses `.venv-vision/bin/python` by default or an absolute interpreter path in `NARRATECUE_VISION_PYTHON`. The test command uses the default environment. The optional installation is excluded from Git and Docker. If absent, the editor reports that local vision is unavailable and scene timing remains usable.

With the [optional detector](detector.md#local-setup) enabled, [Sprint 10](person-props.md) checks the grip and a moving feature on the object in selected shots. [Sprint 11](adaptive-review.md) can recheck a missing withdrawal using the same frames. Each new question has a tracking warning and its own three jumps. [Sprint 12](temporal-review.md) can check two additional frames when the grip stays visible and the vessel becomes uncertain. [Sprint 13](acquisition.md) can recheck a small vessel, follow a complete tilt or look for a hand releasing a moving object. Use the existing source jumps and check the tracking warning. Verify both grips in the picture before describing a transfer. The existing setup continues to work without those weights.

## What the worker checks

- The [sampler](../../server/services/visual-review.ts) inspects up to two seconds on either side of the anchor, clipped to the scene check. FFmpeg keeps source timestamps, includes detected cuts, and samples roughly 4 fps outside the central two seconds and 8 fps inside, subject to source cadence. Initial frames fit within 720 × 540. A likely turn can trigger one additional 1.7-second check at up to 960 × 720, targeting about 12 fps. The worker receives RGB frames over a pipe. Both passes share a final report of at most 48 source timestamps and eight scored movement suggestions. The optional object check adds up to four review questions.
- MediaPipe face, pose and hand landmarks together with aligned eyebrow texture support rules for turns, brow lifts, closing eyes, mouth corners rising or falling, a wrist crossing shoulder height, and two people turning toward each other. Two end samples must support a performance change. The rules avoid comparisons across detected cuts and broken tracks. A single supported gesture takes priority over camera detail.
- OpenCV tracks features across the frame and checks whether enough agree on a common movement. Sustained movement is grouped. The phrasing describes how the view changes. Moving backgrounds, foreground objects filling the frame, missed cuts and occlusion can still fool the detector.
- Short glances, profiles and small faces can be missed. The [object check](object-review.md) can flag a possible change of hands for inspection. It cannot establish ownership or intent. Identity recognition, emotion classification, gaze targets, text reading and story importance remain outside this check. An empty report leaves the scene open for manual review.

## Turn checks

When one or two faces stay continuously visible and their orientation changes, the worker can request a closer look. The server selects one interval starting up to 900 ms before the strongest candidate and ending up to 800 ms after it, within the existing review range. The second pass checks head turns only. A profile can support a direction change without providing enough information to describe an expression.

A paired suggestion requires two distinct, continuous tracks and two samples supporting both inward orientations in the same pass. The editor shows the pair once and suppresses the individual inward turns that overlap it. Seeing one person turn to the right and someone else turn left at unrelated times is insufficient.

The [server](../../server/services/visual-review.ts) keeps both checks on the source clock. It filters hints spanning a detected cut from either pass. Conflicting angles or an overfull timeline retain the first pass where possible. If the extra worker fails, the editor keeps the original review. The benchmark reports a failure so an incomplete test cannot appear successful.

## Interface

The [editor](../../client/src/components/visual-review.tsx) requests `POST /api/script/:fileId/segments/:segmentId/visual-check` with only `revision` and integer source `anchorMs`. It shares project access, retention, scan checks, concurrency limits and revision checks with the scene route. A stale revision returns 409, a busy check 429 and a missing interpreter 503. Existing private media retrieval still applies. No external inference or raw frame logging is required.

The [visual-review-1 schema](../../shared/visual-review.ts) links a project, line, revision and anchor to sample times and controlled hints. Before and after are zero-based sample indices. Review is mandatory. No landmarks, source paths, raw frames or free text travel in the report. The browser supplies localized phrasing. Existing job types, cue evidence 1.0 and scene evidence 1.1 remain unchanged.

Clients can opt into `visual-qc-1` with the request header `X-NarrateCue-Visual-QC: 1`. The response wraps the old report as `report` alongside `checks`. Each check repeats the exact hint fields and two support flags, `earlier` and `later`. The client validates the schema, order, indices and scene references. Older clients still receive the original report. The updated editor accepts an unscored legacy report.

The editor requests `X-NarrateCue-Visual-QC: 2`. The strict `visual-qc-2` response preserves the report and checks and adds an `objects` array. The [review instructions](object-review.md) cover the additional key frame and tracking warning. The editor also accepts both previous formats.

## Validation and next test

The local English and Spanish browser replay uses a generated moving pattern with cuts. The selected shot produced one rightward shift from 20 frames. Keyboard jumps reached both samples and the panel retained its selection at 390 px. The [Python tests](../../server/vision/test_observe.py) exercise motion rules with fabricated landmarks and optical flow, including missing evidence and isolated foreground motion. A static packaged portrait exercises the real face and pose models and produces no movement suggestion. The local PostgreSQL run passed 643 tests across 80 suites. One optional separation test skipped because HTDemucs weights were unavailable.

The [first multi-clip benchmark](movement-benchmark.md) is now available, including misses and processing cost. **NC19 remains open.** Before wiring hints into automated writing, use rights-cleared moving footage with independently marked actions, shots, dialogue and hard negatives. Compare cut-only, 2 fps, 4 fps and adaptive sampling on the same clips. Track recall under speech, unsupported suggestions per minute, timing error, latency and peak memory by action. Keep separate clips for tuning and evaluation. Ask blind and low-vision listeners whether including each action improves comprehension. No real-world accuracy or listener benefit has been established.
