# Tears of Steel: demo package

**Clip:** `tears-of-steel_demo-clip_5min.mp4`, film 00:00-05:00 (opening
rocket, the bridge breakup, "40 years later", the ruined Amsterdam set-up).
**Status:** clear for public use, with the credit line. Exceptions are
marked below.

> "Tears of Steel" (c) copyright 2012 Blender Foundation | mango.blender.org.
> Licensed under Creative Commons Attribution 3.0.

## Load the demo (about 2 minutes, no AI cost)

1. Sign in, open **Library**, choose **Upload**.
2. Pick `tears-of-steel_demo-clip_5min.mp4` as the video.
3. Add `subtitles/tears-of-steel_en.srt` as the script.
4. Upload. The project opens with 35 dialogue lines, marked "from your
   imported script". No transcription runs, so it costs nothing.
5. Optional: back in the Library, click **Script** on the project's card and pick
   `stress/03_speaker-names_en.srt`. The cast fills with Celia, Young Thom
   and six more, ready for **Review cast**.

## Files

| File | What it is |
|---|---|
| `subtitles/tears-of-steel_en.srt` | Official English subtitles, cut to the clip |
| `subtitles/translations/*.srt` | de, es, fr, it, ja (internal testing only: volunteer translations, no stated licence) |
| `screenplay/tears-of-steel_clip.fountain` / `.fdx` / `.pdf` | Our test screenplay, 12 scenes, 4 pages. Not the film's real script; minor speakers have descriptive names (MAN IN RED SHIRT, SOLDIER). |

## Stress tests: what each file checks, and what happened

Load each with the **Script** button on the demo project's card in the Library (each one replaces the last).

| File | Tests | Result (Dec 6, 2026) |
|---|---|---|
| `01_whole-film-subtitles_en.srt` | All 76 lines of the 12-minute film on a 5-minute clip; Windows line endings | **Refused**: "Only 35 of the script's 76 lines fall inside this 300-second video..." The message was misleading before; fixed in this change. **Your decision:** should the app keep the 35 lines that fit when the words match the clip exactly? Today it keeps the fitting lines only when at least half of them fit. |
| `02_timecode-starts-at-01h_en.srt` | Broadcast-style times starting at 01:00:00:00 | Works: found by matching the words, 35 lines |
| `03_speaker-names_en.srt` | `NAME: line` speaker labels | Works: 8 speakers in the cast |
| `04_not-utf8-latin1_es.srt` | Spanish saved in an old Windows/Latin-1 encoding (internal only) | **Refused**: "That script is not UTF-8 text." Expected today; roadmap: convert it automatically |
| `05_webvtt_en.vtt` | WebVTT (web caption format) instead of SRT | Works: 35 lines |
| `06_messy-formatting_en.srt` | Short milliseconds (`,00`), dots instead of commas, `<i>` tags, overlapping cues, missing and wrong cue numbers, trailing spaces, extra blank lines | Works: 35 lines |
| Translations (de, es, fr, it, ja) | Accents, Japanese characters | Work: 35 lines each |
| Screenplay `.fountain`, `.fdx` | A screenplay instead of subtitles | **Refused**: "This file has no timecodes" (screenplay import not built yet) |
| Screenplay `.pdf` | A PDF | **Refused**: "not UTF-8 text" (true, but unhelpful: roadmap) |
| `tears-of-steel_stress_music-and-effects-only.wav` (internal only; outside Git) | The film's sound with no dialogue | Uploads fine. Transcribing it ($0.03) produced **15 invented lines of "Watch your left."** Whisper invents speech over music; the app should catch this (roadmap). |
