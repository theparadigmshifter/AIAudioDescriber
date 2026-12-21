# NarrateCue Final summary v1.0

Sprint 6 adds an optional local review API, a [TypeScript reader](../../contracts/narratecue/v1/final-summary.ts) and a [synthetic response](../../contracts/narratecue/v1/final-example.json). The preview answers two questions. Is the text ready for review as Final? Is the audio ready? It never starts work, approves an export or returns a download.

## Check compatibility locally

- `npm run check:bridge` runs both contract suites with synthetic projects and signed-in test sessions. The existing Jest CI command discovers them automatically. This works with only the NarrateCue checkout.
- `npm run check:zol10` also replays the local umbrella router and ZeroRun audio checks. It expects `../neurolynx-bci` and `../ZeroRunStudio` with dependencies installed. It intercepts service requests and uses generated audio. It checks all nine job names, the approval gates, preview and gap behavior, and three audio examples.
- [Generate the AI Studio handoff](ai-studio.md) to preview the results without service access.

The [JSON Schema](../../contracts/narratecue/v1/final-summary.schema.json) defines the wire format. The reader also checks the meaning of the findings, recomputes readiness and matches the project and revision. The tests compare the schema with the Zod definition, and the example with a real response after substituting the temporary reference. Change all three together. Version incompatible changes before enabling a new reader. The v1.0 reader rejects unexpected response fields.

### Local verification

The two focused suites passed all 28 cases. A separate run against the development server signed in with a temporary account, checked a synthetic in-memory project and matched the example through the reader. The sibling replay confirmed that an unsigned health request is denied and the existing job planner remains usable.

The full local run with a disposable PostgreSQL database passed 669 tests across 83 suites. One optional dialogue separation test was skipped because the model was absent. Test type checking and the production build passed. Vite still warns about bundles over 500 kB.

## Local use and rollback

The API is off by default. For a local development checkout with a test account and local storage, run `NARRATECUE_ZOL10_LOCAL=1 npm run dev`. This binds the app to 127.0.0.1. Sign in normally. Use a synthetic project. The switch leaves existing database and provider settings intact. The tests above require no service keys or manual sign-in.

Only a direct loopback connection with a local Host and the current NarrateCue session can read the preview. The server ignores the flag in production. Unset the flag and restart to remove the endpoints and invalidate all references. No migration is required.

| Request | Expected result |
|---|---|
| GET `/api/tools/health` | Signed-in service identity and schema version. A successful HTTP status alone is insufficient. |
| GET `/api/tools/v1/capabilities` | Check for service `narratecue`, compatible version and `final-summary`. |
| POST `/api/files/:fileId/zol10/v1/reference` | Use an accessible NarrateCue project. The empty request returns opaque `projectRef` and `revision` fields. |
| POST `/api/tools/v1/final-summary` | Send only those two fields as JSON in the same session. See the [example](../../contracts/narratecue/v1/final-example.json). |

The reference lasts ten minutes in the issuing process, with up to 512 active references. Each read checks the viewer and project again. The revision covers the source record, script rows, selected takes, stored QC and open comment counts. A changed revision returns 409. A missing, expired or inaccessible reference returns 404. Missing authentication returns 401. Invalid bodies return 400. At capacity the reference endpoint returns 429. Drop the old result on any failure. Let the reviewer reopen a changed project before requesting a fresh reference.

## Consumer behavior

Call `readFinalSummary(read, reference)` with an authorized transport that prepends `/api` to each path. Use GET without a body and POST with a JSON body. Return the HTTP status and parsed body. The reader supplies no transport or credentials. A missing capability, HTML, mismatched scope or failed request leaves the consumer in `plan-only` mode. No automatic retries or provider fallback occur.

For the example, show **1 block and 1 warning**. Text passes. The audio needs a locked take. Seek to 1.200 s from the first frame for the block. The project-level title warning has no seek target. Never treat a timestamp as a timecode offset. Keep these identifiers separate from the scene and movement examples.

The [route](../../server/routes/zol10.ts) evaluates existing lines using saved data. It never creates a script, reads take audio or saves new QC. If a selected take lacks current QC, the preview adds an audio block called `qc_pending`. Run the regular Final check inside NarrateCue to check that take. Stored audio findings are listen-back warnings. A positive result is a snapshot of saved records. It cannot certify media bytes or authorize delivery. The regular Final export checks still apply.

## Rollout boundary

The umbrella's current unsigned health probe receives 401. It keeps local planning. The reader is available here for adoption. No sibling UI, shared sign-in, repository trigger or service URL was installed. The next integration step is a fixture-only workbench preview with verified project and segment mapping before any real project is opened. Keep NC05 recovery and spending checks in place as prerequisites for any paid action. Follow the [release and rollback plan](ai-studio.md) for later cross-repo updates.
