## Agent's summary and Claude's review note

<!-- OpenAI marketing agent, session sess_0bb1afcecfbcfe04806b14016ef4488197944e31eabc4c0517. Not yet reviewed by Claude. -->

[Download Task 2 · Review and export research](/workspace/outputs/task-2-review-and-export.md)

**Recommendation:** Put the timed description list beside the video. Let writers hear each line in context, fix timing problems, and approve the voice they just heard. Give them one slider labeled **Lower original sound during descriptions**. On the Export page, ask **“Where is this going?”** and suggest a file for that destination.

The report compares eight tools, describes four screen patterns in words, and turns complaints from Reddit, G2, and a product forum into specific things to test. Sources were checked on December 5, 2026. The research used public material, so some controls and export options could not be verified.

## Most important takeaways

1. **Keep review in one place.** Show the video, editable line, and timing together. Flag speech overlaps and show when the voice still reads an older draft.
2. **Make the mix easy to hear.** Pair the ducking slider with an **Original / With description** switch. Let reviewers play the actual exported mix before handing it off.
3. **Close the export gap with mixed WAV and described MP4.** Frazier and 3Play already offer both. A narration-only WAV gives sound editors a separate track they can mix themselves. [Frazier formats](https://www.videotovoice.com/en/company/terms-of-use.html) · [3Play downloads](https://support.3playmedia.com/hc/en-us/articles/115006447148-Audio-Description-How-To-Download)
4. **Verify delivery presets with the recipient.** Netflix and ITV publish specific requirements, so a preset should follow a verified delivery workflow. [Netflix delivery specification](https://partnerhelp.netflixstudios.com/hc/en-us/articles/360060568773-Audio-Description-Delivery-Specification) · [ITV specification](https://assets.ctfassets.net/870j9u9p7ed7/zbAbob16bel0qaxRcawCZ/07f8a1807806045b018e5abdffb9159b/ITV_AS11_PROGRAMME_DELIVERY_SPECIFICATION_Version_6.6_OCTOBER_2026.pdf)

## Open questions for the founder

- Where will testers send their first finished files: YouTube, a course player, or a video editor?
- Does the writer usually approve the final description, or does someone else sign off?

## Suggested next tasks

1. Mock up Review with an overlap, an edited line that needs new audio, and an approved line. Test the flow with keyboard and screen-reader users.
2. Verify the first mixed WAV and MP4 through real playback, including an eligible YouTube channel and one course or web player.

---

# Task 2 · How competitors design review and export

**Recommendation.** Make Review a timed list beside the video. Each click should take the writer to the matching moment, where they can hear the new line in context and approve it. Give the whole project one slider for how far the original sound drops during narration. On Export, ask **“Where is this going?”** and pick the right file for that destination.

**The gap to close.** NarrateCue currently exports caption-style files and a script, per the product brief. Frazier and 3Play already offer narration-only audio, a mixed WAV, and a described MP4. Closed Caption Creator also offers broadcast loudness and control-track options. AudioActive publicly shows the same AI-draft-to-human-approval workflow and offers a described MP4. Prioritize a usable mixed WAV and described MP4 alongside the review workflow. [Frazier outputs](https://www.videotovoice.com/en/company/terms-of-use.html) · [3Play downloads](https://support.3playmedia.com/hc/en-us/articles/115006447148-Audio-Description-How-To-Download) · [Closed Caption Creator export](https://www.closedcaptioncreator.com/docs/audio-description/ad-export/) · [AudioActive demo](https://neodatagroup.ai/audioactive/)

**Sources checked December 5, 2026.** This is a public-source review of docs, screenshots, demos, and user reports. “Not found” means a feature could not be verified in the sources checked. Audio description is abbreviated AD. A narration stem is the description voice on a separate, timed audio file. A mix includes the original sound and narration together.

## Comparison

| Tool | How someone reviews against video | Ducking and mixing | Exports and delivery presets |
|---|---|---|---|
| **AudioActive** · AI AD | Public interactive demo shows a timeline with dialogue and description gaps, a text editor, in-context playback, and line editing and approval. Waveform and comments not found. | The demo lets the reviewer turn the AD voice on. Ducking depth and mix settings not found. | Vendor lists MP3 AD track, described MP4, timed SRT descriptions and captions, and PDF scripts. WAV, switchable MP4 track, and delivery presets not found. [Product demo and FAQ](https://neodatagroup.ai/audioactive/) |
| **Frazier** · AD authoring and production | Video, timed script blocks, and a waveform. Synthetic narration plays with the film. Reviewers can leave comments. Per-line approval not found. | Production mode automatically lowers the background and offers ATSC A/85 and EBU R128 loudness presets. Users choose the source and voice tracks and can mix a short excerpt. A manual ducking slider was not found. | Narration-only WAV, mixed WAV, and MP4 with the description or automatic mix. Timed scripts as SRT, WebVTT, TTML, CSV, or DOCX. Switchable MP4 track and PDF not found. [Editor](https://www.videotovoice.com/en/index.html) · [Editor screenshot](https://tech.ebu.ch/files/live/sites/tech/files/shared/events/roundtable_2022_audio_description/presentations/Simon_Fraunhofer_IIS_Adaptive_background_attenuation_for_file-based_and_live_AD.pdf#page=11) · [Mix manual](https://www.videotovoice.com/docs/en/audio-production/automated-mix.html) · [Formats](https://www.videotovoice.com/en/company/terms-of-use.html) |
| **Closed Caption Creator** · AD and captions | AI drafts or manually authored events live in a timed list and waveform timeline. Preview plays rendered narration alongside video. Automatic checks can flag an event as failed, with a reason and quality notes. | Preview has separate narration and program levels. Export presets adjust how far, how fast, and when the program sound dips. Loudness profiles include EBU R128 and ATSC A/85. | Individual cue audio, continuous narration-only audio, and mixed audio as WAV, FLAC, or MP3. Broadcast WAV and optional narration-plus-control WAV (BBC WHP 198). SRT AD script, Microsoft Word script, and Excel review sheets. A separate desktop workflow adds a finished AD mix as a second audio track to an existing video. A Netflix AD preset was not found. [Timeline](https://www.closedcaptioncreator.com/docs/timing-sync/using-the-timeline/) · [AI review](https://www.closedcaptioncreator.com/docs/ai-tools/automatic-ad/) · [Preview](https://www.closedcaptioncreator.com/docs/audio-description/adr-preview/) · [AD export](https://www.closedcaptioncreator.com/docs/audio-description/ad-export/) · [Embed export](https://www.closedcaptioncreator.com/docs/file-export/audio-embed-export/) |
| **3Play Media** · managed AD with self-editing | Open completed synthesized AD in Edit/Preview. Search description text, edit and refresh the voice, and nudge timing. Warnings flag speech overlaps or extended descriptions. Save and Finalize updates downloads. Per-line sign-off and comments not found. | Its player lets viewers set AD volume separately. An editor control for ducking the downloadable mix was not found. | Narration-only WAV/MP3/OGG. Mixed WAV/MP3/OGG or MP4. WebVTT descriptions, TXT, and several Word DOC script variants. The API also lists mixed MKV, depending on the order. Per-broadcaster AD presets not found. [Editor](https://support.3playmedia.com/hc/en-us/articles/115006269827-Audio-Description-How-To-Edit) · [Player](https://experience.3playmedia.com/platform/features/plugin/) · [Downloads](https://support.3playmedia.com/hc/en-us/articles/115006447148-Audio-Description-How-To-Download) · [API](https://docs.3playmedia.dev/docs/order-descriptions) |
| **OOONA Audio Description** · professional AD | Synchronized picture and AD playback, frame-level waveform and shot cuts, and self-recording or synthetic voice. Per-line comments and approvals not found in the AD tool. | Ducking and mixed-output controls not found in the public AD docs reviewed. | AD-specific ESEF (.esf) import/export verified. Mixed WAV, MP4, PDF/DOCX, WebVTT/TTML/SRT and AD delivery presets not verified for this tool. The broader toolkit has separate caption and script products. [AD product](https://www.ooona.net/product/audio-description/) · [Demo](https://www.youtube.com/watch?v=3dZFJX675EY) · [Release notes](https://ooona.atlassian.net/wiki/spaces/OHC/pages/3020193793/OOONA%2BTools%2B-%2BVersion%2B3.46%2BAugust%2B2025) · [Netflix toolkit listing](https://partnerhelp.netflixstudios.com/hc/en-us/articles/41392398664723-OOONA) |
| **Descript** · general editor | Editable script beside video, with a collapsible waveform timeline and comment markers. For regenerated AI sections, the editor can listen, restore, retry, or accept. | Its “Lower audio of other layers” effect ducks background sound under the selected voice. Layers also have volume, pan, mute, and solo controls. | MP4 and mixed WAV, plus individual sequence tracks as mono files. SRT/WebVTT subtitles and DOCX/TXT transcripts. AD delivery presets not found. [Layout](https://help.descript.com/hc/en-us/articles/10164575118989-Auto-scrolling) · [AI review](https://help.descript.com/hc/en-us/articles/17676714027533-Use-Regenerate-to-fix-or-smooth-out-any-jumpy-abrupt-or-awkward-audio) · [Mix demo](https://www.youtube.com/watch?v=SwfcYHXGAe8) · [Layer settings](https://help.descript.com/hc/en-us/articles/27197208246797-Adjust-layer-properties) · [Media exports](https://help.descript.com/export-and-share/audio) · [Text exports](https://www.descript.com/tools/audio-text) |
| **Rev** · captions and subtitles | Video above a timing strip and editable caption list. Drag a cue to retime it, slow playback, and edit the text. Changes autosave. One editor at a time. Per-line approvals not found. | Playback volume only. AD ducking and mixing not applicable to this caption workflow. | SRT, WebVTT, TTML/DFXP, SCC, and other caption formats. Video with captions fixed on screen is available when ordered. These are caption files and captioned video. [Editor](https://support.rev.com/hc/en-us/articles/360036052731-Caption-and-Subtitle-Editor) · [File formats](https://support.rev.com/hc/en-us/articles/19135814561677-File-Formats-Rev-Offers) · [Captioned video](https://support.rev.com/hc/en-us/articles/39487011935885-Burned-In-Captions-and-Subtitles) |
| **ElevenLabs Dubbing Studio** · dubbing | Source and translated text in speaker cards above a timeline. Drag clip edges, regenerate one clip, see which audio is stale, and recover earlier takes. Comments and approvals not found. This is the v1 editor, now in maintenance mode. | Separate speaker, sound-effect, and uploaded background tracks. An AD-style ducking control was not found. | MP4 preview, WAV, ZIP of separate audio tracks, AAF editing timeline, SRT captions, and CSV. The newer Dubbing v2 returns a single lossless audio file. AD delivery presets not found. [Dubbing Studio docs and demo](https://elevenlabs.io/docs/eleven-creative/products/dubbing/dubbing-studio) |

## Screenshots in words

- **Frazier and Rev put timing next to the text.** In Frazier’s public screenshot, the video sits left, the timed script sits right, and a waveform runs across the bottom. Rev puts the player above a narrow timing strip and rows with start and end times. For NarrateCue, keep the list and video visible and use a small timing strip for precise fixes. [Frazier screenshot](https://tech.ebu.ch/files/live/sites/tech/files/shared/events/roundtable_2022_audio_description/presentations/Simon_Fraunhofer_IIS_Adaptive_background_attenuation_for_file-based_and_live_AD.pdf#page=11) · [Rev editor screenshots](https://support.rev.com/hc/en-us/articles/360036052731-Caption-and-Subtitle-Editor)
- **3Play shows the problem on the line.** The text box has a refresh action to hear an edit. An orange tag identifies a line that needs the video to pause. A red tag identifies a line over speech. Borrow the visibility and show exactly how much time the writer needs to recover. [3Play editor screenshots](https://support.3playmedia.com/hc/en-us/articles/115006269827-Audio-Description-How-To-Edit)
- **ElevenLabs makes old audio visible.** Text cards sit above speaker tracks. Dragging a clip edge changes its timing, and a refresh icon rebuilds that clip’s audio. Changed clips can be marked stale. Borrow that visible state so the reviewer can tell when the voice still reads the previous draft. [Dubbing Studio screenshots](https://elevenlabs.io/docs/eleven-creative/products/dubbing/dubbing-studio)
- **3Play gives audio and text different download groups.** Under the finished file, the download menu separates AD-only, mixed media, and text. Use that distinction behind NarrateCue’s destination picker. Seen Aloud adds a note telling users which file to publish by destination. Put that instruction beside the relevant download. [3Play download screenshot](https://support.3playmedia.com/hc/en-us/articles/115006447148-Audio-Description-How-To-Download) · [Seen Aloud delivery FAQ](https://seenaloud.com/)

## What users complain about

These reports describe individual experiences. They give us failure cases to test.

| Report | What NarrateCue should do |
|---|---|
| A Premiere user describing their own AD workflow said they manually place good takes and then fix spots where automatic ducking sounds wrong. [Reddit · r/premiere](https://www.reddit.com/r/premiere/comments/1blc9wf) | Let writers replay the same passage with original sound and with the mix. Keep separate narration available for a sound editor. |
| A Descript feedback post reported broken ducking and video, audio, and script falling out of sync. G2 reviews also describe sync and playback issues. A separate Reddit user reported timeline hangs when zooming in to fix audio. [Descript forum](https://feedback.descript.com/feature-requests/p/interface-change-and-disapointment) · [G2](https://www.g2.com/products/descript/reviews?page=6&qs=pros-and-cons) · [Reddit · r/Descript](https://www.reddit.com/r/Descript/comments/1qmnjno/issues_with_app_stalling_outhanging_when_zooming/) | Keep the list, video, and audio locked to the same time. Make timing editable from the list when the waveform is collapsed. |
| A blind podcaster reported being unable to use ElevenLabs Dubbing Studio. In the same discussion, editors said changes in line length can cause awkward pacing. [Reddit · r/ElevenLabs](https://www.reddit.com/r/ElevenLabs/comments/1bsap21) | Make every review action work by keyboard and screen reader. Let writers hear the actual take and flag overruns before approval. |
| A captioning team reported that an outside checker leaves markers and the editor has to apply the changes. This was a caption workflow complaint, with Rev suggested in the thread. [Reddit · r/editors](https://www.reddit.com/r/editors/comments/1n6o8ix) | When shared review is needed, put the feedback on the affected line and let a reviewer with edit access make the fix there. |

## Recommended Review page

**Video left, description list right, timing strip below.** Click a row to jump to the matching shot. **Play in context** plays from just before the gap until just after it. A keyboard-accessible **Original / With description** switch lets the reviewer compare how the scene sounds. In the strip, mark dialogue, the available gap, and the actual rendered narration. Show the same timing in text so the waveform is optional.

- **One row, one decision.** Show timestamp, editable text, and a status such as **Needs review**, **Too long**, or **Approved**. A warning could read “2.8 s of speech in a 2.4 s gap. Trim 0.4 s.” Let the writer shorten the line, adjust its start within the gap, or explicitly skip the gap. Show nearby dialogue and the speaker so the writer can judge context.
- **Approve the take you heard.** After a text, voice, or timing edit, return that row to **Needs review**. If its audio is out of date, show **Voice needs updating**, play the new render before final review, and keep final export unavailable while a line is stale, unresolved, or unapproved. Save changes automatically. Offer **Next unreviewed** and show progress. After mix changes, prompt one final listen without resetting line approvals.
- **One project-wide slider.** Label it **Lower original sound during descriptions**, with **Off** at one end and **More** at the other. Apply a smooth dip around the actual narration audio, then bring the original sound back. Use the same mix for review and export. Try the starting setting on quiet dialogue, loud effects, and closely spaced lines before choosing a default.
- **First release.** Build single-reviewer approval and keyboard navigation first. Add line comments and reviewer roles when testers need a handoff. Include blind or low-vision reviewers in the usability test.

## Recommended Export page

**Where is this going?** Show one suggested download per destination. Put alternatives under **Other files**. Use a short description such as “original sound plus narration” or “narration only.” Confirm the language, the version being exported, and the files included before the download.

| Destination | Suggested choice | Release decision |
|---|---|---|
| **A writer or reviewer** | **Timed script** as currently supported. Offer the existing caption-style export for opening in another editor. Add Word for editing or PDF for read-only sharing if testers ask for those formats. | Available today per the product brief. Label any optional pre-approval downloads **Draft**. |
| **YouTube** | **Full-length described audio**, with the original sound and narration in one audio file. Give the Studio path **Languages → Descriptive audio**. Offer the described MP4 as a separate-upload fallback. | On the roadmap. Verify export and playback in an eligible channel. YouTube requires Advanced features, a same-language original or dubbed track, and a supported audio-only file roughly as long as the video. [YouTube Help](https://support.google.com/youtube/answer/16166822?hl=en) · [Seen Aloud upload walkthrough](https://seenaloud.com/how-to-add-audio-description-youtube/) |
| **A website, course, or event** | **MP4 with description already mixed in** as the simple playback file. Offer a separate **WebVTT description track** for a compatible player. | On the roadmap. Confirm WebVTT playback in the actual player. [Able Player demos](https://www.nlm.nih.gov/scripts/ableplayer/demos/index.html) · [3Play’s Able Player guide](https://www.3playmedia.com/resources/able-player/) |
| **A video or sound editor** | **Narration-only WAV plus timed script**, aligned to the source from the beginning, including silence between lines. Offer a mixed WAV as a reference. | Proposed. Ship the separate WAV alongside the finished mix if feasible. The original program mix stays in the receiving editor’s hands. |
| **Netflix or a broadcaster** | Show **Delivery requirements** and point to the receiving team’s specification. Offer a named preset only after verifying its files, loudness, channel layout, timecode, and playback with that recipient. | Later. Netflix publishes separate style, delivery, and archive requirements, with archive examples that include WAV stems and a TTAL script. ITV’s spec calls for Broadcast WAV for separate AD audio, with the same duration and timecode as the main video file. [Netflix style](https://partnerhelp.netflixstudios.com/hc/en-us/articles/215510667-Audio-Description-Style-Guide-v2-5) · [Netflix delivery](https://partnerhelp.netflixstudios.com/hc/en-us/articles/360060568773-Audio-Description-Delivery-Specification) · [Netflix archive](https://partnerhelp.netflixstudios.com/hc/en-us/articles/360002110287-Dubbing-and-Audio-Description-Archival-Asset-Specifications) · [ITV specification, §4.8](https://assets.ctfassets.net/870j9u9p7ed7/zbAbob16bel0qaxRcawCZ/07f8a1807806045b018e5abdffb9159b/ITV_AS11_PROGRAMME_DELIVERY_SPECIFICATION_Version_6.6_OCTOBER_2026.pdf) |

Before creating a final file, show a single check for unresolved timing, unapproved lines, and audio that needs updating. When the export finishes, let the reviewer play the **actual exported mix** from the download page. Keep format choices outside the approval workflow.

## Most important takeaways

1. Make the timed list the main workspace and keep the video in view.
2. Tie approval to the current text, timing, and rendered voice. Make overlaps and stale audio visible.
3. Use one ducking slider with an original-versus-described listening check.
4. Lead exports with destination. The first audio files to prioritize are a mixed WAV and described MP4, with a narration-only WAV for editors if feasible.
5. Use recipient-specific delivery checks before naming any Netflix or broadcaster preset.

## Open questions for the founder

- Where will invited testers send their first finished files: YouTube, course players, or a video editor?
- Does the same person normally write and sign off, or does another person approve the finished description?
- Which timed script and caption-style file formats should the export screen name today?

## Suggested next tasks

1. Mock up the two screens using one dialogue overlap, one edited line whose voice is out of date, and one approved line.
2. Test review with keyboard and screen-reader users. Include a full listen through loud music and close-together narration.
3. Put the first mixed WAV and MP4 through real playback. Verify YouTube upload and one course or web player before naming those export options.
