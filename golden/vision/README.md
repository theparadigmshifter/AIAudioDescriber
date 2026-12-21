# Local movement benchmark

This is a development set for [NarrateCue movement review](../../docs/market-ready/visual-review.md). It tests the timing and labels of visible changes. The camera controls test speech protection separately.

## Replay

With the Node dependencies installed, `npm run benchmark:vision -- --baseline` scores the [saved run](../results/2026-12-18-movement.json) without Python, downloads or media. It writes `golden/.cache/vision/baseline.md`. See the [interpretation](../../docs/market-ready/movement-benchmark.md) for known limits.

Use the [local Python environment](../../docs/market-ready/visual-review.md#local-setup), the application dependencies, FFmpeg with Flite, and the bundled Silero model. From the application root run

```sh
npm run benchmark:vision -- --controls
npm run benchmark:vision
npm run benchmark:vision -- --score-only
```

The first command generates two controls, the second measures all cases, and the third recomputes scores from the local run. Measurements and reports are under `golden/.cache/vision/` as `controls.json`, `controls.md`, `run.json` and `run.md`. A complete run starts 110 workers. No provider or project is involved. The scorer checks the labels, sampler, worker and dependency file hashes before replaying cached results. Remeasure after changing the environment or FFmpeg.

The full run requires five original MP4s, already cached in this workspace. To set up a new machine, place the five files from [Intel IoT DevKit sample videos](https://github.com/intel-iot-devkit/sample-videos) in `golden/.cache/vision/`. The following optional download step contacts the public repository. The benchmark itself is offline and checks each file against [labels.json](labels.json) before decoding.

```sh
mkdir -p golden/.cache/vision
for name in head-pose-face-detection-female head-pose-face-detection-male head-pose-face-detection-female-and-male driver-action-recognition classroom
do
  curl --fail --location --output "golden/.cache/vision/$name.mp4" "https://raw.githubusercontent.com/intel-iot-devkit/sample-videos/master/$name.mp4"
done
```

Intel IoT DevKit sample videos, [Attribution 4.0 International](https://github.com/intel-iot-devkit/sample-videos/blob/master/LICENSE). Source videos remain unmodified in the ignored cache. Only time labels and aggregate or per-case measurements belong in the repository. No frames, landmarks or actor names are included in the results.

## Turn checks

Run `npm run benchmark:vision -- --turns` for [eight additional windows](turns.json) from the same three head-pose videos. Run `npm run benchmark:vision -- --turns --score-only` to re-score the cached JSON. Reports go to `golden/.cache/vision/turns.md`. These separate checks cover a return from profile, two people turning outward, vertical movement and a still interval. The command fails if a clip produces a spurious paired interaction. The original 20-window score remains comparable.

The updated adaptive setting can request one extra face-only pass of at most 1.7 seconds. The worker triggers it on the strongest change over at most three steps in 500 ms, above 0.16 eye spans of normalized horizontal nose displacement. That threshold selects footage for inspection. It does not establish a turn. The second pass targets approximately 12 fps at up to 960 × 720. Compare the total processed frames, including the extra pass, separately from the number of unique frame times available to the reviewer. The historical baseline predates this change.

To exercise the editor with the paired shot, run `E2E_CHROMIUM_PATH=/usr/bin/chromium E2E_VISION=pair npm run check:keyboard`. This uses the cached Intel head-pose video with both people. The browser fixture trims the source, adds a white lead-in and replaces audio with a test tone. The test checks for a single interaction, a time within 500 ms of the marked result, keyboard jumps to both source frames and a preserved selection on a phone-sized layout. The runs use local stand-ins for drafting and voice. See [Sprint 5 results](../../docs/market-ready/turn-refinement.md).

## Reading a run

- Each case spans the four seconds centered on `anchorMs`. Each reference is an action, region and approximate time of the visible result in source milliseconds. Directions are screen-relative. Each action and region appears at most once per case. The scorer rejects repeated references. Subdivide longer sequences containing repetitions.
- The assistant visually marked the frames before running the detector. Head pose was inspected at quarter-second intervals around the expressions and turns, with coarser checks for the driver and classroom. A paired turn is one interaction. A head tilt, a person standing and glare should not imply a pan or a horizontal head turn. Brief blinks were not labeled exhaustively.
- A match uses the closest **After** sample with the exact action and region within ±500 ms. Extra suggestions include duplicates, individual components of a paired action and correct changes outside the tolerance. Review these before treating them as false claims. Extras per minute divide the count by all inspected minutes, including negatives. Median absolute timing error excludes misses. An empty value means no measurement.
- Each setting retains detected cuts. `cuts` keeps the first frame and cuts alone. `2fps` and `4fps` add regular samples. The current detector requires four continuous samples in 1.1 seconds with gaps no larger than 360 ms. The first two settings serve as negative controls for this detector. A different temporal model would need its own evaluation.
- `adaptive` is the editor default. It targets 4 fps increasing to 8 fps near the anchor, within 720 × 540. `burst` raises the central target to about 12 fps and the bounds to 960 × 720. Source frame cadence affects actual sampling. The 12 fps shots yield about 6 fps in the initial central interval. Scaling above the source size adds no source detail. The burst changes two variables together.
- Runs rotate mode order. Wall time covers decode, process startup, analysis and response validation. Linux peak resident memory is for the largest Python worker in the group. FFmpeg, server memory, speech detection and editor interaction are outside this measurement. One run per setting and excerpt gives a local cost estimate.
- The generated pan overlaps synthetic speech. The run fails if the default misses it, repeats it, proposes narration before detected speech protection ends or describes motion across the cut-only control. Zero matches on sparse settings are allowed.

Keep the set for regression checks. Use separate performances and independent labels for any release claim or tuning decision. These clips cannot establish story relevance, human listening quality, reliable micro-expression reading or intent.

## Sprint 7 evidence replay

With Node dependencies alone, run `npm run benchmark:vision -- --review --saved` and `npm run benchmark:vision -- --holdout --saved` to rescore the saved Sprint 7 results. The commands check historical labels and the scoring module against their recorded fingerprints and write the reports to the ignored cache. They do not run the detector.

For fresh measurements use the same cached videos and local worker as above. No credentials or live projects are required.

```sh
npm run benchmark:vision -- --review
npm run benchmark:vision -- --review --score-only
npm run benchmark:vision -- --holdout
npm run benchmark:vision -- --holdout --score-only
E2E_CHROMIUM_PATH=/usr/bin/chromium E2E_VISION=brows npm run check:keyboard
```

The review command uses the editor's adaptive sampling. It checks the 20 original cases, eight turn cases, nine [additional clips](gestures.json) and both generated controls. It fails on a missed original or gesture target, fewer than seven matched turns, unexpected suggestions, missing evidence scores or broken speech and cut controls. The [four held-out windows](holdout.json) are measured separately, with no minimum score. Each command saves JSON and Markdown in the ignored cache. The score-only options verify source and label fingerprints before rescoring. The browser replay checks the paired brow movements and their localized evidence scores, source jumps, keyboard access, mobile layout and preserved line timing in English and Spanish. See [Sprint 7](../../docs/market-ready/movement-qc.md) for label corrections and known misses.

## Sprint 8 object observations

Use the same cached Intel samples C and D. Run `npm run benchmark:objects` to measure the QC 2 path on [15 windows](objects.json) and record observations, source times, elapsed milliseconds and worker peak KiB in `golden/.cache/vision/objects.json`. Run `npm run benchmark:objects -- --saved` to check the [recorded result](../results/2026-12-19-objects.json) against its archived digest and the current labels without decoding media. The expected action must match the key frame within 500 ms. Report extra observations separately. This is a diagnostic, with no launch threshold.

The [Sprint 8 notes](../../docs/market-ready/object-review.md) document cut corrections and limitations. The earlier hand benchmark uses a different target. Keep its scores separate. Run `E2E_VISION=objects npm run check:keyboard` for the local bilingual browser check. The test trims, scales and masks a clip from the CC BY 4.0 driver recording. The output media stays in ignored test directories.

## Sprint 9 detector comparison

`npm run benchmark:detector -- --saved --sprint9` rechecks the [Sprint 9 comparison](../results/2026-12-19-detector.json) offline. The replay requires Node dependencies. It checks the archived result digest and label fingerprints. For live measurements also install the [local detector](../../docs/market-ready/detector.md#local-setup) and cache the Sprint 8 samples C and D plus these three additional public video files. Use the names and SHA-256 digests in [detector.json](detector.json).

| Cached name | Source | Purpose |
| --- | --- | --- |
| conveyor.mp4 | Intel IoT DevKit [bottle-detection.mp4](https://raw.githubusercontent.com/intel-iot-devkit/sample-videos/master/bottle-detection.mp4), CC BY 4.0 | Hands, nearly identical bottles and occlusion |
| itaccess-excerpt.mp4 | [Able Player sample](https://raw.githubusercontent.com/ableplayer/ableplayer/b1d2f9df83fa3cc43c8c38f41a9bd942dd15b308/media/itaccess-excerpt.mp4) | Recorded interviews and a speaker cut |
| wwa.mp4 | [Able Player sample](https://raw.githubusercontent.com/ableplayer/ableplayer/b1d2f9df83fa3cc43c8c38f41a9bd942dd15b308/media/wwa.mp4) | Narration over desk work and an interview |

Keep media under `golden/.cache/vision`. Sample references are for local evaluation. Check redistribution rights separately. The live benchmark includes the Sprint 10 and 11 passes documented below. The worker must load and run the verified model. Score each kind once per label within 500 ms of its key frame. Require six regression matches, no extra regression questions and some detector-protected speech in every speech control. Report the new clips separately, including all misses. The Sprint 9 exploratory trial had no minimum recall for the additional windows.

Run `E2E_VISION=detector E2E_CHROMIUM_PATH=/usr/bin/chromium npm run check:keyboard` for the bilingual keyboard test. This combines a trimmed driver clip and separate interview audio in a temporary test project. It exercises protected speech with no continuous narration pause. This artificial pairing cannot measure how well the action relates to the dialogue.

## Sprint 10 person and prop comparison

The archived Sprint 10 comparison used the local model and samples listed above. Each four-second window used the same image samples for all three methods. The Sprint 10 results store Sprint 8 in `baseline`, Sprint 9 in `previous` and Sprint 10 in `objects`. The optional `association` diagnostics contain aggregate crop, grip, detection, feature and multiple-face counts plus elapsed milliseconds. They never enter the editor response.

Run `npm run benchmark:detector -- --saved --sprint10` to verify the [Sprint 10 results](../results/2026-12-19-person-props.json) against the pinned archive and label fingerprints without video or Python. The scoring rule is unchanged. Require six original matches and four additional matches, with no extra questions and protected speech in each speech control. The four additional movements now belong to the development set.

The original variation run tested the two drink scenes at a 167 ms later anchor and separately in a 640 × 360 H.264 copy. It also checked two previously unused reaching and seat-belt windows for spurious questions. Running the variation benchmark writes a local video and `occlusion.json` under the ignored cache. Compare the [recorded variations](../results/2026-12-19-occlusion.json) on the original source clock. Re-encoding results can vary across FFmpeg builds. The [Sprint 10 report](../../docs/market-ready/person-props.md) explains the limitations.

Use `npm run benchmark:occlusion -- --saved --sprint10` to rescore the recorded variations against current labels without FFmpeg, Python or local media. The check requires the two approaches in each variation and rejects extra questions. It reports missed withdrawals separately so future improvements can recover them.

## Sprint 11 adaptive review

Use `npm run benchmark:detector -- --saved --sprint11` and `npm run benchmark:occlusion -- --saved --sprint11` with the Node dependencies to verify the pinned Sprint 11 archives offline. The [27-window comparison](../results/2026-12-19-adaptive.json) and [12-window sensitivity run](../results/2026-12-19-adaptive-occlusion.json) include code fingerprints. The commands above with `--sprint10` still replay the earlier archives.

To measure the current worker from source, keep the files above plus Intel IoT DevKit's [face-demographics-walking-and-pause.mp4](https://github.com/intel-iot-devkit/sample-videos/blob/master/face-demographics-walking-and-pause.mp4) (CC BY 4.0) in the ignored cache. Use the [local detector setup](../../docs/market-ready/detector.md#local-setup). Run the following from the app root.

```sh
npm run check:detector
npm run benchmark:detector
npm run benchmark:occlusion
```

The commands check the media hashes and write `detector.json` and `occlusion.json` under `golden/.cache/vision/`. Compare the first pass and final output on identical frames. The main comparison stores Sprint 8 in `baseline`, Sprint 9 in `previous`, Sprint 10 in `firstPass` and the current result in `objects`. The variation run reports timestamps in source milliseconds with matches in `observations`. A match consumes one reference of the same kind within 500 ms.

The variation check requires both movements in each previously tested 360p and +167 ms window, retains every first-pass question and rejects extra observations in any window. A new −167 ms offset measures sensitivity separately. Four additional negative controls cover a hand near an ear, red clothing and two people in a hallway. Keep new misses visible. These variations reuse the two original actions in each shot. See [interpretation and limits](../../docs/market-ready/adaptive-review.md).

## Sprint 12 temporal review

Use `npm run benchmark:detector -- --saved --sprint12` and `npm run benchmark:occlusion -- --saved --sprint12` to replay the [Sprint 12 comparison](../results/2026-12-19-temporal.json) and [timing probes](../results/2026-12-19-temporal-occlusion.json) against their pinned archives and labels without media. For a fresh measurement, use the local setup and live commands above. The temporal pass uses the existing detector setting. The standard command leaves this model off.

The earlier playhead is now part of the regression set. All three variations require four matches and no extras. The first earlier window also requires two fresh frames, confirmation and a warning on the new withdrawal. The timing group moves both red-drink windows and the handoff 83 ms later. The [new windows](temporal.json) check other actions and controls. Both groups record misses and extras separately from the tuning cases. See [Sprint 12 results](../../docs/market-ready/temporal-review.md) for the interpretation.

## Sprint 13 object review

Run `npm run check:adaptive` to rescore the [27 original windows](../results/2026-12-19-acquisition.json) and [30 variations](../results/2026-12-19-acquisition-occlusion.json) without media or weights. The saved checks verify input fingerprints and reconstruct the scores. Use the live commands in [Sprint 11](#sprint-11-adaptive-review) to rerun the detector with local video.

The timing and new-window groups now require eight matches and zero extras. The phase group repeats these seven windows 67 ms later. The probe group tests four windows 83 ms before their original anchors. Each window runs in isolation. Compare the observed source times, repeated detections, grip tracks and tracking warnings in the [results](../../docs/market-ready/acquisition.md). The new groups report all misses and extras separately from regression checks. Never combine their outputs to score one window.

## Testing additional recordings

`npm run benchmark:validation` scores a separate manifest under `golden/.cache/vision/validation/labels.json`. Keep the authorized local MP4s next to this file, in the ignored directory. The command accepts lowercase anonymous file names and checks each SHA-256 digest. It refuses exact copies of the known development sources, repeated source windows and labels outside a four-second window. A new digest cannot establish independence on its own. Use independent reviewers to label new performers and scenes before running the worker. Keep alternate encodes and overlapping excerpts in the same evaluation group.

The example below illustrates the label format. Replace the example digest with the recording's SHA-256. Use an empty events list on negative controls. The accepted labels are `toward_mouth`, `away_from_mouth` and `possible_handoff`. All times are source milliseconds.

```json
[
  {
    "clip": "scene-01.mp4",
    "sha256": "0000000000000000000000000000000000000000000000000000000000000000",
    "anchorMs": 7200,
    "events": [["toward_mouth", 6450], ["away_from_mouth", 8410]]
  }
]
```

The command reports per-window counts by manifest position. It uses the same one-to-one 500 ms matching tolerance and never promotes results into the published fixtures. Counts cannot establish that the right hand or person was tracked. Inspect that separately. No customer material belongs in the shared benchmark.

For a breakdown run `npm run benchmark:validation -- --diagnostics`. Each row adds counts for regions supported by repeated detections, associated and anchored grips, track starts and breaks, conflicts and grip checks. It also reports whether new views recovered a detection or supported a tilt. The final counts distinguish windows without target events from windows with actions. Zero regions means that no person crop qualified. It does not rule out a detection in the earlier marker pass. The diagnostic output omits names, file hashes, images, coordinates and timestamps.

### Resuming an interrupted comparison

Both live benchmarks checkpoint each complete window in the ignored cache. If interrupted, run `npm run benchmark:detector -- --resume` or `npm run benchmark:occlusion -- --resume` with the same local environment. Each command checks the worker, scoring and label fingerprints, media hashes and completed case order before continuing. Start a fresh run after changing the runtime or FFmpeg. A partial result is never used by `npm run check:adaptive`.
