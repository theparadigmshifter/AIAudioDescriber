# Antigravity handoff · NarrateCue into Zol10

## Task to give Antigravity

> Work locally in the Zol10 Creative Studio checkout (`neurolynx-bci`). Use the attached `narratecue-zol10.json` as synthetic test data. Verify its commit and SHA-256 against the owner’s release record before using it. Add a read-only NarrateCue review preview inside the existing workbench, disabled by default. Follow the mapping and acceptance tests below. Preserve edits, current jobs, approval rules, audio policy and planning fallback. Do not publish, connect real projects, start paid work, send media, change credentials or modify other repos. Report the files changed, accepted source revision, tests, remaining gaps and rollback steps.

## Start with a pinned example

The producer is `theparadigmshifter/AIAudioDescriber`. This handoff covers the local work through Sprint 13. The umbrella baseline was `a6ed333` and ZeroRunStudio was `659a5ba`. Check the receiving checkout for changes first. Preserve the user’s uncommitted work.

1. Compare the JSON **file** hash with the independently provided SHA-256. Use `sha256sum narratecue-zol10.json` or `shasum -a 256 narratecue-zol10.json`. Compare the full `commit`, `repository` and `format` with the release record. Expect `narratecue-zol10-1`. Reject a different source or an unknown version. An archive checksum is different from its JSON file checksum.
2. Keep the accepted data in a versioned test fixture. Record the commit, file checksum, `versions` and `surfaces` in the consumer’s review notes. Use the last accepted fixture for rollback. Do not execute code from an update.
3. Keep the preview isolated to a synthetic project. Suggest a development-only gate such as `import.meta.env.DEV && import.meta.env.VITE_NARRATECUE_PREVIEW === "1"`. Exclude the client demo. A disabled flag must leave the existing workbench unchanged.

## Map the receiving files

| Zol10 path | Implementation task |
| --- | --- |
| `src/components/NarrateCueWorkbench.tsx`, `NarrateCueEditorTab.tsx` | Mount a clearly labeled sample review panel. Keep sample state separate from the active project, saves, job ledger and exports. |
| `src/hooks/useNarrateCueWorkbench.ts` and `src/utils/narratecueBridge.ts` | Put validation and conversion into a small pure adapter. Match the project, revision and segment before combining evidence. Ignore late results for a previous selection. Preserve cue IDs, unsaved wording, locks and comments. |
| `src/components/NarrateCueCueRow.tsx` and `NarrateCueMediaStage.tsx` | Follow existing keyboard and seek conventions. Show read-only source times on a simulated playhead without media. Convert milliseconds to seconds once at the player boundary. Never move a real project’s playhead for a sample. |
| `src/components/NarrateCueExportsTab.tsx` | Show the separate sample Final summary. Existing export permissions and server checks still apply. |
| `server/umbrellaBridge.ts` and `src/utils/umbrellaContract.ts` | Preserve planning and the nine job kinds. Leave remote transport disabled. The current vision draft handler is in `server/narratecueVisionRoutes.ts`. It serves a different purpose from review. |

## Acceptance examples

Start with the package’s `examples` object. Each response stands alone. Use `scene` 1.1, `movement` visual-review-1, `qc1` visual-qc-1, `qc2` visual-qc-2, `final` 1.0 and a separate `timing` 1.0 example. Use integer source milliseconds and half-open intervals. Never join the three scenarios by their example IDs.

| Input | Expected behavior |
| --- | --- |
| `scene`, `movement`, `expectedPreview` | “Two people turn toward each other.” Jump from 7.333 to 8.000 seconds. Speech is protected through 10.000 seconds. Earliest possible start is 10.000 seconds, with a budget of 57 characters. Show no score on plain movement. |
| `qc1` and `qc2` | Frame support is 2 of 3. Always require review. Resolve indices against that report’s `samplesMs`. For the possible handoff offer Before, Key frame and After at 7.167, 7.667 and 8.167 seconds. Announce the tracking gap. Keep object questions separate from scored movement. |
| `timing` | The chime is protected after dialogue ends. Earliest take start is 843.000 seconds. Never overwrite an approved take to fit a shorter gap. |
| `final`, `finalSchema` | Text passes. Audio has one block for a missing lock at 1.200 seconds. The project title warning has no seek target. Reject `deliveryAuthorized: true`. Recompute readiness from findings and reject stale scope. |
| `planning` | Retain all nine jobs, approval checks and different gap rules. A 1,200 ms editor gap can be too short for promo. A local manifest or dry run never implies a completed remote job. Keep WAV/MP3 described audio distinct from a film publish pack. |

Reject unknown object kinds, unordered or out-of-range indices, mismatched scope and `reviewRequired: false`. Support up to four questions with strictly ordered before, focus and after indices. Require at least three index steps and at most 1,800 ms from before to after. A movement toward or away from the mouth cannot prove drinking. A possible handoff cannot prove ownership. Do not infer emotion, intent or identity, generate narration or train from these hints.

Test keyboard-only use, visible focus, status announcements, narrow screens and both supported languages where available. Preserve planning if the example is invalid. On stale revisions clear review and require a fresh selection. A missing worker leaves scene timing usable. Never substitute a paid provider.

## Test and return

Run the existing focused tests from the umbrella root and add the new adapter and UI tests to the receiving project’s test command. The default Vitest command alone misses these Node suites.

```sh
node --import tsx --test src/utils/narratecue*.test.ts src/utils/umbrellaContract.test.ts server/narratecueVisionRoutes.test.ts
npm test
npm run lint
npm run build
```

Exercise the flag both ways and assert zero external calls for the preview. Return the source pin, receiving commit or local diff, acceptance results, any skipped tests, and evidence that disabling the flag restores the previous behavior. Roll back by disabling the flag and restoring the previous fixture, adapter and pin together.

## Separate later integration

Keep service access out of this task. NarrateCue’s local Final API requires loopback and a signed-in session. The current umbrella health probe is unsigned and can accept HTML. A future server adapter needs authorized project, file, segment and revision mapping, identity and capability checks, and explicit spend policy. Never forward cookies or set a production URL to bypass these requirements. Generation routes advertised by the umbrella are not available through this preview.

ZeroRunStudio owns its mix, subtitles and audio QC. Only request a separate compatibility review when the audio interface changes. The other Zol10 apps have no implicit dependency. For producer details, consult `docs/market-ready/zol10-release.md`, `zol10-api.md`, `acquisition.md` and `contracts/narratecue/v1/` in NarrateCue.
