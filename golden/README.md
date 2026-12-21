# Golden set

Short clips with a trusted reference description. Every model or prompt
change is scored against them before it ships, so quality is measured,
not guessed.

The [movement benchmark](vision/README.md) separately measures local visual suggestions against timed actions. It has its own cache and replay commands.

## What's here

| Clip | Reference | Licence |
|---|---|---|
| Elephants Dream (2006, 11 min) | `elephants-dream/reference.ad.vtt` by Silvia Pfeiffer | Film CC BY 2.5, description CC BY 4.0 |

The Elephants Dream description is a careful amateur one (written from the
plot, with a few style slips and some lines longer than their time slot).
It is a good first yardstick, not the last word. **Professional scripts
from our own work are the real benchmark.**

Videos are not stored in the repository (too big). The scoring tool
downloads them to `golden/.cache/` and checks each file's fingerprint.

## Running it

```
npm run golden                      # dry run: what would be drafted, and estimated cost
npm run golden -- --yes             # draft with Haiku and Opus, and score
npm run golden -- --yes --limit 5   # just the first 5 description gaps (cheap trial)
npm run golden -- --yes --judge     # also have a third model rate closeness to the reference
npm run golden -- --models fast,best,gemini   # add Gemini watching the video (roadmap item 9)
```

`--models` takes `fast` (Haiku), `best` (Opus), `gemini` (whole film and
window), `gemini-whole`, `gemini-window` or `gemini-agentic`:

- **gemini-whole:** Gemini sees the whole film for every gap. Best sense of
  who is who; every gap pays for the whole film, so it uses low picture
  detail (Google's default). About $5.50 for Elephants Dream.
- **gemini-window:** only ±20 seconds around each gap (`AI_GEMINI_WINDOW_SECONDS`),
  in high detail. About $1.40.
- **gemini-agentic:** the whole film is available, but Gemini loads only the
  parts it decides it needs (Google says up to 88% fewer tokens on long
  videos). The dry run shows the whole-film price as an upper bound.
- `--gemini-resolution low|high` overrides the per-variant detail.

Gemini needs `GEMINI_API_KEY` and network access to
`generativelanguage.googleapis.com`. The model is `AI_GEMINI_MODEL`
(default `gemini-3.8-flash`, owner's choice; its introductory price ends Dec 31, 2026). Requests are sent with `store: false`, so
Google does not keep them; the uploaded clip is deleted at the end of the run.
Prices in `server/config/ai-models.ts` were checked on Google's page on
Dec 5, 2026.

Nothing is spent without `--yes`. Needs `ANTHROPIC_API_KEY` (in Claude Code
cloud sessions, name it `AIAD_ANTHROPIC_API_KEY`: the platform keeps
`ANTHROPIC_*` names for itself); the first run
also uses OpenAI (Whisper, a few cents) to transcribe the clip's dialogue,
and keeps the transcript in `golden/.cache/`.

Results are written to `golden/results/` as a readable report and a JSON
file.

## What is scored, per description gap

- **Fits:** within the character limit for the gap (15 characters per second, minus the buffer).
- **Style:** Netflix-rule errors and warnings from the same checks the editor uses.
- **Overlap:** how many of the reference's key words the draft also uses (free, rough).
- **Judge (optional):** a third Claude model rates each draft 1–5 for accuracy and
  usefulness next to the reference. Costs a little more.
- **Cost:** tokens and estimated dollars.

## Adding your own clip

1. Put the reference description in `golden/<clip-id>/reference.ad.srt` (SRT or WebVTT).
2. Add an entry to `manifest.json` with the video link (or a local path), its
   fingerprint, credits, cast, and any cues to skip (titles, credits).
3. Run `npm run golden` to check it is read correctly.
