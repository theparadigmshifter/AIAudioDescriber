# Sprint 5 · Head turns and two-person interactions

18 December 2026 · [Previous benchmark](movement-benchmark.md) · [New results](../../golden/results/2026-12-18-turn-refinement.md) · [Additional excerpts](../../golden/results/2026-12-18-extra-turns.md) · [Replay instructions](../../golden/vision/README.md)

**Keep the selective second pass in local movement review.** A reviewer can now see one suggestion for two people turning toward each other, with source frames to check. The detector requires evidence of both movements. It makes no claim about eye contact, motive or emotion. Existing script text, takes, approvals, Zol10 jobs and exports are unchanged.

## Results

The [earlier measurements](../../golden/results/2026-12-18-movement.json) and the [new measurements](../../golden/results/2026-12-18-turn-refinement.json) use the same 20 recorded excerpts, labels and 500 ms tolerance. We used the earlier cases to develop the change. These results describe a regression test.

| Measure | Previous editor | Updated editor |
|---|---:|---:|
| Individual head turns matched | 1 of 4 | 4 of 4 |
| People turning toward each other | 0 of 1 | 1 of 1 |
| Mouth changes matched | 8 of 8 | 8 of 8 |
| Brow lifts and hand raise matched | 0 of 5 | 0 of 5 |
| Total matched | 9 of 18 | 13 of 18 |
| Unmatched suggestions | 2 | 0 |
| Median absolute timing error among matches | 167 ms | 167 ms |
| Median time to check four seconds | 1.98 s | 2.36 s |
| Frames processed | 412 | 532 |
| Peak Python worker memory | 318 MiB | 320 MiB |

The previous two extra suggestions described individual parts of the paired action. The new review identifies the paired action once at 122.917 s, about a third of a second before the marked result. All eight negative windows remained free of suggestions. These figures do not establish a zero false-positive rate.

Six windows triggered a second pass, including one head tilt that produced no suggestion. Median time increased by about 0.38 seconds. In the same run, a burst over every window used 624 frames, took a median 2.87 seconds and matched 12 of 18 with one extra suggestion. These are single CPU runs. Runtime varies with machine load.

## Additional checks

After implementing the change, we marked [eight more windows](../../golden/vision/turns.json) from the same Intel sample recordings and scored them separately. The [additional run](../../golden/results/2026-12-18-extra-turns.json) matched seven of eight individual turns. It caught all four returns from profile and both turns as the pair separated. It missed the person on the right turning farther outward. No window produced a spurious suggestion that the people turned toward each other. The still and vertical-motion cases skipped the second pass.

The assistant marked these excerpts. The recordings feature the same performers and lack usable dialogue. The generated speech control still protected narration until 3.360 s. Independent reviewers, new performers, real dialogue and blind or low-vision listener evaluations remain outstanding.

## Engineering handoff

- [Observation rules](../../server/vision/observe.py) pick at most one short interval per request. A rapid change can trigger a closer look even when the first pass lacks enough samples to suggest a turn. The dense pass inspects at most 1.7 seconds at up to 960 × 720. It checks turns only.
- [Timeline merge](../../server/services/visual-review.ts) aligns source times, checks the scene identity and removes suggestions spanning cuts. It suppresses redundant inward turns only when a supported paired event overlaps them. If the extra pass fails, the reviewer still has the original observations. A benchmark failure is surfaced.
- [Editor guide](visual-review.md) explains how to compare the frames and listen at a possible narration start. The existing report still requires review. No raw landmarks or extra model settings are sent to other apps.

## Next work

**Prioritize brow movement and hand gestures.** The five remaining misses on the original benchmark all belong to these categories. Mark additional examples of brow lifts, squinting, nodding, wrist occlusion and hand movements around the face. Test a face-relative brow measurement and side-view pose tracking against those confounders. Keep separate examples for evaluation, including the missed outward turn. Count wrong-person assignments and unsupported suggestions before deciding which cues to offer to a writer.

## Verification

The English and Spanish Chromium runs each showed one interaction from 27 source times. Keyboard controls reached the before and after frames. The selection persisted at a width of 390 pixels. The trimmed fixture used synthetic dialogue timings. The editor suggested narration at 10.000 s after the protected interval, leaving the saved take untouched.

The build, test type check and nine local Zol10 job plans passed. The PostgreSQL suite passed 651 tests across 82 suites with one optional separation test skipped. Ten Python tests passed. Re-scoring the original baseline reproduced the historical report byte for byte.
