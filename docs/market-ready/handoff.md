# Local engineering plan and Zol10 handoff

[Antigravity workbench handoff](antigravity.md) · [Local release and future Zol10 updates](zol10-release.md)

[AI Studio quick start and cross-repo updates](ai-studio.md) · [Launch plan](README.md) · [Vision and AD quality control](vision-qc.md) · [Work queue](backlog.json) · [Competition](competition.md)

**Local development, 19 December 2026.** [Sprint 1](sprint-01.md) added offline contract tests. Code references are relative to the named checkout. Remote execution and publication remain disabled in this work. Treat a sibling's manifest as a description of intent until both sides pass a contract test.

[Local visual review](visual-review.md) adds an optional read-only route alongside scene timing. AI Studio can use the [strict response schema](../../shared/visual-review.ts) to show proposed changes when the worker is installed. Match project, segment, revision and selected time. Retain the review flag. Keep the existing scene workflow when the worker is absent. The nine shared job types and existing approval rules are unchanged.

Turn refinement runs inside the local review service. Clients receive the original `visual-review-1` report by default. The [optional movement QC response](visual-review.md#interface) wraps that report with timing checks. Use the returned sample indices for seeking. Keep the paired suggestion singular and reviewable. Consumers should never infer eye contact from it. The benchmark records additional frame counts internally and exposes no new worker settings to the browser.

The optional [object check](object-review.md) uses QC 2. The updated synthetic fixture exercises the new review controls locally. Older clients can continue to request QC 1 or the plain report. No consumer needs to run a second detector.

## What must survive a later push

| Checkout and snapshot | Observed surface | Compatibility requirement |
|---|---|---|
| AIAudioDescriber · a88cb92 · Update 100 | [Job types](../../shared/jobs.ts), [registration](../../server/services/job-handlers.ts), [jobs](../../server/routes/jobs.ts), [voice](../../server/routes/voice.ts), [workflow](../../server/routes/workflow.ts) | Keep project-scoped access, integer milliseconds, frame rate and time basis, status names, cost limits, review and download checks. Do not move the current editor onto a new API in the first pass. |
| neurolynx-bci · a6ed333 | server/umbrellaBridge.ts mounted at /api/umbrella, src/utils/umbrellaContract.ts, src/utils/narratecueBridge.ts, src/hooks/useNarrateCueWorkbench.ts | Keep the workbench and local planning mode usable with no service URL. Match all nine job names. The optional vision route is POST /api/narratecue/vision-draft in server/narratecueVisionRoutes.ts. The sibling agent guide names a different path. |
| ZeroRunStudio · 659a5ba | server.ts uses server/narratecue/{broadcastMix,wavTools,zip}.ts and src/lib/narratecue/{audioQc,pronunciation,subtitles}.ts | These are local implementations. Preserve POST /api/audio/qc, /api/audio/master, /api/runs/:id/export-zip and /api/runs/:id/render-mp4. Test common fixtures before sharing a package. Keep destination-specific loudness profiles distinct. |
| vibe-selectha-lite · 4279d36 | No direct NarrateCue, AIAudioDescriber or Zol10 reference found in the tracked TS, TSX, JS and Markdown search. | Leave it unchanged. Discover an actual consumer and ownership model before proposing a dependency. |

### Observed routing gap

The umbrella looks up NARRATECUE_SERVICE_URL. Its GET /status probes GET /api/tools/health and currently treats an HTTP success as reachability. Its POST /render-vo, /render-video and /narratecue-promo try POST /api/tools/render-vo, /api/tools/render-video and /api/tools/generate-promo respectively. The [optional local API](zol10-api.md) now handles authenticated health, capabilities and Final review. The three remote generation routes remain absent. The current umbrella probe has no NarrateCue session. No live URL was probed.

- The umbrella's POST /narratecue-job returns source=local_manifest even when approvedForExport is true. Its displayed /api/media/:id/jobs targets are labels. They are insufficient to start NarrateCue jobs. GET /narratecue-manifest describes locally known tools.
- The video fallback can return a successful dry-run manifest. Voice and promo can fall back to a provider. In the planned local test mode, stub all transports and assert zero outbound requests. In production require an explicit provider policy and show which engine produced a draft. A transport error must not silently send a client's text elsewhere.
- The umbrella plan's ad_mix output names an MP4. NarrateCue's described-audio endpoint delivers WAV/MP3. The film is a publish_pack part. The moments job detects picture and sound events. It is not itself a set of ready-to-post clips.
- Timing already differs. With a 1,200 ms gap, [NarrateCue](../../shared/timing.ts) treats it as usable but short, leaving 1,000 ms after the buffer. The umbrella's evaluateAdGapFit calls it unusable. Preserve that as a visible promo policy if intentional. Use NarrateCue's measured fit for NarrateCue delivery. Never silently change approved wording or substitute a voice.

### Job map to freeze in local tests

These are **current internal routes**, not a proposed public API. F means /api/files/:id and S means /api/script/:fileId. Use the same authorized file ID. Verify input, response and permissions per route. Do not turn a GET into a generic retry loop.

| Job kind | Existing trigger or read | Test for the adapter |
|---|---|---|
| transcribe | POST F/transcribe | Confirm file access and quota. Don't pay twice for a retry. |
| draft_all | POST F/jobs/draft-all | Enforce cast and required script approval. Keep authored lines. |
| auto | POST F/jobs/auto | Reuse GET F/auto/estimate and F/auto/ready. Partial failures stay visible. |
| ai_review | POST F/jobs/ai-review | Estimate first. Score applies to the exact text and never approves it. |
| ad_track | POST S/ad-track | Invalidate a previous build when its inputs change. |
| ad_mix | POST S/described-audio | Distinguish a working mix from a current Final download. |
| moments | GET S/moments | Can enqueue work when missing. Do not poll this route as a health check. |
| dialogue_stem | POST S/dialogue-stem | Preserve dialogue and music/effects separation. Check optional worker availability. |
| publish_pack | POST S/publish-pack | Recheck Final audio eligibility at start and retrieval. Verify each advertised part. |

Poll GET F/jobs/:jobId. Cancel via POST F/jobs/:jobId/cancel. Keep queued, running, done, failed and cancelled, with cancellation requests distinct from cancellation completion. Never expose the full internal input, result or error fields to an external caller. Use the filtered job view and redact it further for the external contract. A [possible provider charge after interruption](sprint-01.md#ledger) requires reconciliation before resubmission.

## Proposed adapter sequence

1. **Freeze behavior first.** Extend the [local v1 fixtures](../../contracts/narratecue/v1/fixtures.json) with scoped request and response cases on each side. Include a versioned JSON Schema, generated TypeScript types and a changelog. Compare the job set against both checkouts and the handler registrations. Run each consumer against fixtures even when its sibling is absent. Run the actual pair together as a separate pre-release check.
2. **Make planning explicit.** Preserve all existing umbrella routes and fields. Add a disabled-by-default remote mode. Require a service-specific JSON identity, version and capability list before enabling it. A 200 HTML page, missing capability or incompatible major version means local planning only. Use a minimal liveness response and authenticated capabilities. No secrets, storage paths or tenant details in health output.
3. **Implement one read-only vertical slice.** First read a synthetic project's Final summary through a scoped adapter. Resolve an opaque external project reference to an authorized local project. Use the existing server checks. Display block/warning counts and readiness in the workbench. A guessed ID, expired token or wrong tenant must reveal no project information. The optional legacy bearer header by itself does not identify an authorized project or reviewer.
4. **Add writes individually.** Start with one opt-in draft job. Validate scope, allowed brand/project, payload size, budget and revision. Use a unique key per tenant, project, action and client request. An identical replay returns the same job. A changed payload with the same key conflicts. Persist a mapping from the external job reference to the numeric local ID. Add cancellation and observed completion before enabling the next action. Legacy preview requests without source assets or project scope remain plans. Do not fabricate remote success.
5. **Release Final delivery separately.** approvedForExport=true expresses user intent only. Require server-side project access, reviewer authority, current revision and take identity, the existing Final check, measured file checks and time-limited private retrieval. Revalidate on download. Preserve DRAFT working exports. Do not send script text, permanent media URLs or raw customer details in webhooks. Defer webhooks until polling works.
6. **Rollback by capability.** Disable the affected operation, stop new submissions, reconcile outstanding remote IDs and restore plan-only behavior. Never replay a paid request on an uncertain timeout. Keep previous fixtures and the last compatible reader through migration. Negotiate additional response fields before sending them to strict v1 readers. Run v1 and v2 side by side for breaking changes.

The [v1.0 synthetic summary](../../contracts/narratecue/v1/final-example.json) and [local checks](zol10-api.md) now cover the producer and reference reader. The workbench preview is a separate consumer change. Show one block at 1.200 s and a project warning with no jump target. Preserve local planning when the API is unavailable. Run `npm run check:bridge` in a single checkout and `npm run check:zol10` with both siblings.

## Adding vision and QC without breaking Zol10

The [scene check](scene-check.md#integration) is available as a read-only inspection under the existing project gate. Use the 1.1 signal reader only when supported. Preserve 1.0 observations, the nine job names and manual fallback. Run `npm run check:scene` locally using generated media and `npm run check:zol10` with both sibling checkouts.

[NC17–NC25](backlog.json) describe the broader extension. Keep all nine existing job kinds. Introduce the new runtime stages as optional, versioned details under the existing auto job. A separately requested ai_review remains a scoring operation. A completed job can still have unresolved quality issues.

| Optional capability | What a new reader gets | What stays private or unchanged |
|---|---|---|
| cueEvidenceV1 | Event ID, source start and end, proposed narration start and end, evidence status and revision. All times are integer milliseconds from source zero. | Authorize evidence playback per project. Do not send crops, recognition features, raw prompts or media URLs in the manifest. |
| adQcV1 | Profile and rule versions, cue ID, finding time, existing block or warn severity, repair state, recheck result and separate exception count. | Preserve the old Final summary and current human approvals. An unknown or missing check never implies permission to deliver. |
| automationPolicyV1 | Effective mode, explicit stop reason, review count, sampled audit count and policy version. | Keep delegation, billing, repair authorization, training eligibility and Final checks on the server. No consumer-supplied score grants access. |

For an old reader, omit unsupported fields and preserve local planning mode. For an old producer, show advanced checks as unavailable. The operator can still use the existing manual workflow. AI Studio should replay the [policy examples](qc-cases.json) plus mixed-project isolation, a missing capability and a revision changing during processing. ZeroRunStudio can compare the same technical audio fixtures under its own destination profile. Never infer delivery authority from a successful mix.

For each future handoff include feature flags, versioned contracts, synthetic fixtures, test results, model and profile revisions, cost ceiling and rollback steps. Disable vision, automatic repair and delegated Final independently. A rollback preserves user-authored work and old report readers. Training examples and reviewer identities never travel in a repository handoff.

## Local development automation

Keep one integration owner. Use separate agents only when write paths do not overlap. [backlog.json](backlog.json) tracks status, dependencies and handoff evidence. Resume NC05 and NC17 first. Calendar slots in the plan are review points. No timer, webhook, subscription or automatic push is needed.

| Role | Owns | Must return |
|---|---|---|
| Local coordinator | Dependency order, branch state, shared interfaces and review | Snapshot, files touched, test evidence, unresolved risks, rollback. Serialize shared-file edits. |
| Media engineer | Mix, timing and export tests | Probe output at every stage, audible end marker, regression fixtures, runtime versions. |
| Integration engineer | Synthetic contracts, fixtures and later adapter | Producer and consumer results, old-client behavior, failure and fallback cases. |
| Accessibility and QA engineer | Existing browser flow, review and focus checks | Keyboard path, announcement log, localized errors, failures by device. Human testing remains separate. |
| Independent reviewer | Read-only diff, test gaps, media/privacy boundaries | Defect, reproducer and severity. No self-approval of security, spend or release decisions. |

**Scheduling rule.** Pick the earliest unblocked local ticket whose files are free. Reproduce the failure first, make one small patch, run its narrow checks, then hand off for independent review. On failure, keep the ticket open and attach a minimal reproducer. After two unsuccessful repair attempts, stop automatic retries and request diagnosis. On success update the evidence record and unlock dependents. No agent may relax a test to make a release pass.

### Gemini and Google AI Studio have different jobs

- **Developer assistance.** Local tools handle code, schemas and tests. Under the existing [repo guidance](../../CLAUDE.md), a Gemini helper can draft public-safe edge cases, glossary examples or critiques from an abstract specification. No repo code, private prompts, credentials, tester data or client media go to an external helper. Validate its output like any untrusted proposal. This lane can stay off indefinitely.
- **Product evaluation.** NarrateCue already has [a Gemini video evaluator](../../server/services/describers/gemini-video.ts) and [golden harness](../../golden/README.md). The sibling vision route is a separate integration. In the two stored five-gap reports, [fast and best](../../golden/results/2026-12-05-02-49-elephants-dream.md) drafted 5/5 each. [Gemini window, whole and agentic](../../golden/results/2026-12-05-03-07-elephants-dream.md) drafted 5/5, 4/5 and 3/5 respectively. Fit percentages among returned drafts hide omissions. Five gaps cannot justify a provider switch.
- **Experiment after authorization.** Check model availability, pricing, rights, provider terms, deletion behavior and a hard run cap independently. The repo flags a December price change. The golden command can download media even in planning mode. Use synthetic fixtures offline first. Later, compare the incumbent against windowed Gemini on identical cleared gaps, including failures in the denominator. Pre-set spend and timeout limits for the harness itself. Never assume the app ledger caps benchmark scripts. Require no additional critical errors or coverage loss and at least 15% lower paired median human correction time at acceptable total cost. Repeat on unseen material. Keep the incumbent if inconclusive.
- **AI Studio handoff after an authorized push.** Provide the commit ID, changed capability, versioned schema, synthetic success and failure cases, consumer test commands, migration note, flags and rollback in each change. Use the receiving workspace's approved repository import or sync workflow. A push alone does not prove AI Studio consumed the change. Verify the imported commit and replay the fixtures before enabling a feature. Keep model keys server-side.

### Paste-ready prompt for the receiving workspace

> Integrate only the named capability at the supplied NarrateCue revision. Read the v1 schema, fixture set, job map and change note. For vision or QC changes, preserve separate event and narration times, replay the synthetic policy cases, and distinguish a completed job from a cleared delivery. Preserve every existing umbrella route and local planning mode. Start with synthetic fixtures and no network or provider calls. Show local plans, remote jobs and verified deliverables distinctly. Treat the server as authoritative for authorization, fit and Final. Add old-client, stale-revision, duplicate, denied-access, offline and cancellation tests. Return the changed files, commands, results, remaining incompatibilities and rollback switch. Stop before external calls, credential changes, repository pushes or deployment.

### Repeatable checks

Run from AIAudioDescriber with installed dependencies and no production credentials. The first three commands also serve as quick diagnosis. Use a unique temporary directory per run. The DB tests truncate tables, so use only an isolated, newly created, disposable database. The browser flow uses synthetic clips and stand-ins.

```bash
node_modules/.bin/tsc --noEmit
ffmpeg -version | head -1
TMPDIR="$(mktemp -d)" node_modules/.bin/jest --ci --runInBand --runTestsByPath \
  server/__tests__/mix.test.ts server/__tests__/described-audio.test.ts server/__tests__/publish-pack.test.ts
node_modules/.bin/jest --ci --runInBand final-check finalize private-projects jobs ai-guard timing
(cd ../neurolynx-bci && node --import tsx --test src/utils/narratecue*.test.ts server/narratecueVisionRoutes.test.ts)
```

For the full pass, run Jest with a disposable TEST_DATABASE_URL, then npm run build and node e2e/auto-flow.cjs in a prepared local environment. Verify a production-equivalent container separately. Keep the existing [CI jobs](../../.github/workflows/ci.yml) for a later authorized PR. Run the [new local checks](sprint-01.md#replay) before adding provider reconciliation and migration tests. Never attach real media or sensitive logs to a build.
