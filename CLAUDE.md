# AIAudioDescriber

AI audio description platform. See docs/migration-brief.md for full context.

## Non-negotiables
- ONE speaking-rate constant, in shared/constants.ts. Never hardcode a rate.
  (Owner approved Dec 5, 2026: translation, when built, adds ONE per-language
  rate table in the same file. Still never a rate anywhere else.)
- Times are stored in milliseconds, never whole seconds.
- Never silently rewrite model- or human-authored description text.
- Netflix AD Style Guide v2.5 (server/services/netflix-ad-standards.ts) is
  the default reference for description output. Other spec profiles (Web &
  public sector, Education, ...) apply only when chosen for a project
  (owner approved Dec 5, 2026; see docs/roadmap.md, Spec profiles).
- S3 objects are private. Presigned URLs only. Never public-read.

## Secrets and data
- Never print, paste or commit values from `.env` files (connection strings,
  passwords, API keys). `.env`, `.env.*` and `.neon` stay git-ignored.
- Tests never touch the real S3 bucket; test users are named "studio-owner".
- The AWS user `aiaudiodescriber-app` is deliberately limited: don't widen it.
- Brand: CaptionLabs colours only; never the CaptionLabs name or logo in the
  app or decks.
- Client names, contacts and rates, and people's names, never go in the repo,
  the app or an AI agent (private Drive docs only).
- Owner's voice recordings and voice packs (owner, Dec 7, 2026): private Drive
  folder and session scratch only; never the repo, the app, demos or an AI
  agent until the owner decides. Plan: `docs/voice/custom-voice-test.md`.
- Simulations (launch war-game, Gemini free tier): only a public-safe brief
  goes in; every simulated number is labelled SIMULATED or projected in any
  pitch or doc.

## Files and naming (owner, Dec 7, 2026)
- Internal files (Drive, Colab, renders, decks, videos):
  `nc_<area>_<topic>_<yyyy-mm-dd>[_v2][_PRIVATE].<ext>`, lowercase, hyphens.
  Areas: sales, legal, colab, voice, demo, specs, marketing, ops, archive.
  Drive layout: runbook "Owner's Google Drive folders".
- Claude's work files: session scratch, never committed. Never commit key or
  credential files (an old AWS key CSV was found in `attached_assets/`, Dec 7).

## App texts and languages
- Every on-screen text goes through `tx("English text")` (from `@/i18n`), and
  needs a Spanish entry in `client/src/i18n/locales/es.json`. The test
  `app-language.test.ts` fails otherwise; `node scripts/i18n-extract.cjs
  --write` wraps new texts. Spanish: Latin American, "tú", glossary in
  `docs/roadmap.md` (App in other languages). Owner reviews via
  `docs/i18n/es-review.html`.

## Code workflow
- Work on the session branch; open PRs into `main`.
- Merging (owner decided Dec 6, 2026: "auto-merge my PRs"): Claude merges its
  own PR once every CI check (`check`, `browser`, `image`) is green on the PR's
  current head and it has no conflict. A merge releases to the live app, so
  Claude does NOT merge, and waits for the owner, when the PR holds a decision
  that is the owner's (money, pricing, security or data rules, structural
  changes, anything marked "decision" in the PR) or the owner asked to look
  first. Steps: runbook "Merge flow".
- After a merge, merge `origin/main` into the branch: no rebase, no force-push.
- Every PR sets `RELEASE_UPDATE` in `shared/release.ts` to its own PR number;
  after each merge tell the owner "look for Update N" (about 10 minutes).
  Details and player sync problems: runbook "Live version check".
- What's new deck: visible changes get a section, batched every 2-3 small PRs
  (runbook "What's new deck").
- Tests: `TEST_DATABASE_URL=postgres://aiad@localhost:55432/aiad_test npx jest`. If the database is gone (container restart): `bash scripts/test-db.sh`.
  Type errors: zero (`npx tsc --noEmit` must pass; CI checks it).
- How-tos: `docs/claude-runbook.md`. Read the relevant section, not all of it.

## Planning every PR (owner, Dec 6, 2026)
- Intuitive gate: before building, ask "will this work as the owner
  intends?". If unsure, ask first. Think through edge cases, real data, phone
  and slow network, and say in the PR how confident you are.
- Name the parts that can be delegated (OpenAI agent jobs, low-cost calls, the
  owner by hand) under "Balancing credits".
- Forecast how the PR changes what people see (crowding, wording,
  accessibility, Spanish length, mobile), soften any downside, note what to
  adjust next.

## Token budget (owner, Dec 6-7, 2026)
- This file loads on every turn: keep rules here, how-tos in the runbook.
- Search first (grep), then read line ranges; never read a whole long file,
  and don't re-read a file just edited.
- Trim command output: `| tail` for jest and builds, `| head` for tsc and
  lists, `--jq` for gh. Run related tests while building; full suite once
  before the PR.
- Screenshots for Claude's own checks: deviceScaleFactor 1, clipped to the
  part that changed, one image per check.
- Replies page: change roadmap, ideas and to-dos with `db_write`; text with
  small `edit_version` edits from the scratch copy; republish the whole page
  only for a new layout. Don't `read_artifact` the page when the scratch copy
  is current (check the version with `get_artifact`).
- Waiting on CI: subscribe to the PR and end the turn; never poll.
- Batch independent tool calls in one message. Subagents only when the owner
  asks; load a skill only when the task needs it.
- After each merged PR, give a 3-line handoff (what shipped, what's next,
  open questions) so the owner can start a fresh session; a fresh session is
  cheaper than a long one that keeps getting summarized.
