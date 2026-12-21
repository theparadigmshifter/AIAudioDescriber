# Sprint 11 · Rechecking a missing withdrawal

19 December 2026 · [NC19](backlog.json) · [Prior results](person-props.md) · [Reproduce the checks](../../golden/vision/README.md#sprint-11-adaptive-review)

**Keep automatic writing off for object observations.** The local detector can ask whether an object moves away from a mouth after an approach. Review both questions before using the action in a description. A hand moving away does not establish what someone drank or whether they swallowed.

[Sprint 12](temporal-review.md) adds the follow-up test with new source frames. The results here describe Sprint 11.

## How to review

With the [optional model installed](detector.md#local-setup), run `npm run dev:detector`. Open a line's timing controls, check the scene and dialogue, select a picture moment and choose **Interpret movement**. For each question, use **Before**, **Key frame** and **After**. Confirm that the same person holds the same object throughout. If another hand obscures the object or the evidence disagrees, leave the action out. Check speech and other important sounds before choosing any narration time.

The normal start command leaves the optional detector off unless explicitly configured. The [Zol10 preview](ai-studio.md) uses the same synthetic QC 2 fixture. The editor receives the existing movement questions, times and tracking warning. It gets no model weights, retry diagnostics, coordinates or guessed identity. A retry has no permission to write a cue, change timing, render, train or approve.

## How the worker decides

1. The [shot-local pass](../../server/vision/person_props.py) looks for repeated detections of a small vessel, a stable mouth, a moving hand and a moving feature beyond that hand. It keeps all first-pass questions. Only an approach without a withdrawal in that region can trigger further inspection.
2. For one missing hand or disagreement between crop and wider view, two adjacent measured grips locate the search area. The worker tries up to three crop scales. Two views must agree within 2% of the short frame edge. A competing hand in the same view, a competing face or conflicting object detections can veto recovery. The worker never inserts an interpolated palm.
3. If the movement passes the geometry and color checks but lacks a nearby vessel detection, the worker rotates a crop to put the mouth-to-grip axis upright. At most four source frames get that additional view. It requires one nearby detection above the retry threshold matching the repeated vessel category.
4. The worker checks the trajectory again in the same shot. A surviving withdrawal must share the approach track. The [merge](../../server/vision/vessel_review.py) protects earlier results, excludes overlaps and caps the list at four. A new withdrawal always carries a tracking warning.

This retry uses pixels already decoded for the review. It cannot recover action between sampled frames. The worker checks a two-second retry budget between rotated views and before accepting evidence. Individual inference calls can finish after the deadline. The original six-second crop budget excludes the retry. The overall worker timeout remains 30 seconds.

## Reading the diagnostics

Benchmark mode records `conflicts` for first-pass samples rejected because competing evidence was present and `breaks` for additional trajectories in a region. `weakMotion` and `lostVessel` count rejected candidate segments after the geometry test. Multiple segments can represent the same event. `handChecks` counts rechecked hand frames, `rotations` counts additional object views and `retryMs` measures time spent in reinspection. Compare `firstPass` with the final questions to see if a retry actually helped.

## Local results

The [sensitivity run](../../golden/results/2026-12-19-adaptive-occlusion.json) compares the first and final pass within the same worker. Each variation uses two scenes from one Intel driving video. Each scene has an approach and a withdrawal. The matcher accepts one observation of the correct kind within 500 ms of the reference time.

| Condition | First pass | With retry | Extra questions |
| --- | ---: | ---: | ---: |
| 640 × 360 H.264 | 2/4 | 4/4 | 0 |
| Original, 167 ms later | 2/4 | 4/4 | 0 |
| Original, 167 ms earlier | 3/4 | 3/4 | 0 |
| Six negative controls | 0 questions | 0 questions | 0 |

The 360p and later windows were used to develop the retry. Each recovered two withdrawals, one by rotating a view and one by finding the hand in two crops. Across five windows that checked new views, the median retry time was 211 ms and the range was 145–559 ms. These times exclude decoding and first-pass analysis.

The earlier offset was tested after freezing the method. The first scene still missed the withdrawal labeled at 233.100 s. The trace shows no track break, six candidate segments without a nearby vessel and two additional rotated views. Keep this failure as a regression case. It shows how strongly the result can depend on which frames were captured.

Two controls from Sprint 10 and four new controls produced no object questions. Two new windows used another recording of people approaching and standing in a hallway. No control triggered the person crop pass. These results say little about false matches when two people compete for the same object. There was no independent positive recording or independent human annotation in this run.

The [27 original windows](../../golden/results/2026-12-19-adaptive.json) kept all 10 labeled movements and produced zero extra questions. First and final output were identical. Speech protection covered 19.712 seconds across five speech windows. Median full review time was 10.61 seconds, the slowest was 22.80 seconds and peak worker memory was 653 MiB. This machine was running other checks concurrently. Measure latency separately on target hardware before setting a service objective.

## Verification

The production build and test type check passed. The build retains a warning about chunks larger than 500 kB. All 42 vision tests passed. Across 83 application suites, 674 tests passed and the optional HTDemucs test skipped because the weights were absent. All 28 bridge checks and the local Zol10 and ZeroRun replays passed. English and Spanish Chromium keyboard tests exercised the three jumps, protected speech and the missing-pause warning on a separate single-approach fixture. The two-question retry was tested through the service. Run `npm run check:adaptive` to replay both archives with no media, model or provider.

## Next decision

Keep NC19 open. Compare the frozen method with an additional, narrowly timed sample burst around the missed withdrawal. Preserve the original source times and measure extra processing time on an idle machine. Before adjusting thresholds again, assemble independently labeled recordings with new performers and locations, neutral props, real handoffs, competing hands and natural dialogue. Track wrong-person assignments and false claims separately from missed motion. Include blind and low-vision listeners in deciding whether the extra questions lead to clearer descriptions. Keep approvals manual until that evidence exists.
