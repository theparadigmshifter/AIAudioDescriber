# NarrateCue release and Zol10 updates

[Antigravity instructions](antigravity.md) · [AI Studio preview](ai-studio.md) · [Interface map](handoff.md) · [Final API](zol10-api.md)

## Current decision

**Local release candidate only.** Base `a88cb925ce524fc5f651191381799cd69bd6e51a` is Update 100. The candidate covers local work through Sprint 13. The working checkout stays intact. No GitHub branch, pull request, deployment, automatic sync or consumer change is part of this preparation.

The candidate includes job recovery and spending safeguards, cue timing, audio and Final checks, optional local scene and object review, evaluation fixtures, and the Zol10 contract. Review the [current limitations](acquisition.md) before scheduling a release. Object hints still need human verification. The production container does not include the Python worker. Keep scene timing and the existing editor usable without it. The optional local Final API is disabled in production.

## Prepare a handoff from a reviewed commit

Run in the NarrateCue checkout with dependencies installed. The first group is suitable for a single checkout. Use a committed source revision containing this exporter. For the local candidate, use the named release ref instead of the current working branch.

```sh
npm run check:bridge
npm run check:adaptive
npm run check:handoff
pin=$(git rev-parse --verify 'release/narratecue-s13-local^{commit}')
out="../narratecue-zol10-$pin.json"
digest=$(node scripts/zol10-handoff.mjs export "$pin" "$out")
node scripts/zol10-handoff.mjs verify "$pin" "$out" "$digest"
printf '%s  %s\n' "$digest" "$out"
```

The exporter reads only the specified Git commit. It refuses an existing output file. To repeat verification, use the previous file and its independently recorded digest. `npm run handoff:zol10 -- export <full-commit> <new-file>` is the equivalent npm entry point. The verifier needs only Node and an already reviewed copy of the script. It checks origin metadata, versions, sample scope, mandatory review and the supplied digest. It cannot authenticate an untrusted sender or replace consumer validation.

Give Antigravity the [guide](antigravity.md), JSON, source commit and trusted file checksum. The package contains synthetic examples, a Final schema and source fingerprints. Customer data, private media, deployment settings, worker weights and app implementations stay out. The preview has no live permissions. For AI Studio, the existing `node scripts/ai-studio-handoff.mjs` still generates a separate paste-ready prompt from the checkout.

## Plan for main when separately authorized

1. **Reconcile the base.** Fetch `origin/main` only when ready to publish. Compare it with the candidate, review the entire diff, scan for secrets and generated assets and integrate newer changes on a review branch. Preserve the local snapshot. Never force-push a shared branch.
2. **Verify the candidate.** Run `npm ci`, `npm run check:tests`, the full Jest suite with an isolated test database, `npm run build`, the commands above and `npm run check:keyboard`. Use `npm run check:zol10` with adjacent trusted `neurolynx-bci` and `ZeroRunStudio` checkouts. Test the release image, migration needs, worker fallback, provider spend limits, approval gates and rollback. Do not point tests at production.
3. **Propose a reviewed release.** Open a PR to main, set `shared/release.ts` to the actual PR number and recheck its final commit. The candidate retains Update 100 until a PR exists. Verify the expected `check`, `browser`, `image` and `zol10` jobs. A workflow file change may require repository workflow-write access.
4. **Treat merging as production work.** [CodeBuild](../../buildspec.yml) documents rollout on a main push. Confirm the deployment decision and record the last healthy build and image first. GitHub’s post-push artifact job cannot delay the separate AWS trigger. After an authorized merge, verify the deployed version, authentication, existing editor, job state, Final locks and optional-feature fallback. Stop the rollout on failure and use the approved AWS rollback procedure. For code rollback use a reviewed revert.
5. **Pin the merged SHA.** Use the exact main commit and its JSON digest, even after a squash merge. A tested PR merge ref, a local candidate and the released commit can have different hashes. Keep the previous accepted pin until each consumer passes its own tests.

## What happens on future updates

The prepared [CI job](../../.github/workflows/ci.yml) runs after the app checks, browser tests and image build. It tests the exporter and verifies a package on PRs. Successful pushes to main additionally retain `narratecue-zol10-<SHA>` for 30 days. The CI summary records the full source SHA and the SHA-256 of the JSON inside the artifact. This is a local workflow change until published. For an expired artifact, regenerate from the exact trusted commit with the exporter from that revision.

Compare the new `surfaces` values with the last accepted package. The [exporter](../../scripts/zol10-handoff.mjs) lists the watched inputs. Review the release diff as well. A fingerprint is a change signal. It cannot prove compatibility or capture every runtime change.

| Changed area | Receiving action |
| --- | --- |
| `review` | Zol10 reviews the scene, sampling times, warnings, object controls and narration window. |
| `final` | Zol10 reviews the reader, scope, blocked audio and warnings. Preserve real export checks. |
| `planning` | Replay the nine jobs, plan-only results, gap policy, approval and recovery behavior. |
| `audio` | Review ZeroRunStudio audio QC, file types, mix profiles and the umbrella delivery UI. Never silently replace destination-specific loudness settings. |
| No watched change | Read the release notes for behavioral changes. A detector-only change may need new evaluation without a consumer patch. |
| Unknown format or version | Stop the import. Keep the last known good version until a migration is reviewed and tested. |

**Future automation option.** A consumer-owned scheduled job can use a read-only GitHub App installation on the producer to inspect successful main runs. Verify the trusted repository, workflow, branch, SHA and JSON hash. Treat artifacts as data. Compare the pin, skip duplicates, and propose one tested update PR per affected consumer. Use separate credentials scoped to that consumer for PR creation. Do not share write credentials across apps. Require review for schema changes, paid execution and release. No such job, token or cross-repo subscription is installed here.
