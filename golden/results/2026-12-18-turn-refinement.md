# NarrateCue movement benchmark

Each row uses the same four-second windows. A match requires the same action and screen region within 500 ms of the marked result. Extra suggestions need review. Timing errors include matches only. Worker memory excludes Node and FFmpeg.

## Recorded movement

| Sampling | Matched | Missed | Extra | Extra/min | Median absolute error (ms) | Median time (ms) | Peak worker (MiB) | Frames |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| adaptive | 13/18 | 5 | 0 | 0.00 | 167 | 2363.5 | 320 | 532 |
| 4fps | 8/18 | 10 | 2 | 1.50 | 250 | 1803 | 315 | 316 |
| burst | 12/18 | 6 | 1 | 0.75 | 167 | 2872.5 | 346 | 624 |
| cuts | 0/18 | 18 | 0 | 0.00 | — | 1128 | 278 | 20 |
| 2fps | 0/18 | 18 | 0 | 0.00 | — | 1384 | 291 | 160 |

The adaptive pass requested a closer look in 6 of 20 excerpts. Frame totals include both passes.

Intel IoT DevKit [sample videos](https://github.com/intel-iot-devkit/sample-videos) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Labels were made from sampled frames by the assistant. No human consensus or listener study. The footage has no usable dialogue.

### Matches per action

| Action | adaptive | 4fps | burst | cuts | 2fps |
|---|---:|---:|---:|---:|---:|
| brows_up | 0/4 (+0) | 0/4 (+0) | 0/4 (+0) | 0/4 (+0) | 0/4 (+0) |
| face_each_other | 1/1 (+0) | 0/1 (+0) | 1/1 (+0) | 0/1 (+0) | 0/1 (+0) |
| hand_up | 0/1 (+0) | 0/1 (+0) | 0/1 (+0) | 0/1 (+0) | 0/1 (+0) |
| smile | 4/4 (+0) | 4/4 (+0) | 4/4 (+0) | 0/4 (+0) | 0/4 (+0) |
| smile_fades | 4/4 (+0) | 4/4 (+0) | 4/4 (+0) | 0/4 (+0) | 0/4 (+0) |
| turn_left | 2/2 (+0) | 0/2 (+1) | 2/2 (+0) | 0/2 (+0) | 0/2 (+0) |
| turn_right | 2/2 (+0) | 0/2 (+1) | 1/2 (+1) | 0/2 (+0) | 0/2 (+0) |

Numbers in parentheses count unmatched suggestions.

### Editor default by excerpt

| ID | Matched (signed error in ms) | Missed | Extra |
|---|---|---|---|
| a-still | — | — | — |
| a-tilt | — | — | — |
| a-lift | smile frame (-167) | brows_up frame | — |
| a-fade | smile_fades frame (167) | — | — |
| a-left | turn_left frame (-417) | — | — |
| a-right | turn_right frame (83) | — | — |
| b-still | — | — | — |
| b-tilt | — | — | — |
| b-lift | smile frame (0) | brows_up frame | — |
| b-fade | smile_fades frame (-83) | — | — |
| b-left | turn_left frame (-333) | — | — |
| b-right | turn_right frame (-417) | — | — |
| c-tilt | — | — | — |
| c-lift | smile left (-83), smile right (83) | brows_up left, brows_up right | — |
| c-fade | smile_fades left (167), smile_fades right (167) | — | — |
| c-pair | face_each_other pair (-333) | — | — |
| d-phone | — | hand_up frame | — |
| d-glare | — | — | — |
| e-stand | — | — | — |
| e-sit | — | — | — |

## Generated controls

| Sampling | Matched | Missed | Extra | Extra/min | Median absolute error (ms) | Median time (ms) | Peak worker (MiB) | Frames |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| adaptive | 1/1 | 0 | 0 | 0.00 | 125 | 1983 | 312 | 50 |
| 4fps | 1/1 | 0 | 0 | 0.00 | 0 | 2238 | 307 | 37 |
| burst | 1/1 | 0 | 0 | 0.00 | 83 | 3752 | 345 | 69 |
| cuts | 0/1 | 1 | 0 | 0.00 | — | 2096 | 290 | 12 |
| 2fps | 0/1 | 1 | 0 | 0.00 | — | 1982.5 | 288 | 19 |

The editor default detected a rightward pan at 1875 ms during synthesized speech. Speech protection ended at 3360 ms. The earliest suggested narration start was 3360 ms. Repeated cuts produced no suggestions.
