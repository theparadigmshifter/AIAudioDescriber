# Sprint 7 · Brow lifts, hand movements and evidence checks

[Editor guide](visual-review.md) · [Previous detector](turn-refinement.md) · [Local results](../../golden/results/2026-12-19-review.md) · [Held-out clips](../../golden/results/2026-12-19-holdout.md) · [Replay](../../golden/vision/README.md)

**Keep movement suggestions in the editor for review.** The detector can show two people raising their eyebrows at different times. It can also follow a visible hand up to a cheek in a side view. It missed all three labeled movements in two drinking scenes held out from development. A reviewer should check hands, props and off-camera action even when the report is empty.

## Reading the score

The editor shows **Frame evidence** beside the wording and source-frame controls. A separate check compares grayscale pixels in each of the last two samples against the starting image after subtracting the median brightness change. For a face it checks the area around the eyes and nose. A paired turn must pass for each face. Hand and camera suggestions use the whole picture, so unrelated motion can contribute. The check requires a measurable image change. It cannot identify a gesture on its own.

| Points | Evidence |
|---|---|
| 1 of 3 | The movement rule and pixel check pass for the selected interval. |
| 2 of 3 | The same movement and screen region also pass the rule with one earlier start or one later end. |
| 3 of 3 | Both timing variations support the observation, tested separately. |

Missing adjacent samples, shot boundaries and the 1.1-second limit can reduce the score. The additional comparisons reuse the detector. The score measures stability under changes in timing. It has no calibrated probability or editorial threshold. Even a score of three requires human review. The original script, locked take, dialogue protection, mix and export checks stay in effect.

## Detection changes

- The [worker](../../server/vision/observe.py) aligns each eye region to compensate for head roll and scale. It matches the texture of both eyebrows over two ending samples, checks contrast, and limits pitch changes and eye closure. The two faces in a paired shot keep separate left and right evidence. The system makes no claim about surprise, attention, motive or eye contact.
- In addition to existing wrist checks, the hand detector uses a shoulder-centered crop with extra space toward the face direction. It maps each palm back into source coordinates and requires a continuous, unambiguous path, independent wrist agreement in at least three samples, a stable shoulder reference and two end samples above or below the threshold. It skips missing detections. The new hand check uses the hand model packaged with the existing local MediaPipe installation.
- The optional dense turn pass can insert extra timestamps. The [server](../../server/services/visual-review.ts) matches checks to the original action, region and absolute before and after times before reindexing. A missing match fails the review. No image or landmark data is sent to the editor.

## Results and limitations

| Evaluation | Matched | Extra suggestions |
|---|---:|---:|
| Original development clips | 18 of 18 | 0 |
| Additional turns | 7 of 8 | 0 |
| Additional gesture development clips | 2 of 2 | 0 |
| Held-out drinking gestures | 0 of 3 | 0 |

A match requires the same action and region within 500 ms. The original clips had a median absolute timing error of 125 ms. The median time to inspect four seconds of footage was 2.90 seconds on those clips. The [recorded run](../../golden/results/2026-12-19-review.json) and [held-out measurements](../../golden/results/2026-12-19-holdout.json) retain the timings and evidence scores.

The original 20 clips were used for development. The five previous misses were four brow lifts and one raised hand. The separate turn set still misses the person on the right turning farther outward. It catches the return from profile and both people turning away in a different shot. The generated cut control and the speech-protected pan check remain in the suite.

The nine [additional examples](../../golden/vision/gestures.json) became development data during this sprint. Inspection of the source every 200 ms corrected two rough lift times to 166.200 s and 303.200 s. Two apparent drops in the first labels were a cut at about 42 s and a movement toward the wheel around 340 s. These remain negative controls. The hand model was adjusted using the two lifts. Keep those scores separate from the [four later clips](../../golden/vision/holdout.json), selected after the adjustment. No thresholds were changed in response to the held-out results.

The held-out clips contain three marked movements with a bottle and two negative windows. They come from the same recording collection. No extra suggestions appeared there. Two examples without an extra suggestion provide little evidence about the false-positive rate. These assistant labels need independent review. Tests used cached Intel IoT DevKit footage and synthesized speech. CPU timings reflect a shared machine with concurrent tests and should not be compared as controlled performance measurements.

## Next decision

Leave NC19 open. Evaluate object occlusion using separate footage of hands holding cups, phones and small props, including partial exits, different camera angles and gestures during real speech. Label hand visibility, action and person separately. Test whether tracking adds correct observations without introducing hand swaps or motion inferred across cuts. Preserve the bottle clips as regression cases and collect a new independent evaluation set before making a release claim. Blind and low-vision listeners should judge whether each suggestion improves comprehension before any automatic writing policy uses it.

## Verification

All 83 application suites passed with a disposable local PostgreSQL database. Of the 673 tests, 672 passed and one optional dialogue separation test was skipped because the model was absent. All 14 worker tests passed. The test type check and production build passed with the existing bundle-size warning. The 28 contract checks and the local Zol10 and ZeroRun replays passed.

The English and Spanish Chromium runs each found four movement suggestions in the paired brow fixture. The tests checked score labels, keyboard jumps, preserved timing and the review panel at 390 px. These checks cover the review workflow. They do not certify the full mobile layout or screen reader experience. Re-scoring the saved review, held-out run and earlier baseline reproduced all three Markdown reports byte for byte.
