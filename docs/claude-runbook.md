# Claude runbook: how-tos learned in past sessions

Read the section you need; CLAUDE.md keeps only the rules. (Owner, Dec 7, 2026.)

## Test database (cloud container)
- `bash scripts/test-db.sh`: starts Postgres on port 55432 and recreates the `aiad` role and `aiad_test` database if a container restart lost them. Run it when jest fails with `Failed query: CREATE SCHEMA IF NOT EXISTS "drizzle"` or `pg_isready` says no response.

## Merge flow (owner's auto-merge rule in CLAUDE.md)
1. Open the PR: `gh api repos/theparadigmshifter/aiaudiodescriber/pulls -f title=… -f head=<session branch> -f base=main -F body=@<file>`. Body ends with the Claude Code footer and session link; no model names.
2. Subscribe to PR activity and set one safety-net reminder (send_later, ~50 min).
3. Merge when the checks `check`, `browser` and `image` are all success on the PR's **current head** and `mergeable_state` is `clean`:
   `gh api -X PUT repos/theparadigmshifter/aiaudiodescriber/pulls/<n>/merge -f merge_method=merge -f sha=<full 40-character head sha>` (a short sha is refused).
4. Then `git fetch origin main && git merge --no-edit origin/main && git push` (no rebase, no force-push). With uncommitted work: `git stash`, merge, push, `git stash pop`.
5. Unsubscribe from the PR, delete the safety-net reminder, give the 3-line handoff.
- A doc-only push to an open PR re-runs all of CI: batch doc edits with the feature commit, or hold them for the next PR.

## Live version check (owner, Dec 7, 2026)
- The home page shows "Update N" next to "Connected" (at the bottom on a phone); N = the PR that released it. Set `RELEASE_UPDATE` in `shared/release.ts` to the PR's own number (fix it right after opening if the guess was wrong). The build code stays in the label's tooltip.
- Sync problems in the players: ask for a screenshot of the `?sync=1` timing readout before changing code; the test browser can't hear buffered sound, so the owner's device is the evidence.

## What's new deck (owner, Dec 6, 2026)
- Deck "NarrateCue: what's new, update by update" (artifact 78a53884-6575-4877-8ff1-98720fbdfc6f), newest first. One combined section every 2-3 small PRs; a big PR gets its own.
- Each section: a divider (date, PR, what changed) and close-ups of the new features with "To check" notes. Screenshots: `node e2e/auto-flow.cjs` writes `e2e-output/feature-*.png` (add a `feature(...)` close-up per new feature). Send the owner the deck link with the PR.

## Qwen renders (owner, Dec 7, 2026)
- Claude gives ONE paste-and-run Colab cell; the owner runs it in Colab Pro and saves the zip in Drive "AI Audio Describer/Colab" (later: a rented GPU worker in the app, no copy-paste for users); Claude downloads it from there (Drive connector: downloads up to 10 MB, uploads about 7.5 MB; bigger files go through chat).

## OpenAI agent (research, drafts)
- Fallback when it fails (out of credits, an error, a job that stops without a result): Gemini free tier (`GEMINI_API_KEY`), then Claude.
- Setup and API calls: `docs/marketing/openai-agent-setup.md` (start a session, poll status, read `/items`).
- Give it blanks such as `[FIRST NAME]`, `[TRUE FACT 1]` instead of any real person's details; never testers' data, client media, keys or emails (CLAUDE.md).

## Files and Drive (owner, Dec 7, 2026)
- Internal files (Drive, Colab, renders, decks, videos): `nc_<area>_<topic>_<yyyy-mm-dd>[_v2][_PRIVATE].<ext>`, lowercase, hyphens. Areas: sales, legal, colab, voice, demo, specs, marketing, ops, archive.
- Drive layout: "Owner's Google Drive folders" below. An old AWS key CSV was once found in `attached_assets/` (Dec 7): never commit key files.
- Owner's sensitive plans (pitch, legal, funding): read the private Drive index first, not every doc in full.

## Owner's Google Drive folders
- Layout of "AI Audio Describer": Sales, Legal and Voice (private), Colab, Demo, Specs, Claude Chat docs (only what Claude reads), Archive (the Replit-era copy stays whole: it is 2025 evidence). Plan: `docs/roadmap.md` (Tidy-up); checklist: private Drive doc "NarrateCue tidy-up checklist (PRIVATE)".
- "Claude Chat docs" (`1G_IyYjmH_kerNrWEtviIyK6dQ8Q-U5wY`): the localization reference docs (client details inside stay out of the repo, app and agent).
- "Colab" (`11ayjIcLNSZuiAF8yEcG6lpBuY8wOLkIp`, under "AI Audio Describer"): where the owner saves every zip downloaded from Colab (Qwen voice renders, etc.). Look here when the owner says a render is up; download with the Drive connector. Voice files stay private (session scratch only, never the repo).
- "Sales" (`1_4e0ydVZ17H7iUNMGj37bSovX-x5-wxb`): sales assets on PC and Mac, private plans (funding plan, teaser decks, invitation pages).

