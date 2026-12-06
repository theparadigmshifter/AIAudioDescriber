# Demo packages: three films for demos and ingest testing

Three 5-minute clips, each with subtitles, a screenplay and a set of
"stress" files that try to break the importer. Everything here was checked
for what we may and may not do with it (see **What we can use, and how**).

| Demo | Clip | Why this film |
|---|---|---|
| [Tears of Steel](tears-of-steel/IMPORT-GUIDE.md) (2012) | film 00:00-05:00 | Live action + VFX, eight speakers, modern look, 5 subtitle languages |
| [Sintel](sintel/IMPORT-GUIDE.md) (2010) | film 01:00-06:00 | Animation, long wordless stretches (lots of room for description), 5.1 sound, right-to-left languages |
| [Night of the Living Dead](night-of-the-living-dead/IMPORT-GUIDE.md) (1968) | film 02:15-07:15 | Black and white, old mono sound, a classic of accessible-media demos |

The video clips are **not in Git** (too big; Git is for text). See
**Getting the clips** below.

## What we can use, and how

| Item | Status | What that means |
|---|---|---|
| Tears of Steel film, clip, official English subtitles | **Clear for public use** | CC BY 3.0. Credit it (text below) wherever it is shown. |
| Sintel film, clip, English subtitles | **Clear for public use** | CC BY 3.0. Credit it (text below). |
| Night of the Living Dead film, clip | **US only** | Public domain in the United States (released in 1968 without a copyright notice). Other countries may differ: for demos to audiences outside the US, ask before using it. |
| Our NOTLD English subtitles | **US only** (the film's words) | Our own Whisper transcription, checked and corrected by us. |
| Our three screenplays (.fountain / .fdx / .pdf) | **Clear for public use** | Written by us from the films, for testing. They are **not** the films' real shooting scripts (those are not free to use). Each says so on its title page. |
| Stress files made from the subtitles above | Same as their source | We changed the format, not the words. |
| Subtitle translations (all `translations/` folders, the Spanish, Arabic and Hebrew stress files, Sintel stress 01) | **Internal testing only** | Volunteer translations published by the Blender Foundation with no stated licence. Fine for testing the app; do not show them in public demos or ship them to clients. To use them publicly, ask foundation@blender.org. |
| Tears of Steel music-and-effects stem (stress WAV) | **Internal testing only** | It contains the film's score; the score files are published separately under CC BY-ND (no changes allowed). Keep it to testing. |
| Sintel 5.1 stress MKV | **Clear for public use** | A cut of the CC BY film, untouched sound. |
| Internet Archive's automatic NOTLD captions | **Not used** | Broken timecodes and no clear rights. |
| Project Gutenberg item 23053 | **Not used** | It is a copy of the film, not a screenplay (an easy mistake: it is listed as a "screenplay"). |

### Credit lines (copy as is)

- **Tears of Steel:** "Tears of Steel" (c) copyright 2012 Blender Foundation | mango.blender.org. Licensed under Creative Commons Attribution 3.0.
- **Sintel:** "Sintel" (c) copyright Blender Foundation | durian.blender.org. Licensed under Creative Commons Attribution 3.0.
- **Night of the Living Dead:** "Night of the Living Dead" (1968), directed by George A. Romero. Public domain in the United States.

CC BY also means: don't suggest the Blender Foundation endorses us or our app.

## What's where

```
demos/
  README.md                      this page
  tools/build_demo_files.py      rebuilds every text file below from the sources
  <film>/
    IMPORT-GUIDE.md              how to load it in the app, and what each file should do
    subtitles/<film>_en.srt      the main English subtitles, timed to the 5-minute clip
    subtitles/translations/      other languages (internal testing only)
    screenplay/                  our test screenplay: .fountain (plain text), .fdx (Final Draft), .pdf
    stress/                      files that test the importer's edge cases
  night-of-the-living-dead/source/whisper-transcript.json   the raw Whisper output we corrected
```

All subtitle times are clip times (0:00 = the first frame of the 5-minute
clip), unless a stress file says otherwise.

## Getting the clips

The clips live outside Git. Files (made Dec 6, 2026):

| File | Size | Use |
|---|---|---|
| `tears-of-steel_demo-clip_5min.mp4` | 85 MB | demo |
| `sintel_demo-clip_5min.mp4` | 94 MB | demo |
| `night-of-the-living-dead_demo-clip_5min.mp4` | 44 MB | demo |
| `sintel_stress_5.1-audio.mkv` | 242 MB | stress: MKV with 5.1 sound |
| `tears-of-steel_stress_music-and-effects-only.wav` | 86 MB | stress: no dialogue (internal only) |

All three demo clips are H.264 MP4, 720p, AAC stereo 48 kHz, exactly 300.000 s,
with title and copyright written into the file.

To make them yourself (about 15 minutes, free): follow **Rebuilding** below,
then upload the five files to a Google Drive folder (for example "Demo clips").

## Rebuilding

Sources (all free downloads):

| Film | Video | Subtitles |
|---|---|---|
| Tears of Steel | https://download.blender.org/demo/movies/ToS/tears_of_steel_720p.mov | https://download.blender.org/demo/movies/ToS/subtitles/TOS-en.srt (and TOS-de, -es, -fr-orig, -it, -JP) |
| Tears of Steel M&E stem | https://download.blender.org/demo/movies/ToS/TOS_MUSIC%2BFX_NO_DIALOGUE.aif | |
| Sintel | https://download.blender.org/demo/movies/Sintel.2010.720p.mkv.zip | English: track 3 inside the MKV. Others: https://download.blender.org/durian/subs/sintel_XX.srt (ar, fr, he, jp, nl, ru) |
| Night of the Living Dead | https://archive.org/download/Night.Of.The.Living.Dead_1080p/NightOfTheLivingDead_720p.mp4 | our own (see the film's guide) |

Cut a clip (`start` in seconds: Tears of Steel 0, Sintel 60, NOTLD 135):

```bash
ffmpeg -ss START -i SOURCE -t 300 -map 0:v:0 -map 0:a:0 -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -c:a aac -b:a 192k -ar 48000 -ac 2 -movflags +faststart OUT.mp4
```

Stress media:

```bash
ffmpeg -ss 60 -i Sintel.2010.720p.mkv -t 300 -map 0:v:0 -map 0:a:0 -c copy sintel_stress_5.1-audio.mkv
```

```bash
ffmpeg -i TOS_MUSIC+FX_NO_DIALOGUE.aif -t 300 -c:a pcm_s24le tears-of-steel_stress_music-and-effects-only.wav
```

Text files (subtitles, stress files, .fdx, .pdf) from the downloaded sources:

```bash
python3 demos/tools/build_demo_files.py /path/to/sources
```

(needs Python 3 and `reportlab` for the PDFs).

## Test results (local app, Dec 6, 2026)

Run against a local copy of the app (no S3, in-memory database). Each film's
guide lists its own results; in short:

**Works:** all three clips upload; their subtitles import with no
transcription needed; speaker names in subtitles become the cast; WebVTT,
BOM + Windows line endings and messy formatting all import; subtitles timed
to the whole film (not the clip) are placed correctly by matching their
words (Sintel +60 s, NOTLD +135 s); a timecode starting at 01:00:00:00 is
handled; the AI spending ledger recorded the one Whisper call ($0.03).

**Found and fixed:** a whole film's subtitles on a short clip were refused
with a misleading message ("times start at 00:00:23, past the end of the
video"). It now says how many lines fit and that the rest run past the end.

**Found, for the roadmap** (see "Intelligent ingest" in docs/roadmap.md):

1. **Music-only audio gets fake dialogue.** Whisper turned the Tears of Steel
   music-and-effects track into 15 lines of "Watch your left." The app
   accepted them, and they would block the gaps where descriptions go.
2. **Non-UTF-8 subtitles are refused** (Latin-1 Spanish, Windows Arabic,
   Windows Hebrew). The message is clear, but the app could convert them itself.
3. **Wrong-language subtitles are accepted silently** (French subtitles on an
   English clip).
4. **Frame-rate drift is not noticed** (subtitles timed at 24 fps on a
   23.976 fps clip: 0.3 s late by the end of 5 minutes).
5. **Screenplays can't be imported yet** (.fountain, .fdx: "no timecodes";
   planned as screenplay ingest S1-S5). A PDF gets "not UTF-8 text", which
   is true but unhelpful.
6. **MKV is refused** ("not a supported video"); ffmpeg reads it fine.
7. **Whole-film subtitles on a short clip**: were refused when fewer than
   half their lines landed on the clip. Owner decided to keep the lines
   that fit when the words match; built Dec 6 (35 kept, 41 left out).
