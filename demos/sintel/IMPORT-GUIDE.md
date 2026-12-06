# Sintel: demo package

**Clip:** `sintel_demo-clip_5min.mp4`, film 01:00-06:00 (the blizzard, the
shaman's hut, the flashback with the baby dragon Scales, and Scales taken).
Only 19 lines of dialogue in 5 minutes, so most of the clip is room for
description. A good showcase for AI drafting.
**Status:** clear for public use, with the credit line. Exceptions are
marked below.

> "Sintel" (c) copyright Blender Foundation | durian.blender.org.
> Licensed under Creative Commons Attribution 3.0.

## Load the demo (about 2 minutes, no AI cost)

1. Sign in, open **Library**, choose **Upload**.
2. Pick `sintel_demo-clip_5min.mp4` as the video.
3. Add `subtitles/sintel_en.srt` as the script.
4. Upload. The project opens with 19 dialogue lines and long gaps.
5. Optional: in the Library, click **Script** on the project's card and pick
   `stress/06_speaker-names_en.srt`: the cast becomes Shaman and Sintel.
6. For the demo itself: **Draft all descriptions** drafts the gaps with AI
   (this one does cost a little; the daily limits in the app apply).

## Files

| File | What it is |
|---|---|
| `subtitles/sintel_en.srt` | English subtitles from the film's own subtitle track, cut to the clip |
| `subtitles/translations/*.srt` | ar, fr, he, ja, nl, ru, saved as UTF-8 (internal testing only: volunteer translations, no stated licence) |
| `screenplay/sintel_clip.fountain` / `.fdx` / `.pdf` | Our test screenplay, 9 scenes, 3 pages. Not the film's real script. |

## Stress tests: what each file checks, and what happened

Load each with the **Script** button on the demo project's card.

| File | Tests | Result (Dec 6, 2026) |
|---|---|---|
| `01_wrong-language-fr-for-english-audio.srt` | French subtitles on an English clip (internal only) | **Accepted silently**: 19 French lines become the "dialogue". Roadmap: warn when the script's language differs from the audio. |
| `02_not-utf8-as-published_ar.srt` | Arabic in the old Windows encoding, as Blender publishes it (internal only) | **Refused**: "That script is not UTF-8 text." Roadmap: convert automatically. |
| `03_not-utf8-as-published_he.srt` | Hebrew, same problem (internal only) | **Refused**, same message |
| `04_bom-and-crlf_en.srt` | Invisible byte-order mark + Windows line endings | Works: 19 lines |
| `05_film-timing-not-clip-timing_en.srt` | Times from the full film (+60 s) | Works: words matched, placed at 00:01:00:00 |
| `06_speaker-names_en.srt` | `NAME: line` labels | Works: 2 speakers |
| Translations | Right-to-left scripts, Cyrillic, Japanese | Work (16-20 lines each; translators split lines differently; Arabic's last line falls just past the clip and is set aside) |
| Screenplay `.fountain`, `.fdx`, `.pdf` | Screenplay instead of subtitles | **Refused** (screenplay import not built yet) |
| `sintel_stress_5.1-audio.mkv` (outside Git) | MKV container, 5.1 surround sound | **Refused**: "not a supported video (MP4, MOV, AVI)". Roadmap: accept MKV and fold 5.1 down to stereo. |
