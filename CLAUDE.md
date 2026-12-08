# AIAudioDescriber

AI audio description platform (NarrateCue). Context: docs/migration-brief.md.
How-tos: `docs/claude-runbook.md` (read only the section you need).

## Non-negotiables
- ONE speaking-rate constant, in shared/constants.ts. Never hardcode a rate.
  (Owner, Dec 5, 2026: translation adds ONE per-language rate table in the same file.)
- Times are stored in milliseconds, never whole seconds.
- Never silently rewrite model- or human-authored description text.
- Netflix AD Style Guide v2.5 (server/services/netflix-ad-standards.ts) is the
  default; other spec profiles apply only when chosen for a project (docs/roadmap.md, Spec profiles).
- S3 objects are private. Presigned URLs only. Never public-read.

## Secrets, data and privacy
- Never print, paste or commit `.env` values. `.env`, `.env.*`, `.neon` stay git-ignored.
  Never commit key or credential files.
- Tests never touch the real S3 bucket; test users are named "studio-owner".
- The AWS user `aiaudiodescriber-app` is deliberately limited: don't widen it.
- Brand: CaptionLabs colours only; never the CaptionLabs name or logo in the app or decks.
- Client names, contacts, rates and people's names: private Drive docs only,
  never the repo, the app or an AI agent. Legal and contract matters stay off the PM page too.
- Owner's voice recordings and voice packs: private Drive and session scratch
  only, until the owner decides (`docs/voice/custom-voice-test.md`).
- Simulations: public-safe brief only; every simulated or projected number is
  labelled SIMULATED or projected, with its formula and best/base/conservative cases.
- Internal files: `nc_<area>_<topic>_<yyyy-mm-dd>[_v2][_PRIVATE].<ext>` (runbook "Files and Drive").
  Claude's work files stay in session scratch, never committed.

## App texts
- Every on-screen text goes through `tx("English text")` (`@/i18n`) with a Spanish
  entry in `client/src/i18n/locales/es.json` (`app-language.test.ts` checks).
  Latin American Spanish, "tú", glossary in docs/roadmap.md. Owner reviews via docs/i18n/es-review.html.

## Code workflow
- Session branch; PRs into `main`. Every PR sets `RELEASE_UPDATE` (shared/release.ts) to its PR number.
- Auto-merge (owner, Dec 6, 2026): Claude merges its own PR once `check`, `browser`
  and `image` are green on the current head with no conflict, EXCEPT when the PR holds
  an owner decision (money, pricing, security or data rules, structural changes,
  anything marked "decision") or the owner asked to look first. Runbook "Merge flow".
- After a merge: merge `origin/main` into the branch (no rebase, no force-push),
  tell the owner "look for Update N", give a 3-line handoff (shipped, next, open questions).
- What's new deck: a section per visible change, batched every 2-3 small PRs.
- Tests: `TEST_DATABASE_URL=postgres://aiad@localhost:55432/aiad_test npx jest`
  (database gone: `bash scripts/test-db.sh`). `npx tsc --noEmit` must pass.
- Planning each PR: ask "will this work as the owner intends?" (ask first if
  unsure); edge cases, real data, phone, slow network; say how confident you are;
  forecast what people see (crowding, wording, Spanish length, mobile); name what
  can be delegated ("Balancing credits"); flag what could become shared suite code;
  note which other owner projects it helps (nothing shared without the owner's yes).
- Report exactly what was run (tests, browser, live checks); never claim tested or deployed without evidence.

## Token budget
- This file loads every turn: rules here, how-tos in the runbook.
- grep first, then read line ranges; never re-read a file just edited.
- Trim output: `| tail` for jest and builds, `| head` for tsc and lists, `--jq` for gh.
  Related tests while building; full suite once before the PR.
- Screenshots for own checks: deviceScaleFactor 1, clipped, one image per check.
- Browser checks reuse `e2e/auto-flow.cjs` (`startApp`, its sign-in steps); no new harness.
- Uploads to Drive or artifacts: file references (`sha256:<hash>:<path>`), never inline base64.
  The Drive connector downloads at most 10 MB: fetch big media from S3 or an allowed host
  (check `get_environment` hosts before trying a new host).
- PM page: data changes with `db_write`; text with small `edit_version` edits
  from the scratch copy; republish only for a new layout; `get_artifact` before any `read_artifact`.
- Comment webhooks that name a thread already answered need no work; say so in one line.
- Waiting on CI: subscribe to the PR and end the turn; never poll.
- Batch independent tool calls. Subagents only when the owner asks; skills only when needed.
- Deep reading and research go to the OpenAI agent (ready-to-paste prompt); one short web search stays.
- Connectors and plugins: list the ones a task needs before starting; if one is off,
  tell the owner and wait (no workarounds). Suggest turning off unused ones (each adds its tool list).

## Balancing credits
- Hand off what you can: OpenAI agent jobs or low-cost OpenAI calls; Claude reviews.
  The OpenAI agent never gets testers' data, client media, keys or emails, and is never
  connected to AWS, Neon, GitHub, payment or email tools. Exception: the "NarrateCue
  Code Auditor" sees code only (never `.env` or data), audits every 2-3 merged PRs,
  Claude verifies each finding (runbook "Code auditor").
- Fallback: OpenAI fails → Gemini free tier (same limits, public-safe brief, never code)
  → Claude. Tell the owner who did the work and why.
- The owner by hand is welcome (post-production, uploads): step-by-step, paste-ready.
- ElevenLabs and OpenAI calls spend the owner's credits: none unnecessary.
  ElevenLabs is ON HOLD (owner, Dec 6, 2026): no calls or steps that send the owner there.
- Slack posts appear under the owner's name: start them with "🤖 Claude:".

## Voice-overs
- Kokoro (in the app) for drafts; Qwen3-TTS is the final voice (not in the app yet).
  Qwen dev renders: ONE paste-and-run Colab cell (runbook "Qwen renders"); no automation unless asked.
- Spoken scripts follow docs/marketing/vo-style.md.

## Owner
Not a coder: plain language, flag decisions that are the owner's, propose before
structural changes, ask first when unsure; big-scope work gets a plan and a usage warning.
Working-style notes: private Google Doc "NarrateCue: owner working style" (Drive "Claude Chat docs").
- Reports: five short lines (what changed · estimated cost · what's next · what
  needs the owner's call · risk). Prices in words ("free", "about $5"), never a bare "$0".
- Long replies go on the private PM page "NarrateCue PM" (50b7ed44-2f1d-4e54-82d2-e802e42cd22d;
  layout: docs/ops/replies-hub-blueprint.md). Chat holds `> **👉 YOUR NEXT STEP**`
  (1-2 lines), an urgent warning if any, and "📄 Cards updated" with the link.
  The Claude app shows `<details>` as raw text. Ask decisions as clickable choices.
- Roadmap (PM page, tab "Roadmap"): after each merge mark the item done with its
  Update number, set "You are here", move the next item up, keep `league` estimates current.
  "Go now" is the owner's go. League standings snapshot after each major update (PM page only).
- Suite direction (owner, Dec 7, 2026): NarrateCue first, then a shared localization
  core, subtitles/translation, dubbing, a localization DAW.
- Evidence over projections. Heavy AI work: free Colab or a rented GPU, cost first.
- New tools or APIs: a brief web search first; prefer free and open source.
- Keep the owner engaged: remind them they can type notes mid-response; trivia and a joke where it fits.
