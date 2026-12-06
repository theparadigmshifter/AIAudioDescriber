<!-- OpenAI marketing agent, session sess_01d0608eb6c7ae00806b14f93295ac8195a78dd17e0bd0b1ec. Reviewed by Claude, Dec 6, 2026. -->

**Build frame-accurate cue editing into the script first.** Keep the video and script side by side, then add a compact timeline that follows the same playhead.

## The five best ideas

1. **Put a large, editable timecode under the video.** Show the frame rate and drop-frame setting beside it. Add single-frame step buttons and an elapsed-time switch.
2. **Let editors place cues from the script.** Give each AD row editable In and Out points, a calculated duration, and separate controls to trim an edge or move the whole cue to the playhead.
3. **Link the script to a compact waveform timeline.** Show dialogue gaps, AD cues, and both audio lanes. Selecting a cue in either view should reveal it in the other.
4. **Show whether the selected take fits, then let reviewers hear it in context.** Give the time left over or the amount of overlap. Offer playback with a little audio before and after the cue.
5. **Make single-letter shortcuts opt-in.** Offer a picture-editing preset with J/K/L and I/O. Keep every timing and review action available through labeled keyboard controls.

The [Markdown report](/workspace/outputs/narratecue-editor-conventions.md) compares all four editor groups and ranks 14 UI changes by effort and default setting. It covers drop-frame semicolons, 23.976 vs. 24, high-frame-rate counting, fast entry, pre-roll, subframes, export timing, and screen-reader review. The report cites public sources checked on December 6, 2026, and marks conventions I could not verify. The effort ratings are estimates based on the product brief.

## Open questions for the founder

- Which delivery formats and high-frame-rate timecode displays do the first paid jobs need?
- Should a change to an approved cue’s timing or selected take send it back for review?
- Which shortcut preset would testers use most after the picture-editing preset?

## Suggested next tasks

1. Mock up the counter, an editable AD row, and the linked timeline using footage with visible timecode.
2. Check a small set of timing examples around drop-frame minute boundaries, off-frame imports, and both export bases.
3. Test cue placement and approval with audio, picture, and caption editors, plus blind and low-vision reviewers using VoiceOver and NVDA.

---

## Claude's review note (Dec 6, 2026)

**Verdict: strong, practical and well sourced** (Avid, Adobe, Apple, WinCAPS, EZTitles, SMPTE ST 12-1 and W3C pages). Its key principle matches our design: keep the script list as the main workspace, add frame-accurate editing to it, and add a timeline later. It respects our rules: times stay in ms, cues never move when the display changes, and the WebVTT export is always relative to the media's start.

**Shortlist, in build order:**
- **A, with project timecode (next PR):** (1) a large editable timecode counter under the video, with frame rate and DF/NDF shown, Go to time, Copy and an elapsed-time switch; (2) previous/next frame buttons; (3) In, Out and Duration on AD rows, with "Set In/Out at playhead" and ±1 frame nudges (locked rows can't move); (4) fit text with numbers ("Fits · 0.4 s spare", "Overlaps dialogue by 0.2 s"); (10) an export preview showing the basis (project timecode or zero), the rate and the first cue. Plus the timecode-entry rules: DF semicolons, rejecting labels drop-frame skips, "23.976 (also called 23.98)", and typing `1000` for 00:00:10:00.
- **B (after A):** (5) full keyboard and screen-reader pass with "Read current position" and Next timing issue; (6) "Play in context" building on today's pre/post-roll, with optional loop; (8) Standard and Picture Editing shortcut presets (J/K/L, I/O), single-letter keys off by default (WCAG 2.1.4); (11) named markers.
- **C (larger, later):** (7) compact waveform timeline linked to the script; (9) snapping; (12) Stamp and Advance mode for captioners; (13) optional WPM; (14) sub-frame audio view.

**Caveats:** effort sizes are the agent's guesses from a brief, not our code. 59.94/60 drop-frame variants are rare in our likely jobs, so we'll support 59.94 NDF/DF in the standard count style only and label it. Imported SRT times between frames stay as they are until someone retimes them (the report agrees).

**Decision for the owner:** if an Approved line's timing or take changes, it goes back to "Needs review" (my recommendation). Locked lines can't be moved.
