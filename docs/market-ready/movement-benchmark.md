# Sprint 4 · Movement benchmark

18 December 2026 · [Measured results](../../golden/results/2026-12-18-movement.md) · [Labels and replay](../../golden/vision/README.md) · [Movement review](visual-review.md) · [Backlog](backlog.json)

**Keep the existing editor setting and require review.** On 20 short excerpts from five [Intel sample videos](https://github.com/intel-iot-devkit/sample-videos), the default matched nine of 18 marked changes. Eight matches came from the corners of the mouth rising or falling. The other was a head turn. The detector missed the four marked brow lifts, one hand raise, the paired turn and three individual turns. This is a small development set dominated by posed movements. It cannot predict accuracy across film, education or broadcast work.

## What changed the decision

| Mode | Matches | Extra suggestions | Median time per 4 s check | Peak Python worker |
|---|---:|---:|---:|---:|
| 4 fps target | 8/18 | 2 | 1.80 s | 315 MiB |
| Editor default | 9/18 | 2 | 1.98 s | 318 MiB |
| Denser burst | 11/18 | 4 | 2.90 s | 344 MiB |

The burst used 624 frames across the recorded windows compared with 412 for the default. Its median time increased by 47%. It recovered the paired action but also emitted both turns separately. The two other extra suggestions were correctly directed turns 583 ms before the marked results. A quarter-second labeling interval can change the score near the ±500 ms boundary. Keep the original score and review the underlying intervals. No extra suggestions appeared on the eight negative excerpts.

The first-frame-plus-cuts and 2 fps settings each matched zero. The detector requires four samples in at most 1.1 seconds and breaks a track after a gap above 360 ms. Neither sparse setting can meet that requirement on these continuous shots. This says little about slower sampling with other models.

**Timing control.** The generated pan was detected once at 1.875 s during synthesized speech. The first proposed start was 3.360 s, when detected speech protection ended. Repeated hard cuts generated no motion suggestion. These trials verify protection logic only. The recorded clips lack usable dialogue.

## Evidence limits

I marked the approximate visible results from sampled frames before running the detector. These are assistant annotations. They have no independent human sign-off. Labels use source milliseconds, screen-relative direction and one action per region per excerpt. The [scorer](../../server/test-support/vision-score.ts) awards a single match to the nearest compatible result within 500 ms. Extras include redundant and early suggestions. Treating all extras as invented motions would misstate the findings.

The [offline runner](../../scripts/benchmark-vision.mjs) uses the editor's sampler, worker and report validation. It never offers the experimental settings through the API. The [saved measurements](../../golden/results/2026-12-18-movement.json) contain timing, labels and resource usage. Local cache files hold the videos under their [CC BY 4.0 license](https://github.com/intel-iot-devkit/sample-videos/blob/master/LICENSE). No automatic writing, training, Zol10 job, threshold or approval behavior changed.

## Next work

1. **Prioritize turn continuity and paired actions.** In a separate development set, mark onset and completion, including staggered turns, one person turning alone, two people turning away and track loss. Test a short dense pass only when a turn is uncertain. When two well-supported turns form one interaction, suppress redundant wording. Preserve the original frame evidence and avoid claiming eye contact or intent.
2. **Test on new people and scenes.** Have independent reviewers label unseen, rights-cleared clips with real dialogue, narrative actions, brief eye movements, occlusion, moving cameras, text, handoffs and negative cases. Track disagreements and keep these clips out of tuning. Report per-action misses, verified false claims per minute, timing and cost on that set.
3. **Check benefit before automating.** Compare the accepted script and listening time with and without suggestions. Ask blind and low-vision listeners what changed in the scene. Keep the release and unattended delivery gates in place.
