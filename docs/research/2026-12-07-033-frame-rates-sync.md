# Task 033: frame rates, sample rates and sync (Dec 7, 2026)

Asked by the owner after the Library player's subtitles drifted from the narrator. Researched by Claude, because the OpenAI account was out of credits. Sources were seen on Dec 7, 2026. "Not found" means just that; nothing here was guessed.

## In plain words

- **Frame rate** is pictures per second. The common ones are 23.976 and 24 (film), 25 (Europe, PAL), and 29.97 or 30 (US TV). **Sample rate** is sound measurements per second: 48 kHz for video work, 44.1 kHz for music and podcasts.
- When two files of the same programme don't line up, there are three kinds of "off":
  1. **The same amount all the way (offset).** For example, one file has 10 s of black at the start, or the script's timecode starts at 01:00:00:00. One shift fixes it.
  2. **Further off over time (speed or drift).** One file was played at a different speed. The classic case is a 24 fps film shown at 25 fps in Europe ("PAL speed-up"): everything runs about 4% faster, and a 100-minute film lasts 96 minutes. Subtitles made for the other version end up seconds apart by the end. The ratios are always from a short list: 25/24 = 1.0417, 24/23.976 = 1.001, 25/23.976 = 1.0427, 30/29.97 = 1.001. Timings are fixed by multiplying them by the ratio.
  3. **Different cuts.** A scene was added or removed. Fixing this needs piecewise matching: each section gets its own shift.
- Our Sintel demo is **none of these**. Its picture and sound are both exactly 24 fps and 5:00 long, start at 0, and its subtitles match the official Blender ones. So the drift the owner saw comes from the player, not the files (see "Player speed" below).

## Conversion methods: what each does to timing

| Method | What it does | Effect on subtitle and description times |
|---|---|---|
| PAL speed-up or slow-down (24↔25) | Plays every frame faster or slower; the sound is sped up too, with pitch correction or without | Every time × 24/25 (or ÷). The length changes by about 4%. |
| 2:3 pulldown and inverse telecine (23.976↔29.97) | Repeats fields to fill 29.97; inverse removes them | The length stays the same, so times stay the same. Only the frame numbers in timecode change. |
| Frame blending or optical flow | Builds new in-between frames | The length stays the same, so times stay the same. |
| Drop-frame timecode (29.97 DF) | Skips frame *numbers*, not frames, so the clock matches real time | Times stay the same, but converting timecode to ms must use drop-frame maths (our timecode module already does). |
| Audio resampling (44.1↔48 kHz) | Recalculates the samples | Times stay the same when done properly. Done wrong (wrong rate in the header), it's a 0.1–9% speed error. |

**Best practice for description and subtitle timing:** keep times in **milliseconds of real time** (we already do). Convert between versions with **one offset plus one ratio**, never by frame count. Snap to frames only for display and export.

## Player speed and sync (why our narrator can drift)

- The web has **no built-in way to keep two media elements in step**. An older API tying their clocks together ("MediaController") was removed from Chrome and then from the HTML spec. Each element keeps its own clock, and network pauses, decoder hiccups and sample-rate differences can pull them apart (WebKit bug 301824).
- Changing `playbackRate` can cause a short glitch: about 90 ms in Safari (WebKit bug 163433). Firefox has a known delay in applying rate changes (Mozilla bug 1517199).
- **Common practice** (the open-source media-element-syncer library): keep the second element in step by **nudging its speed slightly** (for example ×1.02 for a moment) when the gap is small, and **jump only when the gap is large**.
- **Our player today** does it the other way round: it jumps (seeks) whenever the gap is over 0.15 s, and copies the speed. A jump on a streamed file has to fetch sound again, which takes time on a slow connection. So the narrator can fall behind again and again, which feels like drift that "gets worse".
- The timing readout (`?sync=1`, released in PR 78) will confirm this on the owner's device: a rising "Corrections" count means it's this.

## Matching two versions automatically

| Tool | How it matches | Licence | Can a paid product use it? |
|---|---|---|---|
| ffsubsync | Finds speech in the audio and lines the subtitles up to it; tries the common frame-rate ratios | MIT (per AlternativeTo; LICENSE file not checked) | Yes, likely. Confirm the LICENSE file first. |
| autosubsync | Same idea; only tries the ratios 24/23.976, 25/24, 25/23.976 and their reverses; gives a quality-of-fit score | Not checked | Check first |
| alass | Line-up by dynamic programming; handles different cuts | GPL-3.0 (per AUR and a mirror) | ⚠️ Only as a separate program, never built into our code. Ask the lawyer. |
| Chromaprint | Audio fingerprint: finds where two sound files match | LGPL 2.1 as a whole (GPL if built with FFTW3) | Yes, as a separate library or program; keep it unmodified |
| SubResync | Shift + ratio + piecewise + per-line | Not checked; its "only tool that does all four" is its own claim | Check first |

