# Bringing NarrateCue updates into Zol10

[Antigravity workbench handoff](antigravity.md) · [Local release and future Zol10 updates](zol10-release.md)

## Preview in Google AI Studio

Use the existing Zol10 umbrella project that contains the NarrateCue workbench. Preserve unsaved edits first. Generate one paste-ready file from the NarrateCue checkout. It contains the [movement example](../../contracts/narratecue/v1/ai-studio.json), a separate [Final review](../../contracts/narratecue/v1/final-example.json), the response schema and acceptance checks. Keep the generated copy outside the repository.

```sh
node scripts/ai-studio-handoff.mjs > ../NarrateCue-AI-Studio.txt
```

Paste the text into the workbench project when ready for a separate AI Studio preview. The first example shows a single suggestion, “Two people turn toward each other.” The Before and After controls point to 7.333 s and 8.000 s. Speech is protected through 10.000 s. The possible narration start is 10.000 s. These times belong to the example. A real project needs verified media and a matching current revision.

The optional movement QC example shows **2 of 3** for the paired turn. The earlier starting frame supports the action. The later ending frame does not. Test the plain movement report without a score as well. Keep the preview read-only at every score.

The QC 2 variant adds a possible handoff to the same synthetic scene. Use the object question and verify the three jumps at 7.167, 7.667 and 8.167 seconds. The tracking gap should be announced, with no score or narration start for the object. Check the original paired movement still has its own controls. See [object review](object-review.md) for limits.

Sprints 9 through 13 keep the same QC 2 interface. The [two-frame retry](temporal-review.md) and [hand and vessel checks](acquisition.md) run inside NarrateCue. A review may include both an approach and a withdrawal, or a possible handoff with a tracking gap. Render each returned question separately. Never infer a missing action or combine the evidence from two reviews. Use only the source timestamps returned by the existing review. A [local retry](adaptive-review.md) can add a separate withdrawal question after an approach. Keep the three jumps for each question, announce gaps and preserve script edits. Timing diagnostics stay on the producer. Tracking stays inside the worker. A gap flag can reflect a tilted or partially hidden prop. Do not assign the object to a named person. The optional detector runs only in NarrateCue. AI Studio needs no weights, configuration flag or new job type. Treat all object questions as unconfirmed and show the existing tracking warning when evidence is incomplete.

The second example shows a text pass, an audio block at 1.200 s and a project title warning. Confirm that changing the revision clears the result. Keep the two examples separate and disable the preview flag to roll back.

## What is connected now

The [local Final summary API](zol10-api.md) is disabled by default. Run `npm run check:bridge` to verify the reader and server without sibling repos. The existing umbrella does not yet consume this API.

The [job contract tests](../../server/__tests__/zol10-contract.test.ts) compare all nine existing job types, protected review paths and the example against producer schemas and timing. The [sibling replay](../../scripts/check-zol10.mjs) exercises local umbrella and ZeroRun code with synthetic inputs. It requires the sibling checkouts. Neither test establishes a live connection.

The umbrella currently probes `/api/tools/health` and plans jobs locally. That probe can accept HTML with HTTP 200. The standalone review endpoints use project-scoped sessions. Do not set a service URL and assume authentication, project mapping or a functioning worker. The default production [Dockerfile](../../Dockerfile) includes Node and FFmpeg, with no Python vision worker. A real rollout needs a tested worker on the target architecture or a separately isolated worker service, plus a resource budget. When movement is unavailable, keep scene timing usable.

## Automating the next update

1. **Publish the interface once.** Keep NarrateCue responsible for media, models, review evidence and delivery. A release should include the exact source commit, contract version, capability list, fixtures, checksums, migration notes and rollback version. Use distinct versions for the software release and the API contract. A fixture hash identifies that fixture only.
2. **Notify selected consumers.** After a reviewed release, a GitHub Actions workflow can use a narrowly scoped GitHub App installation token to send [repository_dispatch](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#repository_dispatch) to the private umbrella and relevant ZeroRun repos. Allowlist destinations and change types. Send just the release identifier and digest. Use a separate installation permission for each receiving workflow to read the release. Keep tokens out of client code.
3. **Propose, test and review.** The receiving workflow verifies the sender, source repo, release and digest. Fetch only a pinned, verified contract from the trusted repo. Validate data without executing downloaded scripts. Open one update PR per version, run consumer tests for missing capabilities, stale revisions, wrong projects, dry runs and approval locks, and require review. An incompatible major version should open a migration task. ZeroRun needs audio changes only when its own interfaces are affected.
4. **Connect the live service separately.** Add an authenticated server adapter that maps users, projects, files and segments and checks capability identity with a versioned JSON response. Require a matching revision on every use. Existing compatible clients can benefit from improved detection once the service is deployed. New UI controls still require a client change. Keep the previous version pinned for rollback and allow the preview to be disabled.
5. **Verify the actual workspace.** A GitHub update alone does not confirm that an open AI Studio project has that revision. Check the receiving project against the approved consumer commit and replay the synthetic example. If the project cannot pull the new commit, use a separate project or the supported import path after preserving local work.

## Publication boundary

Prefer a dedicated NarrateCue review branch and draft PR. The [build specification](../../buildspec.yml) describes deployment on pushes to main. Before merging, review the full diff including new files, set the release number to the actual PR number, check the [CI workflow](../../.github/workflows/ci.yml), and make a separate production decision about the optional worker. No cross-repo workflow, remote credentials or deployment is created by this guide.
