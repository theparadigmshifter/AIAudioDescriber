# Sprint 10 · Following a small object through a shot

19 December 2026 · [NC19](backlog.json) · [Editor controls](object-review.md) · [Detector setup](detector.md#local-setup) · [Reproduce the measurements](../../golden/vision/README.md#sprint-10-person-and-prop-comparison)

**Keep this pass optional and review-only.** A reviewer can check movement toward or away from a mouth. The observations do not establish contact, drinking, a person's identity or who owns the object.

[Sprint 11](adaptive-review.md) follows up on the missed withdrawals. The results below describe Sprint 10.

## What changed

In the two red-drink clips, the original pose estimate occasionally jumped to the passenger. The upright bottle was visible to YOLOX-Tiny on several frames, then recognition faded as the driver tilted it. The earlier color tracker deliberately excluded warm hues to avoid following skin. Enlarging or rotating the crop alone also produced inconsistent detections.

The [new worker pass](../../server/vision/person_props.py) separates shots at detected cuts. It checks up to two local regions per shot where the same vessel category was detected repeatedly. Within a region it estimates the mouth and hands again. A full-frame face check rejects a grip if another visible face is similarly close. Competing hands, conflicting object evidence and abrupt jumps end the track. A single missing sample can be bridged when neighboring observations are at most 360 ms apart. A conflict always forces a restart.

An observation requires repeated vessel evidence along the grip track, movement relative to a stable mouth, two consecutive near-mouth samples and a moving color feature on the far side of the hand. The worker compares hue over time and can follow warm colors here because the extra checks restrict the search. A matching feature is still a proxy. A plain glass, a hidden label, similar clothing, a fast cut or an unseen second face can defeat these rules.

The [merge step](../../server/vision/vessel_review.py) preserves existing observations first and suppresses overlapping or duplicate additions. The additional stage is limited to 48 crops with a six-second budget checked between crops. A failed or over-budget retry keeps the prior detector result. The original worker process still has a separate 30-second wall-clock timeout. Only aggregate counts and times are added to offline profiling. The editor receives the existing QC 2 response, with no crops, coordinates or person identifiers. Tracking ends with the request.

## Trying it locally

The model is installed in the current local environment. With the optional worker set up, run `npm run dev:detector` to verify the model and enable the detector in the development server. Use the usual `npm run dev` without the detector setting to return to baseline. No model is downloaded during review.

On a saved line, choose **Check scene and dialogue**, pick a moment and choose **Interpret movement**. Review **Before**, **Key frame** and **After**. All additional observations have a gap warning because direct object recognition may be incomplete. Confirm that the same hand and object stay together. Check the surrounding dialogue before considering a manual edit.

The local Zol10 and AI Studio handoff continues to use the existing QC 2 fixture. No sibling edits, new job type, database changes or browser model are required. The questions cannot update the script, create a take, approve an export or enter training.

## Timing sensitivity

The [variation checks](../../golden/results/2026-12-19-occlusion.json) used two versions of each red-drink window. We first re-encoded the picture at 640 × 360 with H.264 and then separately moved the anchor 167 ms later in the original recording. Both variations recovered both approaches and missed both withdrawals. Neither raised any extra questions. Two previously unused clips of reaching and adjusting a seat belt also produced no object questions. The person pass did not activate on those two controls, so they do not validate grip assignment under contention.

| Red-drink test | Toward mouth | Away from mouth | Extra |
| --- | ---: | ---: | ---: |
| Original development windows | 2/2 | 2/2 | 0 |
| Re-encoded at 360p | 2/2 | 0/2 | 0 |
| Anchor shifted 167 ms | 2/2 | 0/2 | 0 |

A match requires the correct direction within 500 ms of the original manual label. Under both changes, the model still associated hands with mouths in at least 20 of 23 crops in each window. Per-frame hand availability alone cannot explain a missed withdrawal. The full trajectory, including evidence of the prop itself, matters. These are repeat views of the same two actions in each direction. Counting them as independent examples would overstate the evidence.

## Main comparison

The [27-window replay](../../golden/results/2026-12-19-person-props.json) compares all three methods on the same decoded samples and cuts. The 15 earlier windows retained identical object results. On the 12 Sprint 9 additions, the number of matched actions increased from zero to four. There were no extra questions in either group. The five recorded-speech controls retained 19.712 seconds of detector protection over 20 seconds, including padding.

| Window | Toward mouth | Away from mouth | Grip associated | Vessel near grip | Multiple faces detected |
| --- | ---: | ---: | ---: | ---: | ---: |
| First red drink | 231.067 s | 232.800 s | 22/23 | 4/23 | 0/23 |
| Second red drink | 240.800 s | 242.533 s | 21/23 | 5/23 | 3/23 |

The largest absolute key-frame error was 367 ms. These examples contain two people, but the face detector seldom saw both together. The results show the value of isolating the relevant grip. They provide little evidence about assigning an object to the right person in a crowded shot. All positive examples come from the same recording and were used in development. Independent human validation remains outstanding.

The extra pass activated in eight windows. Its median time among those windows was 2.03 seconds. Total review time across all windows had a median of 10.64 seconds and a maximum of 21.84 seconds. Peak vision worker memory reached 655 MiB. Builds, tests and other measurements ran concurrently on this shared machine. A controlled latency comparison is still needed.

## Verification

The test type check, production build, 32 vision tests and 83 application suites passed. Of the application tests, 674 passed and one optional HTDemucs test skipped because its weights were absent. The build retained a bundle-size warning. All 28 contract checks and the local Zol10 and ZeroRun replays passed. The English and Spanish Chromium keyboard tests checked all three jumps, the speech warning, absence of a usable pause, retained timing and the panel at 390 px. That test uses a separate driver clip with overlaid interview speech. The red-drink measurements run through the service directly.

## Next decision

Keep NC19 open. Prioritize withdrawals under timing and encoding changes. Capture aggregate reasons for rejecting each candidate, including a missing vessel detection after tilt, ambiguous palm, insufficient feature motion and a broken track. Compare a bounded second sample window with the current timing on an idle machine. Keep the competing-person and cut checks intact.

Freeze the next method before testing unseen actors, locations, neutral-colored objects, real exchanges between people and naturally overlapping speech. Have independent reviewers label grip visibility, motion and timing. Measure false assignments as well as missed actions. Ask blind and low-vision listeners whether the observations improve comprehension before considering automatic script use.
