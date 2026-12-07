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

## OpenAI agent (research, drafts)
- Setup and API calls: `docs/marketing/openai-agent-setup.md` (start a session, poll status, read `/items`).
- Give it blanks such as `[FIRST NAME]`, `[TRUE FACT 1]` instead of any real person's details; never testers' data, client media, keys or emails (CLAUDE.md).

## Owner's Google Drive folders
- "Claude Chat docs" (`1G_IyYjmH_kerNrWEtviIyK6dQ8Q-U5wY`): the localization reference docs (client details inside stay out of the repo, app and agent).
- "Sales" (`1_4e0ydVZ17H7iUNMGj37bSovX-x5-wxb`): sales assets on PC and Mac, private plans (funding plan, teaser decks, invitation pages).

## Known network blocks
- ChatGPT share links (`chatgpt.com`) can't be opened here: ask the owner to paste the text.
- ffmpeg can't resolve hosts through the proxy: download with curl first, then cut with ffmpeg. The archive.org download hosts already allowed are on the environment.

## Code gotchas (each cost a test round)
- TypeScript targets es5 for regexes: no `u` flag or `\p{L}`; use explicit ranges such as `À-ɏ`.
- `client/src/i18n/locales/es.json` is written with Python `json.dumps(d, ensure_ascii=False, indent=1) + "\n"`; call `tx()` inside functions, not at module level; Spanish UI verbs in the infinitive for actions ("Empezar…").
- `ScriptSegment` type comes from `@shared/schema`.
- Playwright e2e (`e2e/auto-flow.cjs`): wait for an element to go with `waitFor({ state: "detached" })`, not an immediate `count()` after a click; add a `feature(...)` close-up for every new visible feature.
- Google Drive upload of Markdown: 4-byte emoji (🔒) come out garbled in the converted Doc; ✅ ⏳ ⚠️ survive.
