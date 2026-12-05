# AIAudioDescriber

AI audio description platform. See docs/migration-brief.md for full context.

## Non-negotiables
- ONE speaking-rate constant, in shared/constants.ts. Never hardcode a rate.
- Times are stored in milliseconds, never whole seconds.
- Never silently rewrite model- or human-authored description text.
- Netflix AD Style Guide v2.5 (server/services/netflix-ad-standards.ts) is
  the reference for all description output.
- S3 objects are private. Presigned URLs only. Never public-read.

## Owner
Not a coder. Explain in plain language, flag decisions that are mine,
and propose before making structural changes.
