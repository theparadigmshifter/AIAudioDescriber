# Sprint 2 · Check scene and dialogue

18 December 2026 · [Backlog](backlog.json) · [Advanced vision plan](vision-qc.md) · [AI Studio handoff](handoff.md)

In the script editor open the time range of a saved description line and choose **Check scene and dialogue**. In Spanish, choose **Revisar escena y diálogo**. A run checks just that line and the preceding four seconds. It works on locked lines too.

1. Choose a possible cut or picture change. The list marks changes during dialogue. **Jump to picture** pauses the player at the source moment. A change in brightness or motion is a reason to look. A reviewer still identifies what happened.
2. Review the possible windows. Choosing a picture rules out narration before it. Each window shows a duration, a character budget and whether the saved take would fit there. The current-start assessment is separate. The analyzer uses the locked take if present, otherwise the newest matching take. It never synthesizes a replacement.
3. Expand **Protected sounds and dialogue**. Jump to the script timing, detected speech or a rise in sound level and listen. Choosing a time only moves the player. Use the existing timing controls for an intentional edit. Recheck after edits.

## Synthetic replay

Run `npm run check:scene` with installed dependencies, FFmpeg with Flite and the bundled Silero model. The [replay](../../scripts/check-scene.mjs) creates a ten-second clip locally with a small rectangle, a cut, synthetic speech and a tone. No footage or transcript is sent to a provider. The second pass uses the original synthetic voice file as a separate dialogue stem. It does not test stem separation.

| Source evidence | Observed local result |
|---|---|
| Rectangle appears at 1.250 s. Full picture changes at 2.500 s. | Both signals located during speech. The report contains no inferred character action. |
| Supplied dialogue ends at 2.800 s. The saved description starts at 3.000 s. | The audio detector extends protection through 3.360 s including its margin. The 2.650 s take conflicts at its current start. |
| Tone from 4.100 to 4.700 s. Description slot ends at 9.000 s. | Both passes offer 3.360–3.900 s (8 characters) and 4.700–8.800 s (61 characters). Only the second window fits the take. |

## Integration

The [editor](../../client/src/components/scene-check.tsx) explicitly calls `POST /api/script/:fileId/segments/:segmentId/scene-check` with no media URL or timing payload. The existing project gate applies. The route reads the saved rows and uses the project's normal media retention and scan checks. Storage-backed deployments can retrieve working copies through their existing private storage path. Local tests used generated files. No new job type, database migration, automatic draft, approval or export permission was added.

The [1.1 evidence format](../../shared/cue-evidence.ts) uses integer milliseconds from the first frame. A reported event interval identifies a sample. It does not establish the duration of an action. Source timings stay independent of the displayed frame rate and project timecode. Use the verified project reference and revision when joining evidence. Reject a different line or cut. Existing 1.0 observations retain their schema. Consumers supporting only 1.0 should omit this inspection and continue their existing workflow. Never translate a 1.1 picture change into a confirmed observation.

The [server](../../server/services/scene-check.ts) checks the saved source identity, timing, dialogue intervals, take and line revision again before returning. Changed inputs return 409. The editor keeps results across screen rotation and invalidates its view when the script refreshes. Refresh the script after another editor makes changes. Responses use no-store. Only timing, source identifiers, signal types and measured duration are returned. No raw pixels, voice samples, dialogue, names or paths are included.

## Limits and next tests

- **NC17** — The shared checker accepts both schema generations. The editor requests 1.1. Verify source replacement and project timecode round trips across external readers before closing the contract work.
- **NC18** — The [speech detector](../../server/services/speech-onsets.ts) uses 32 ms windows. Protection adds 96 ms before speech and 128 ms after. The analyzer uses the existing 200 ms timing buffer once per window. Script dialogue remains protected even when the detector hears nothing. If unavailable, the editor labels the reduced check. Sound rises use 50 ms RMS measurements and an estimated decay. Speech can also register as a sound rise. Quiet sounds and lyrics need human review. Word-level alignment and automatic identification of meaningful sounds are open.
- **NC19** — FFmpeg evaluates cuts on a 96 × 54 grayscale image and samples additional frames about four times per second. Motion markers require a change of at least 24 gray levels in 2% of pixels. Repeated motion is grouped within 750 ms. Subtle reactions, brief gestures, changes of color and intent cannot be reliably inferred. Benchmark adaptive high-resolution sampling and human-labeled scenes before using these hints in drafting.
- **Runtime** — One active check per project and two per server process. Each run reads up to 60 seconds into the line. The remaining tail and any missing end of the soundtrack are excluded. A busy server offers manual retry. Review remains possible when media cannot be decoded.

## Verification

- Full local suite on an isolated PostgreSQL 16 database in UTC — 79 suites passed, 639 tests passed, one optional separation-model test skipped because the HTDemucs weights were absent.
- `npm run check:tests`, `npm run build`, `npm run check:scene` and `npm run check:zol10` passed. The client bundle still has the existing size warning. The Zol10 replay covers local contracts, not remote service availability.
- `npm run check:keyboard` passed in English and Spanish with Chromium. Both runs recovered from a simulated busy response, jumped to a picture at 7 seconds, retained the cue times and preserved selection across a desktop-to-phone layout change. The test found a 3.800-second window with a 57-character budget. These browser runs used synthetic video, imported captions and stand-in narration. Listener validation is still open.
