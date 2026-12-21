# Sprint 1 · Reliable audio and review

17 December 2026 · Working tree based on `a88cb92` · [Roadmap](README.md) · [Work queue](backlog.json)

**Local decision** — Continue supervised development. Keep the current human approval, lock and Final checks. All evidence below uses synthetic inputs, local test services or isolated databases. No billable model calls or sibling app changes.

## Mix

**NC01 and NC04 complete for the tested runtimes.** In the eight-second stereo case, the programme and narration entered the ducking stage with 384,000 samples each. The ducked programme was the first short file, with 352,256 samples in one trace. The loss carried through to the master. In ten isolated trials on FFmpeg 7.1.5 the original ducking filter produced ten short outputs.

The [mixer](../../server/services/mix.ts) now feeds both inputs in matching 1,024-sample blocks and preserves the partial last block. It resamples to 48 kHz before trimming by sample count. It verifies both the ducked programme and the mastered WAV before publishing the new mix. A mismatch stops generation.

| Local check | Outcome |
|---|---|
| Stereo mix and a 4.013-second test signal with sound at both ends | Both cases passed in ten fresh runs each on FFmpeg 5.1.9 and 7.1.5. The second case checks all four WAV lengths and measures signal at both ends of the programme and master. A deliberately wrong expected length fails. |
| Mix, described audio and publish pack suites | 21 tests passed, including the 40-second short. A retained test record had caused the missing-download case to report a stale file. Clear the worker's retained test store alongside working caches. |
| Test isolation | The demo project suite now writes and cleans up its own temporary uploads. Its previous cleanup removed a concurrent browser test's source during export. Run the heavy media and browser tests sequentially. |

The [regression tests](../../server/__tests__/mix.test.ts) cover specific signals. Test other FFmpeg builds and the production container separately. Audition a real last scene and re-import delivered files before making a client promise.

## Zol10

**NC02 complete locally.** The [v1 fixtures](../../contracts/narratecue/v1/fixtures.json) and [producer tests](../../server/__tests__/zol10-contract.test.ts) cover all nine job names and handlers, voice and gap differences, completion states and download routes. The [sibling replay](../../scripts/check-zol10.mjs) exercised both approval states for each job in the existing umbrella router, a dry video plan, and three matching audio checks in ZeroRunStudio. All external HTTP responses were simulated.

**Remaining risk.** The existing umbrella probe treated HTTP 200 with an HTML page as reachable. The proposed [reader](../../contracts/narratecue/v1/checks.ts) rejects HTML and requires versioned service identity and capability data. A local plan never represents remote completion. The reader is tested in isolation. The four missing service routes and the current sibling probe remain unchanged. [AI Studio handoff](handoff.md)

## Keyboard

**NC03 baseline complete.** In Chromium, English and Spanish both reached the Final checklist after sign-in, including file selection, cast approval, Auto, playback and approval. The browser supplied a synthetic file through the chooser. [Keyboard replay](../../e2e/keyboard-review.cjs)

- The first Play button took 30 Tab presses originally. The new Skip to review button takes three Tabs, Enter and two more Tabs.
- Approval moved focus to the next cue. After a simulated HTTP 503 the checklist offered a retry. The result appeared in a polite live region with focus still inside the dialog. Selecting a finding focused the flagged cue.
- **NC07 remains open.** The tested route from the next cue to Final still required 33 reverse Tabs. Opening Auto from the library required 20 Tabs. Confirm spoken order, error recovery and effort with screen reader users. Automated markup and focus checks cannot establish listening quality.

## Ledger

**NC05 in progress.** New usage rows now store UTC clock time explicitly in the existing timestamp column. A New York session had shifted recorded December times back five hours. The [database regression](../../server/__tests__/db-storage.test.ts) checks the stored instant and an exact UTC midnight boundary. All 53 focused database, throttling, spending, job, Auto and AI review tests passed with New York time. No schema migration or historical correction was made.

**Recovery after a crash.** In a simulated lost response, the first worker submitted one draft. A replacement worker submitted it again after the lease expired. The provider double counted two requests while the usage ledger recorded only one response. The [two-worker regression](../../server/__tests__/jobs.test.ts) failed with two calls before the fix and passed with one afterward.