## Owner's machines
- The office Mac is not used for this project (owner, Dec 7, 2026). The owner's PC has an AMD Radeon RX 580 (not supported by CUDA/ROCm voice tools) and a Ryzen 5 3600: heavy AI work goes to free Google Colab or a rented card, cost estimate first.

## Known network blocks
- ChatGPT share links (`chatgpt.com`) can't be opened here: ask the owner to paste the text.
- ffmpeg can't resolve hosts through the proxy: download with curl first, then cut with ffmpeg. The archive.org download hosts already allowed are on the environment; archive.org can redirect to other `dn*` hosts that answer 403.
- `download.blender.org` ignores byte ranges: a "sample" of a film downloads the whole file (Sintel 1080p is 1.18 GB). Delete it after cutting.
- `huggingface.co` is reachable (kokoro-js voices for demo renders).
- AWS MCP with the app user: ListObjectsV2 on the media bucket (us-east-2) works; ListBuckets, GetBucketLocation and presigned URLs are refused. Don't ask to widen the user.
- Drive connector: downloads at most 10 MB; uploads take a `sha256:<hash>:<path>` file reference (run `sha256sum` first, a wrong hash fails).

## Code gotchas (each cost a test round)
- TypeScript targets es5 for regexes: no `u` flag or `\p{L}`; use explicit ranges such as `\u00c0-\u024f`.
- `client/src/i18n/locales/es.json` is written with Python `json.dumps(d, ensure_ascii=False, indent=1) + "\n"`; call `tx()` inside functions, not at module level; Spanish UI verbs in the infinitive for actions ("Empezar…").
- `ScriptSegment` type comes from `@shared/schema`.
- Playwright e2e (`e2e/auto-flow.cjs`): wait for an element to go with `waitFor({ state: "detached" })`, not an immediate `count()` after a click; add a `feature(...)` close-up for every new visible feature.
- Decks (pptx skill): install `pptxgenjs` in a scratch folder and run with `NODE_PATH=$PWD/node_modules` so the skill's `apply_theme.js` finds it.
- Browser checks: start from `e2e/auto-flow.cjs` (`startApp`, sign-in steps); a home-made sign-in script stalled waiting for a password field (Dec 8).
- Upload text and i18n: `node scripts/i18n-extract.cjs --write` wraps new texts in `tx()`.
- Google Drive upload of Markdown: 4-byte emoji (🔒) come out garbled in the converted Doc; ✅ ⏳ ⚠️ survive.

## Code auditor (OpenAI agent, owner's request Dec 7, 2026)
- Agent `NarrateCue Code Auditor`, ID `agent_6b1617fc84708191ab52634fd0012a22` (not a secret), created through the API (`POST /v1/agents`, header `OpenAI-Beta: agents=v1`): model `gpt-6.2-sol`, reasoning medium, **no tools, no subagents** (one task at a time, lowest cost). Its instructions: correctness, security (ownership checks, secrets, private S3), the CLAUDE.md non-negotiables, performance, missing tests; at most 10 findings with file, scenario, smallest fix and confidence; "No findings" allowed.
- **When:** after every 2–3 merged PRs (same rhythm as the deck), one audit of the combined diff, plus on request. No separate schedule, so it costs nothing while no code changes.
- **How:** `git diff <last audited sha>..origin/main -- . ':!docs' ':!client/src/i18n' ':!e2e'`, grep it for secrets (keys, connection strings, emails) before sending, start a session with a short note of what changed and what it can't see, read `/items` when `idle`, then **Claude verifies each finding against the code** and fixes the real ones in the next PR. Log each audit in `docs/audits/` (date, sha range, findings, what was fixed or rejected and why).
- **GitHub access:** the owner granted OpenAI read access to the repo (Dec 7, 2026). Neither agent has a GitHub tool attached yet; until it is, Claude sends the diff (which also keeps the secrets check in Claude's hands).
- Last audited: `9fe7479` (after PR 70); audit A-001 covers PRs 71–73 (fixes merged in PR 73, main `ac8cb35`). Next audit: diff from `ac8cb35` after 2–3 more merged PRs.
