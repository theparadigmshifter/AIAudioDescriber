# AIAudioDescriber

AI audio description platform. See docs/migration-brief.md for full context.

## Non-negotiables
- ONE speaking-rate constant, in shared/constants.ts. Never hardcode a rate.
  (Owner approved Dec 5, 2026: translation, when built, adds ONE per-language
  rate table in the same file. Still never a rate anywhere else.)
- Times are stored in milliseconds, never whole seconds.
- Never silently rewrite model- or human-authored description text.
- Netflix AD Style Guide v2.5 (server/services/netflix-ad-standards.ts) is
  the reference for all description output.
- S3 objects are private. Presigned URLs only. Never public-read.

## Voice-overs
- Spoken scripts follow docs/marketing/vo-style.md (e.g. say-it spelling
  "Narrate Cue", acronyms as "A.D.A.").

## Owner
Not a coder. Explain in plain language, flag decisions that are mine,
and propose before making structural changes.

## Working style (from the owner)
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