The [runner](../../server/services/jobs.ts) stores a private marker in the existing job result before each potentially paid transcription, draft, Auto drafting or AI review step. A replacement worker that sees the marker fails the job and asks the operator to check provider usage. The public job view hides the marker. A successful save and progress update clear it when no earlier step failed. Two PostgreSQL tests check both outcomes. This conservative policy can also stop a job if a worker dies just before making the request.

**Before closing NC05**, test provider SDK retries and explicit user resubmission after an ambiguous outcome. Record a stable request identifier if a provider supports reconciliation. Check mixed-version worker behavior before any deployment. An older worker cannot interpret this marker. Drain existing jobs before changing worker versions. No cross-provider guarantee or automated billing correction is implied. Keep NC06 blocked pending this work.

## Timing

**NC17 in progress.** The [typed cue evidence](../../shared/cue-evidence.ts) separates the observed picture from the allowed narration time. The [key and chime](../../contracts/narratecue/v1/key-and-chime.json) action starts at 14:01.800 during dialogue. Protecting the chime and allowing one end margin leaves 14:03.000–14:05.900, or 2,900 ms and 43 characters. A 2,900 ms take fits exactly. A 2,901 ms take triggers review. Tests also cover overlapping protections, fragmented windows, uncertain evidence, missing takes, unexpected fields and stale revisions.

The inputs are supplied observations. The helper has no authority to approve, edit or deliver a line. Finish report compatibility, source references and time-base conversion before NC18 links actual dialogue and sound analysis. The current editor still uses its existing drafting path. [Advanced vision and QC](vision-qc.md)

## Verification

With PostgreSQL 16 on a disposable local socket and both session and process in UTC, **78 suites passed, 630 tests passed and one skipped**. The [real dialogue separation check](../../server/__tests__/dialogue-stem.test.ts) requires an optional ONNX file missing from this checkout. A media recovery test hit the default five-second timeout during an earlier concurrent render and passed in the sequential run with the same timeout.

The full Chromium workflow completed on the synthetic five-minute project, including desktop and phone layouts, review, correction, Final checks and downloads of the described film (6,130,504 bytes) and podcast (7,326,358 bytes). This run preceded the worker recovery change. After that change both keyboard flows, the Zol10 replay, the test type check and the production build passed again. Vite reported a large client bundle warning. Loopback model responses and a silent voice engine exercise the workflow. A human still needs to judge the narration and mix. For local media the duration probe now reads the working copy directly, avoiding an attempted cloud signature.

| Render from the browser test | Measured duration |
|---|---|
| Master WAV and film | 300.000 seconds in the 24-bit WAV, H.264 picture and AAC audio |
| Vertical shorts | 60.000, 32.500 and 60.000 seconds, matching each planned cut in both streams |
| Podcast | Decoded 48 kHz stereo PCM lasts 305.200 seconds, including a 5.200-second intro. The MP3 container reports 305.232 seconds with padding. |

## Replay

Use an isolated local checkout with dependencies, FFmpeg, ffprobe, Chromium and no production credentials. The full database tests truncate data. Provide only a freshly created disposable PostgreSQL database in `TEST_DATABASE_URL`. Run the complete browser flow before keyboard tests because it replaces `e2e-output`. Set `E2E_CHROMIUM_PATH` if using system Chromium.

```bash
npm run check:tests
npm run build
# Requires the local neurolynx-bci and ZeroRunStudio sibling checkouts
npm run check:zol10
# Repeat this pair of media tests for each installed FFmpeg runtime
for run in $(seq 1 10); do
  TMPDIR="$(mktemp -d)" node_modules/.bin/jest --ci --runInBand \
    --runTestsByPath server/__tests__/mix.test.ts -t 'stereo: programme|final sound survives' || break
done
# Full local run with the disposable database
TMPDIR="$(mktemp -d)" TZ=UTC node_modules/.bin/jest --ci --runInBand
TMPDIR="$(mktemp -d)" node e2e/auto-flow.cjs
TMPDIR="$(mktemp -d)" npm run check:keyboard
```
