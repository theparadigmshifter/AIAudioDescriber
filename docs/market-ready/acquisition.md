# Sprint 13 · Finding a vessel or hand again

19 December 2026 · [NC19](backlog.json) · [Sprint 12](temporal-review.md) · [Local commands](../../golden/vision/README.md#sprint-13-object-review)

**Keep the feature optional and require human review.** The detector recovered all five previous misses in the development windows. Moving the playhead slightly still changed whether the reviewer saw an exchange or a tilt. A matching time and direction cannot tell us who held an object, whether someone drank, or what they intended.

## What reviewers see

Use `npm run dev:detector` after the [local setup](detector.md#local-setup). In a line’s timing controls, check scene and dialogue, choose a picture change and select **Interpret movement**. For each question compare **Before**, **Key frame** and **After**. If the hands are hidden or two objects look alike, check the continuous video. Describe only what the picture supports and listen for dialogue and important sounds before choosing a pause.

The [Zol10 handoff](ai-studio.md) uses the same QC 2 questions and source timestamps. Every newly recovered action carries the tracking warning. No additional fields, models or jobs are needed in the receiving app. The checks cannot write narration, assign ownership, mark a take ready, change speech protection, approve a delivery or train a model.

## What changed

The [worker](../../server/vision/vessel_review.py) keeps earlier results. Only an empty review can start the new [local checks](../../server/vision/acquisition.py). The first two paths address different kinds of lost evidence.

1. **One strong vessel detection.** When no region qualifies for a person check, a single isolated detection can nominate a neighboring frame in the same shot. Two different crop sizes must find the same category at consistent positions. A repeated image, competing vessel or credible phone detection blocks the retry. The tracker runs again on a working copy. It cannot request another two-frame burst.
2. **The hand disappears during a tilt.** In one region with matching vessel anchors, recheck weak endpoints and follow a distinctive non-warm color relative to a stable mouth position. Require a continuous visible shape, a rise and a return. Suppress both questions if either direction lacks support. Cuts, ambiguous faces, conflicting objects or grips and missing intermediate features block this path. Neutral objects and colors shared with the background remain difficult.
3. **Possible handoff.** Follow a single moving region with repeated vessel detections. When two grips become one, look for both hands again in two distinct crops. Keep the original test for two joint grips, visible separation of the releasing hand and continued contact by the other hand. Reject competing hands and discontinuous tracks. At most three frames get a second look.

The worker starts this pass only within 15 seconds of detector startup and starts the handoff check within three seconds of the new pass. It discards new results that take over six seconds. These are acceptance limits. The parent still enforces its existing worker timeout. The extra work reuses decoded images and runs locally. Diagnostic counts and durations stay outside QC 2.

## Measurements

A match consumes one label of the same kind within 500 ms of the key frame. Each four-second window stands alone. The [main comparison](../../golden/results/2026-12-19-acquisition.json) and [variations](../../golden/results/2026-12-19-acquisition-occlusion.json) include source times. Repeated timings on one recording measure sensitivity to sampling. Do not add them together as independent examples.

| Window group | Windows | Matched | Extra questions |
| --- | ---: | ---: | ---: |
| Original comparison | 27 | 10/10 | 0 |
| 360p and ±167 ms, plus six controls | 12 | 12/12 | 0 |
| Sprint 12 challenges, previously 3/8 | 7 | 8/8 | 0 |
| Same challenges 67 ms later | 7 | 7/8 | 1 |
| Four scenes 83 ms before original anchors | 4 | 4/7 | 0 |

The first three groups are regression tests. The last two groups test new sample positions. Detector thresholds were frozen before scoring those groups. A subsequent safety check rejects duplicate images, identical edge crops, non-increasing times and competing detections. The comparisons were rerun after that change. No result borrows evidence from another playhead.

The 27 original windows kept identical sampling times and object questions compared with [Sprint 12](../../golden/results/2026-12-19-temporal.json). All five speech controls retained the same protected intervals by duration, totaling 19.712 seconds. Median review time was 10.84 seconds and maximum time was 26.76 seconds. Peak worker memory reached 642 MiB. Two benchmarking processes shared two CPUs, with a browser test overlapping the first windows. These figures describe this machine under load.

### Where the five actions came from

| Challenge | Grip tracks started / breaks | Added time | Question and source time |
| --- | ---: | ---: | --- |
| First red vessel, +83 ms | 1 / 0 | 2.23 s | A second detection in an adjacent frame supported an approach at 231.033 s and withdrawal at 232.767 s. |
| Exchange, +83 ms | 3 / 2 | 0.45 s | Three grip checks supported a possible release at 367.233 s. |
| Green vessel, original timing | 3 / 2 | 0.16 s | The tilt supported an approach at 377.500 s and withdrawal at 379.100 s despite lost hand evidence. |

Added time measures the extra pass alone. Four of the seven challenge windows qualified for a region with repeated vessel evidence, including the recovered red vessel. Together they had eight grip tracks and four breaks. The later phase still had four qualifying regions, with ten tracks and six breaks. The four early probes had four qualifying regions, eleven tracks and seven breaks. The counts cover the person-crop pass. They do not count people.

### What still failed

At the later phase, the exchange produced three tracks, two breaks and no grip retry. The extra approach at 70.667 s came from the earlier pass. Looking beyond the window shows another lift. The [adjacent window](../../golden/vision/objects.json) labels it at 71.000 s, just outside the shifted window ending at 70.967 s. It remains scored as an extra against the unchanged [reference](../../golden/vision/temporal.json).

At −83 ms the two red scenes retained both movements. The exchange and green-vessel cycle each produced four tracks with three breaks. Both had repeated vessel detections. Three additional grip checks could not establish a handoff. Neither direction of the tilt was confirmed.

### Load sensitivity

The table uses the separate timing run. Across those 30 variations the median time was 9.73 seconds and the slowest review took 13.11 seconds. When the two live benchmarks ran concurrently, the earlier red-vessel withdrawal at 233.100 s was lost. The secondary decode returned no frames after 3,015 ms and the regression check failed. The approach remained available. With the timing run on its own, the same retry received two frames and confirmed the withdrawal in 2,732 ms including verification. The decode timeout is three seconds and the overall verification deadline is five. No timeout changed.

## Additional recordings

The [local validator](../../golden/vision/README.md#testing-additional-recordings) checked separate public samples after settings were fixed. Five windows of [hand-to-mouth gestures](https://github.com/Kasolid12/Drinkpil-Recognition/tree/671511517c7b405185e35407b9033a6b384ccba2/test/drinkpil) showed no visible vessel. Two windows from a [bottle display](https://github.com/NamHoKi/drink_classification/tree/4a9408dad7b3e1a5194f6ebab64f0ae8d58bc2bc) showed no approach to a mouth or handoff. None of the seven control windows produced an extra question. These repeated setups provide limited coverage.

The positive example is a [separate webcam test clip](https://github.com/autonomous-ai/aos/blob/f1758798edb73a9cba3d17788a8b64c83fa4a334/integrations/perception-service/tests/fixtures/images/drinking.mp4). The first object moves away and a different cup rises near the opposite end of the window. The two movements were marked from the pictures before running the detector. They sit near the window boundaries. **Both were missed (0/2)** with no extra questions. This is one separate positive example, too little to estimate accuracy across productions. It rules out treating the development results as evidence for unattended writing.

The diagnostic replay found one region with repeated detections in the webcam clip. Six samples associated a hand, including three with vessel support, but the tracker started four runs with three breaks. Initial detection alone cannot explain these misses. Check continuity separately for the two different objects and the limited evidence at each window edge. The counts cannot distinguish a legitimate change of object from a tracking error.

These are exploratory local labels. Independent annotators have yet to verify them. No recordings, frames or private manifests are included in the shared fixtures or AI Studio handoff. No footage was sent to a model service. Wrong-person assignments, independent handoffs, natural dialogue comprehension and blind or low-vision listener outcomes remain unmeasured.

## Verification

All 59 Python vision tests passed. The application suite passed 677 tests across 84 suites on an isolated database. The optional HTDemucs test was skipped because the model was absent. Type checks and the production build passed with the existing bundle-size warning. All 28 integration checks and local Zol10 and ZeroRun replays passed. English and Spanish keyboard tests exercised the three object jumps in Chromium on the existing speech fixture. The video comparisons exercise the service separately. Replays of the current and historical results passed. Resuming both completed benchmarks reproduced their archives byte for byte.

## Next decision

Keep NC19 open. For Sprint 14, label actions continuously across window edges, then compare complete and truncated evidence separately. Record why the exchange fails at each phase, including missing joint grips and missing visible release. Measure decode time under concurrent load and retain the safe fallback when deadlines expire.

Before enabling automated use, collect rights-cleared clips with new performers, neutral vessels, exchanges, competing hands and dialogue. Have independent reviewers mark actions, participants, hand visibility and protected sounds. Score wrong-person matches separately from misses and extras. Ask blind and low-vision listeners to compare comprehension and dialogue interference against a human-reviewed description.