**Our own way, needing no new tools:** we already have ffmpeg and both files. We can compare the two sound tracks' loudness envelopes at the 5 known ratios and pick the best fit, giving a shift, a ratio and a confidence score. This is the same idea as autosubsync, at about 100 lines of code.

## Proposed "ingest engine" (3 stages, small first)

1. **Detect and warn (on upload and on script import).**
   - Read the frame rate, length, sample rate and timecode start of the video (ffprobe).
   - Compare the script's last line with the video's length. If the script runs past the end, or ends about 4% early, warn: *"This script seems to be timed for a different version of the video (about 4% faster: a 25 fps copy). Lines will drift further off as it plays."* (We already have a related check: "film timing, not clip timing".)
2. **Auto-fix with approval.**
   - Try shift × ratio from the known list, scored against the dialogue we transcribed.
   - If one wins clearly, offer it: *"Line up the script to this video? Shift −10.0 s, then stretch by 25/24. Fits 96% of lines."* with **Preview** / **Apply** / **Keep as is**.
   - Nothing changes without the person's yes (we never silently rewrite timing), and the change can be undone.
3. **Fail clearly, with export steps.**
   - If nothing fits, say so, and show 3 steps for the editing program they use. Each recipe: export the video and the subtitles **from the same sequence**, at the **sequence's own frame rate**, with **48 kHz** sound, and with the **timecode start** noted.
     - Premiere Pro: File → Export → Media, "Match Source"; captions exported from the same sequence as SRT.
     - DaVinci Resolve: Deliver page, "Use timeline frame rate"; subtitles exported from that timeline.
     - Avid Media Composer: export from the same sequence; note the sequence's start timecode.
     - Final Cut Pro: Share → Export File, with captions from the same project.
   - The exact menu names need checking on current versions before the app shows them.

## Takeaways
- Drift that grows over time means a speed mismatch between files, or the player falling behind. Our demo files are fine, so it's the player.
- Better player sync: small speed nudges instead of jumps. That's a small PR, once the readout confirms it.
- Matching versions automatically is a solved problem with a short list of ratios. We can build stage 1 (warn) cheaply, then stage 2 (fix with approval).

## Open questions for the owner
- Which editing programs do your clients use most? Their export recipes go first.
- Is a "Line up the script" button worth showing to every user, or only to studio accounts?

## Suggested next tasks
1. Read the owner's `?sync=1` screenshot; if corrections keep rising, switch the player to speed nudges (small PR, $0).
2. Stage 1 of the ingest engine: warnings on upload and import (small PR).
3. Ask the lawyer about GPL tools (alass), only if we want piecewise matching later.

## Sources (seen Dec 7, 2026)
- [ffsubsync](https://github.com/smacke/ffsubsync), [its docs on frame-rate ratios](https://ffsubsync.readthedocs.io/en/latest/_sources/advanced.rst.txt), [AlternativeTo listing (MIT)](https://alternativeto.net/software/ffsubsync/about/)
- [autosubsync](https://github.com/avinassh/autosubsync), [SubResync](https://pypi.org/project/subresync-app/), [sc0ty/subsync](https://subsync.readthedocs.io/en/latest/_sources/advanced.rst.txt)
- [alass](https://github.com/kaegi/alass), [AUR listing (GPL3)](https://aur.archlinux.org/packages/alass)
- [Chromaprint](https://github.com/acoustid/chromaprint), [its licence text](https://rust-digger.code-maven.com/src/chromaprint_sys-1.0.1/chromaprint/LICENSE.md)
- [MDN: playbackRate](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/playbackRate), [MDN: playbackRate explained](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Audio_and_video_delivery/WebAudio_playbackRate_explained)
- [media-element-syncer](https://fr.github.com/tjenkinson/media-element-syncer), [WebKit bug 301824](https://bugs.webkit.org/show_bug.cgi?id=301824), [WebKit bug 163433](https://auto-bugs.webkit.org/show_bug.cgi?id=163433), [Mozilla bug 1517199](https://bugzilla.mozilla.org/show_bug.cgi?id=1517199)
- [Chrome: preservesPitch](https://groups.google.com/a/chromium.org/g/blink-dev/c/XVCt0EXVplQ)
- [Shotcut forum: PAL to NTSC speed](https://forum.shotcut.org/t/pal-to-ntsc-exact-speed-conversion/14355), [FFmpeg list: reversing PAL speed-up](https://lists.ffmpeg.org/pipermail/ffmpeg-user/2013-February/013251.html)
