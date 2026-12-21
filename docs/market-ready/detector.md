# Sprint 9 · Local object detector trial

19 December 2026 · [NC19](backlog.json) · [Editor controls](object-review.md) · [Reproduce the comparison](../../golden/vision/README.md#sprint-9-detector-comparison)

**Keep the detector off by default.** YOLOX-Tiny recovered two earlier misses. It missed every labeled movement in the new drink clips and increased processing time. Reviewers can try it locally. Object questions remain excluded from scripting, training, synthesis, approval and delivery.

[Sprint 10](person-props.md) extends this optional path. The scores below describe Sprint 9. Use `npm run benchmark:detector -- --saved --sprint9` to replay that version.

## Results

We compared Sprint 8 with Sprint 8 plus the optional detector on the same frames, source clock, cuts and pose observations. A match needs the correct action within 500 ms of its marked key frame. The [saved results](../../golden/results/2026-12-19-detector.json) contain times and controlled observations. They exclude video, speech content and landmarks.

| Four-second windows | Sprint 8 matches | With detector | Extra questions, either method |
| --- | ---: | ---: | ---: |
| 15 earlier windows used during development | 4/6 | 6/6 | 0 |
| 12 additional windows labeled before testing | 0/4 | 0/4 | 0 |

The two additional observations were a withdrawal at 63.200 s and an approach at 383.500 s. Both carry an interrupted-tracking warning. The original possible handoff came from Sprint 8. This experiment does not establish better transfer detection. A second check of the later approach at two different offsets in a trimmed, scaled and re-encoded clip missed it both times. Changes in sample timing, crop and encoding were not isolated in that check.

The four new actions were two approaches and two withdrawals with a different red drink and two people in frame. The ten new negative windows cover handling a drink low in the shot, a hand by the head, handling similar bottles and five recorded speech controls. The speech detector protected 19.712 of 20 seconds in the speech controls, including safety padding. That duration does not measure word alignment. The positive examples all come from the same Intel recording. Labels need independent review. The sample is too small for a reliable false-positive rate.

Across 27 windows, median wall time was 8.08 seconds including 3.82 seconds in the additional detector stage. The longest full review took 24.50 seconds. The highest observed vision worker peak was 559 MiB. These measurements include concurrent builds and tests on a shared two-CPU environment. They do not predict production latency.

## What changes for reviewers

Use **Check scene and dialogue** and then **Interpret movement** on a saved line. Compare **Before**, **Key frame** and **After**. New observations ask about an object near a mouth. They cannot establish that anyone drank, identify the person or distinguish a meaningful action from a distraction.

The [optional pass](../../server/vision/vessel_review.py) checks a square region near the mouth for bottles, glasses, cups and possible phone conflicts. OpenCV runs the ONNX network on CPU. Two compatible detections must support either a continuously observed palm or an unbroken color marker. The palm rule can retain a question when the vessel tilts out of recognition. The marker rule can bridge uncertain intermediate facial landmarks. Both require visible endpoints and report incomplete evidence. Detected cuts, conflicting nearby detections, duplicate questions and overlaps with prior observations suppress candidates. Existing questions take precedence.

Only an explicit QC 2 request with the server setting enabled can invoke this extra stage in the editor. The worker checks the model size and SHA-256 before loading it. A missing or mismatched model, OpenCV error or exceeded stage budget preserves the original observations. The stage checks a ten-second budget between frames. The worker still has a separate 30-second process limit. A worker timeout can fail the entire movement check. The benchmark fails if the extra stage did not finish. The browser and Zol10 interfaces remain unchanged.

## Local setup

The current workspace already has the model. From the NarrateCue directory, with the [local Python environment](visual-review.md#local-setup) installed, run

```sh
npm run check:detector
npm run dev:detector
```

The second command enables `NARRATECUE_OBJECT_DETECTOR=yolox-tiny` for that development server. Stop it and use the regular `npm run dev` with the variable unset to return to the baseline. The preflight uses the default virtual environment. A custom interpreter selected with `NARRATECUE_VISION_PYTHON` needs the weights in its own Python prefix.

For a fresh Linux checkout, install the public [YOLOX-Tiny ONNX release](https://github.com/Megvii-BaseDetection/YOLOX/releases/tag/0.1.1rc0) separately. The [upstream project license](https://github.com/Megvii-BaseDetection/YOLOX/blob/0.1.1rc0/LICENSE) is Apache 2.0. Review trained-weight and dataset rights before redistribution. No weights are included in Git or Docker. Inference never downloads models.

```sh
set -e
candidate=$(mktemp .venv-vision/yolox.XXXXXX)
curl --fail --location --output "$candidate" https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_tiny.onnx
printf '%s  %s\n' 427cc366d34e27ff7a03e2899b5e3671425c262ea2291f88bb942bc1cc70b0f7 "$candidate" | sha256sum --check
mv "$candidate" .venv-vision/yolox_tiny.onnx
npm run check:detector
```

## Verification

The production build, test type check, 25 vision tests, all 83 application suites and local Zol10 and ZeroRun checks passed. Of the application tests, 674 passed and one optional dialogue-separation test was skipped because HTDemucs weights were absent. The production bundle still triggers a size warning. The 28 contract checks are included in the application tests.

The English and Spanish keyboard runs paired a driver clip with separate interview speech as an artificial timing test. Both displayed the speech warning, found no continuous pause, reached all three frames, retained the line timing and kept the panel within its container at 390 px. Neither run validates the semantic relationship between dialogue and action.

## Next decision

Keep NC19 open. First locate which step loses evidence in the multi-person clips. Count missing face, hand and vessel observations per stage without retaining identities or coordinates. Compare per-person regions with a single crop. Track whether a hand remains associated with the same person through occlusion. Test original and re-encoded copies at offset anchors. Measure costs separately on an idle machine.

Use a new rights-cleared set with different locations and actors, neutral props, genuine exchanges and naturally overlapping dialogue. Freeze labels before tuning. Report new errors, missed actions and time per window separately from regression scores. Require independent description review and blind and low-vision listener feedback before considering automatic writing.