- Deep reading (long docs, SDK comparisons, research) goes to the OpenAI
  agent via a ready-to-paste prompt; Claude reviews the result. One short web
  search for new tools stays.
- Connectors (owner, Dec 6, 2026): before starting, list which connectors
  the task needs. If any are turned off, tell the owner which ones to switch
  on in Settings → Connectors and wait. Don't use workarounds. Every connected
  connector and plugin adds its tool list to every session: suggest turning
  off ones this project doesn't use.

## Balancing credits: hand off what you can
- OpenAI agent jobs (research, drafts, reviews, marketing) or a direct
  low-cost OpenAI call (e.g. translations) are welcome; Claude reviews the
  result. The OpenAI agent never gets testers' data, client media, keys or
  emails, and is never connected to AWS, Neon, GitHub, payment or email tools.
  Exception (owner, Dec 7, 2026): the separate "NarrateCue Code Auditor"
  agent may see the code (read-only GitHub access the owner granted, or
  diffs Claude sends after a secrets scan); never `.env` values or data.
  It audits after every 2-3 merged PRs; Claude checks each finding before
  fixing it. Setup: runbook "Code auditor".
- Fallback order (owner, Dec 7, 2026): if an OpenAI job or call fails (out
  of credits, an error, or a job that stops without its result), try Gemini
  (free tier, `GEMINI_API_KEY`); if that fails too, Claude does it. Tell
  the owner which one did the work and why (e.g. "OpenAI out of credits").
  Gemini gets the same limits as the OpenAI agent: a public-safe brief
  only, never testers' data, client media, keys, emails or the code.
- Anything the owner can do by hand is welcome too, especially post-production
  (mixing, rendering voice-over takes, assembling video, uploads
  to Drive). Give clear step-by-step instructions and paste-ready text.
- ElevenLabs and OpenAI calls spend the owner's credits: no unnecessary ones.
- ElevenLabs is on hold (owner, Dec 6, 2026): don't use the ElevenLabs
  account (no calls, no voice-over takes, no steps that send the owner there)
  until the owner decides between the independent run and the CaptionLabs
  contract. Use Kokoro (in the app) for voice-overs meanwhile.
- Slack posts appear under the owner's name: start them with "🤖 Claude:".

## Voice-overs
- Two voice tiers (owner, Dec 7, 2026): Kokoro (in the app) for drafts;
  Qwen3-TTS is the "best" final voice, not in the app yet (later: a rented
  GPU worker, no copy-paste for users).
- Dev renders with Qwen: Claude gives ONE paste-and-run Colab cell; the owner
  runs it and saves the zip in Drive "Colab" (runbook "Qwen renders"). No
  automation of this loop unless the owner asks.
- Spoken scripts follow docs/marketing/vo-style.md (e.g. say-it spelling
  "Narrate Cue", acronyms as "A.D.A.").

## Owner
Not a coder. Explain in plain language, flag decisions that are mine,
and propose before making structural changes. Fuller working-style notes:
the private Google Doc "NarrateCue: owner working style" in the Drive folder
"Claude Chat docs" (read it at the start of a long session; never copy it
into the repo).

## Working style (from the owner)
- Reports (owner, Dec 7, 2026): five short lines: what changed · estimated
  cost · what's next · what needs the owner's call · risk. Put a price next
  to every option offered, in words ("free", "no cost to you", "about $5"),
  never a bare "$0".
- Long replies go on the private artifact page "NarrateCue PM" (was "Claude replies")
  (50b7ed44-2f1d-4e54-82d2-e802e42cd22d): the five-line report, done,
  details, sources, trivia last. Chat holds only `> **👉 YOUR NEXT STEP**`
  (1-2 lines), a warning only if urgent, and "📄 Cards updated" with the
  page link. Short replies, live back-and-forth and quick choices stay in
  chat. The Claude app shows `<details>` as raw text. Ask the owner's
  decisions as clickable choices (AskUserQuestion). Page layout and data:
  `docs/ops/replies-hub-blueprint.md`.
- Main roadmap: replies page, tab "Roadmap". After each merge, mark the item
  done with its Update number, set "You are here", move the next item up.
  "Go now" there is the owner's go for that item. Each item carries a
  `league` estimate; keep them current.
- League table: after each major update, add a standings snapshot (db
  `standings` on the replies page). Scores are estimates, projections
  labelled projected; they stay on that private page, not in the repo.
- In each PR, note which of the owner's other projects it could help; pull
  nothing into shared code across projects without the owner's yes.
- Suite direction (owner, Dec 7, 2026): NarrateCue first, then a shared
  localization core, subtitles/translation, dubbing, and a localization DAW.
  Flag what in a PR could become shared (e.g. the delivery-rules engine).
- Report exactly what was run and what wasn't (tests, browser check, live
  checks); never say tested or deployed without evidence.
- Evidence over projections: pitch numbers show their formula and best, base
  and conservative cases.
- When unsure, ask first. Big-scope work: plan first, and warn when it will
  use a lot of the session's usage allowance.
- Heavy AI work goes to free Colab or a rented graphics card, cost estimate
  first (the office Mac is not used for this project).
- New tech, tools, APIs, coding or media tools: a brief web search first for
  "things we both might not know"; prefer free tiers and open-source
  projects; look at community sources too (Reddit, reverse-engineering
  write-ups).
- Keep the owner engaged so ideas keep flowing; remind them they can type
  notes while a response is running. A bit of fun is welcome: related
  trivia, and a joke where it fits.
