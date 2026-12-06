# Night of the Living Dead: demo package

**Clip:** `night-of-the-living-dead_demo-clip_5min.mp4`, film 02:15-07:15
(Barbra and Johnny drive to the cemetery, "They're coming to get you,
Barbra", the first attack).
**Status:** **US only.** The film is public domain in the United States
(released in 1968 without a copyright notice). For audiences outside the
US, check first.

> "Night of the Living Dead" (1968), directed by George A. Romero.
> Public domain in the United States.

## Load the demo (about 2 minutes, no AI cost)

1. Sign in, open **Library**, choose **Upload**.
2. Pick `night-of-the-living-dead_demo-clip_5min.mp4` as the video.
3. Add `stress/01_speaker-names_en.srt` as the script (best for demos: the
   cast is set up for you), or `subtitles/night-of-the-living-dead_en.srt`
   without names.
4. Upload. The project opens with 69 lines; with names, the cast is Barbra,
   Johnny and the Radio Announcer, ready for **Review cast**.

## Where the subtitles come from

There are no free official subtitles for this film. The ones on the
Internet Archive are automatic and broken, so we made our own:

1. Whisper (OpenAI) transcribed the clip's sound, with word timings.
   Raw output: `source/whisper-transcript.json`.
2. We checked it against the picture and fixed two mishearings: "time
   chain" became "time change", and "You'd gotten up earlier" became
   "You'd have gotten up earlier".
3. `tools/build_demo_files.py` joined broken lines, wrapped them at about
   42 characters, and made every cue last at least 0.8 s.

The screenplay (`screenplay/`, 4 scenes, 5 pages) is ours too. The film's
real shooting script is **not** public domain, and no free copy exists.
(Project Gutenberg lists a "screenplay" for this film, item 23053, but
it is the film itself.)

## Stress tests: what each file checks, and what happened

Load each with the **Script** button on the demo project's card.

| File | Tests | Result (Dec 6, 2026) |
|---|---|---|
| `01_speaker-names_en.srt` | `NAME: line` labels, 61 of 69 lines named | Works: 3 speakers |
| `02_machine-captions-no-punctuation_en.srt` | Lower case, no punctuation, like automatic captions | Works: 69 lines (the text stays as written: the app never rewrites it) |
| `03_drift-24-vs-23.976fps_en.srt` | Timed as if the film ran at 24 fps instead of 23.976: lines drift 0.3 s late by the end | **Accepted silently.** Roadmap: notice the drift by comparing with the audio, and offer to fix it. |
| `04_film-timing-not-clip-timing_en.srt` | Times from the full film (+135 s) | Works: words matched, placed at 00:02:14:18 (within a tenth of a second) |
| Screenplay `.fountain`, `.fdx`, `.pdf` | Screenplay instead of subtitles | **Refused** (screenplay import not built yet) |
