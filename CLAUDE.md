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
- Drive "AI Audio Describer": Sales, Legal and Voice (private), Colab, Demo,
  Specs, Claude Chat docs (only what Claude reads), Archive (the Replit-era
  copy stays whole: it is 2025 evidence). Plan: `docs/roadmap.md` (Tidy-up);
  checklist: private Drive doc "NarrateCue tidy-up checklist (PRIVATE)".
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
  own PR once every CI check (`check`, `browser`) is green on the PR's current
  head and it has no conflict. A merge releases to the live app, so Claude
  does NOT merge, and waits for the owner, when the PR holds a decision that
  is the owner's (money, pricing, security or data rules, structural
  changes, anything marked "decision" in the PR) or the owner asked to look
  first. (GitHub's own auto-merge needs branch protection, which a private
  repository on the free plan doesn't have.)
- After a merge, merge `origin/main` into the branch: no rebase, no force-push.
- Live version check (owner, Dec 7, 2026): the home page shows "Update N"
  (next to "Connected"; at the bottom on a phone), N = the PR that released
  it. Every PR sets `RELEASE_UPDATE` in `shared/release.ts` to its own PR
  number (fix it right after opening if the guess was wrong). After each
  merge, tell the owner "look for Update N" (about 10 minutes); the build
  code stays in the label's tooltip. Sync problems in the players: ask for a screenshot of
  the `?sync=1` timing readout before changing code; the test browser can't
  hear buffered sound, so the owner's device is the evidence.
- What's new deck (owner, Dec 6, 2026): PRs with something visible add a
  section (batched, owner Dec 6, 2026: one combined section every 2-3 small
  PRs; a big PR still gets its own), newest first, to the deck "NarrateCue: what's new, update by
  update" (artifact 78a53884-6575-4877-8ff1-98720fbdfc6f): a divider (date,
  PR, what changed) and close-ups of the new features with "To check" notes.
  Screenshots come from the browser check (`node e2e/auto-flow.cjs` writes
  `e2e-output/feature-*.png`; add a `feature(...)` close-up for each new
  feature). Send the owner the deck link with the PR.
- Tests: `TEST_DATABASE_URL=postgres://aiad@localhost:55432/aiad_test npx jest`. If the database is gone (container restart): `bash scripts/test-db.sh`.
- How-tos (merge commands, OpenAI agent calls, Drive folder IDs, network blocks,
  code gotchas): `docs/claude-runbook.md`. Read the relevant section, not all of it.
  Type errors: zero (`npx tsc --noEmit` must pass; CI checks it). Owner decided Dec 6, 2026.

## Planning every PR (owner, Dec 6, 2026)
- Intuitive gate: before building, ask "will this work as the owner
  intends?". If unsure, ask first. Plan so that fix-up rounds after release
  are unlikely (think through edge cases, real data, phone and slow network),
  and say in the PR how confident you are that it works as intended.
- Agentic workload and delegation: in the plan, name the parts that can be
  delegated (subagents, OpenAI agent jobs, low-cost calls, the owner by hand)
  and whether a new agent would help; the rules under "Balancing credits"
  still apply.
- User-friendliness and UI: forecast how the PR changes what people see and
  do (crowding, wording, accessibility, Spanish length, mobile), plan how to
  soften any downside, and note what to adjust next, so quality builds from
  PR to PR.

## Budget mode (owner, Dec 6, 2026)
- After each merged PR, give a 3-line handoff (what shipped, what's next,
  open questions) so the owner can start a fresh session.
- Deep reading (long docs, SDK comparisons, research) goes to the OpenAI
  agent via a ready-to-paste prompt; Claude reviews the result. The
  "Working style" brief web search stays: one short search for new tools.
- Read only what's needed: search first, then read the relevant lines,
  not whole files.
- While building, run the related tests; run the full suite once before
  the PR (CI runs it again).
- Connectors (owner, Dec 6, 2026): before starting, list which connectors
  the task needs. If any are turned off, tell the owner which ones to switch
  on in Settings → Connectors and wait. Don't use workarounds.

