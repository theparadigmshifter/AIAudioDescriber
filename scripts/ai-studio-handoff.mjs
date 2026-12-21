// Print only the synthetic review contract. No repo checkout, credentials or network required at the receiving end.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const raw = readFileSync(new URL("../contracts/narratecue/v1/ai-studio.json", import.meta.url), "utf8");
const summary = readFileSync(new URL("../contracts/narratecue/v1/final-example.json", import.meta.url), "utf8");
const schema = readFileSync(new URL("../contracts/narratecue/v1/final-summary.schema.json", import.meta.url), "utf8");
const spec = JSON.parse(raw);
const digest = data => createHash("sha256").update(data).digest("hex");
console.log(`Implement the following change in the existing Zol10 app in this AI Studio project.

${spec.task}

Start in the existing NarrateCue workbench. Look for NarrateCueWorkbench, NarrateCueCueRow, NarrateCueMediaStage, useNarrateCueWorkbench and umbrellaBridge. If this project lacks that workbench, stop and report the mismatch. Preserve unsaved edits. Do not recreate the standalone NarrateCue server.

First show the intended files and how to turn the preview off. Then implement it behind a default-off local development flag. When enabled, let the reviewer open a clearly labeled synthetic scene and inspect one paired movement. Test the optional QC 2 object question in the same scene with three separate keyboard jumps and a tracking warning. Sprints 9 through 13 use the same response. Frame, hand and vessel retries run only in NarrateCue. Display each returned question separately, including a possible handoff with a gap. Do not infer a missing action or merge evidence across reviews. Use the returned source times for each jump. Do not expose or request the internal frames. A local retry can add an away-from-mouth question. Show its three source-frame jumps and tracking warning independently of the approach. Keep both read-only and preserve any unsaved script. Treat a tracking gap as a reason for manual verification. Never name a person, identify a drink or assign ownership from the flag. Keep local detector configuration and model files entirely on the NarrateCue side. Never attach the synthetic example to an actual customer project. Do not ship a second vision engine or a new job type.

Use this synthetic contract as a test case. The paths identify the producer's protected endpoints for a later integration. Do not issue requests to them. Reject unknown report versions. The expected preview is UI output for the sample, not a general timing formula.

${raw.trim()}

In a separate synthetic example under the same flag, show the read-only Final summary below. These are separate projects. Do not join their IDs. Validate the strict v1.0 shape and match projectRef and revision against the selected example. Recompute readiness from blocks. Text passes if every block is audio-only. Audio passes only with zero blocks. If these checks fail, the capability is absent, the session is denied, or the revision changes, clear the preview and preserve local planning. Never enable delivery, approve a job or start a provider from a summary. Use existing localization and keyboard conventions.

${summary.trim()}

${schema.trim()}

Test that this second example shows one block and one warning. Text passes and audio needs a locked take. The block points to 1.200 s from the first frame. The title warning has no jump target. Test mismatched revisions, an unexpected deliveryAuthorized=true and turning the flag off.

Check that the review moves from 7.333 s to 8.000 s and proposes narration at 10.000 s. Report the tests actually run and anything untested. Keep the implementation local. Do not put this instruction text into the UI.

Report these SHA-256 fixture identifiers with the test results.
${spec.handoff} ${digest(raw)}
final-example.json ${digest(summary)}
final-summary.schema.json ${digest(schema)}`);