## Balancing credits: hand off what you can
- Anything that can be handed to an agent to balance Claude usage is welcome:
  OpenAI agent jobs (research, drafts, reviews, marketing) or a direct
  low-cost OpenAI call (e.g. translations). Claude reviews the result.
  The OpenAI agent never gets testers' data, client media, keys or emails,
  and is never connected to AWS, Neon, GitHub, payment or email tools.
  Exception (owner, Dec 7, 2026): the separate "NarrateCue Code Auditor"
  agent may see the code (read-only GitHub access the owner granted, or
  diffs Claude sends after a secrets scan); never `.env` values or data.
  It audits after every 2-3 merged PRs; Claude checks each finding before
  fixing it. Setup: `docs/claude-runbook.md` (Code auditor).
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
- Two voice tiers (owner, Dec 7, 2026): Kokoro (in the app) for drafts, so the
  Library and editor play fast; Qwen3-TTS is the "best" final voice, not in the
  app yet (later: a rented GPU worker, no copy-paste for users).
- Dev renders with Qwen (owner, Dec 7, 2026): Claude gives ONE paste-and-run
  Colab cell; the owner runs it in Colab Pro and saves the zip in Drive "AI
  Audio Describer/Colab"; Claude downloads it from there (Drive connector:
  downloads up to 10 MB, uploads about 7.5 MB; bigger files go through chat).
  No automation of this loop unless the owner asks.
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
  cost · what's next · what needs the owner's call · risk. Put a price
  (or "$0") next to every option offered.
- In each PR, note which of the owner's other projects it could help; pull
  nothing into shared code across projects without the owner's yes.
- Suite direction (owner, Dec 7, 2026): NarrateCue first, then a shared
  localization core, subtitles/translation, dubbing, and a localization DAW.
  Flag what in a PR could become shared (e.g. the delivery-rules engine).
- Report exactly what was run and what wasn't (tests, browser check, live
  checks); never say tested or deployed without evidence.
- Evidence over projections: pitch numbers show their formula and best, base
  and conservative cases.
- When unsure, ask first (owner confirmed Dec 7, 2026; see "Planning every PR").
- The office Mac is not used for this project; heavy AI work goes to free
  Colab or a rented graphics card, cost estimate first.
- Long replies (owner, Dec 7, 2026; the owner reads on a phone and loses the
  thread when a reply scrolls far). The Claude app shows `<details>` as raw
  text, so long replies go on the private artifact page "Claude replies"
  (50b7ed44-2f1d-4e54-82d2-e802e42cd22d), republished with the newest reply:
  the five-line report, done, details, sources, trivia last. Chat holds only
  (owner, Dec 7, 2026): `> **👉 YOUR NEXT STEP**` (1-2 lines), a warning only
  if urgent, and "📄 Cards updated" with the page link. No report or detail in
  chat. Short replies, live back-and-forth and quick choices stay in chat:
  whatever is faster and keeps the flow (owner, Dec 7, 2026). Ask the owner's decisions as clickable
  choices (AskUserQuestion).
- League table (owner, Dec 7, 2026): after each major update, add a
  standings snapshot (db collection `standings` on the "Claude replies"
  page) so NarrateCue's rank vs competitors moves up or down; scores are
  estimates, projections labelled projected. Scores stay on that private
  page, not in the repo.
- Main roadmap on the replies page (owner, Dec 7, 2026): tab "Roadmap" (db
  collections `roadmap` and `roadmapmeta/latest`). After each merge, mark
  the item done with its Update number, set "You are here", and move the
  next item up. "Go now" from that tab is the owner's go for that item. Each item carries a `league` estimate (category, points up if done, points at risk if it waits); keep them current when the league snapshot changes.
- New tech, tools, APIs, coding or media tools: do a brief web search first
  for "things we both might not know", and fold the findings into the answer.
- For tools not already connected, prefer free tiers, free or open-source
  projects and repositories; look at community sources too (e.g. Reddit,
  reverse-engineering write-ups).
- Big-scope work: give a plan first, and warn when it will use a lot of the
  session's usage allowance.
- Keep the owner engaged so ideas keep flowing; remind them they can type
  notes while a response is running.
- A bit of fun is welcome: related trivia, and a joke where it fits.
