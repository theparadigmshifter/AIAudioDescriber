<!-- OpenAI marketing agent, session sess_06a364bbd9860647806b14050957dc8193ab8d2e2262526a87. Not yet reviewed by Claude. -->

[Download the audio description export specifications](/workspace/outputs/task-6-ad-export-specifications.md)

I recommend starting with three exports: a **narration-only WAV** for editors, a **finished stereo WAV** with destination-specific loudness settings, and an **MP4 with selectable audio description**. Offer a second MP4 with description already mixed into its only audio track for viewers whose players lack an audio menu.

The report covers Netflix, US broadcasters and streamers, the UK and EU, Canada, and Australia. It also covers MP4 track labeling, HLS and DASH playback, WebVTT descriptions, TTML/DAPT, IMSC, and SRT. It includes proposed preset names, formats, loudness settings, and filenames. I checked the sources on **5 December 2026** and marked details I could not verify.

### Most important takeaways

- **Export the narration stem and finished mix separately.** The stem gives editors control. The finished mix carries the original soundtrack and the description together.
- **Save the measurement method with each loudness preset.** US broadcast commonly targets **−24 LKFS**. UK and European broadcast targets **−23 LUFS**. Netflix’s public guidance confirms **−27 LKFS, dialogue-gated**, for the summed 5.1 mix. [ATSC A/85](https://www.atsc.org/wp-content/uploads/2026/07/A85-2026-07-Annex-M.pdf) · [EBU R 128](https://tech.ebu.ch/docs/r/r128.pdf) · [Netflix ADM guide](https://partnerhelp.netflixstudios.com/hc/en-us/articles/38234663714835-BWAV-ADM-Creation-Guidelines-for-Dubbing)
- **Test how viewers select AD.** A clear audio track label helps, but browser support varies. WebVTT descriptions also need a player or assistive technology that can present the cues. [MDN audio track compatibility](https://developer.mozilla.org/en-US/docs/Web/API/AudioTrack/kind) · [W3C description guidance](https://www.w3.org/WAI/media/av/description/)
- **Offer studio prep before promising Netflix delivery.** Netflix’s public documents describe its audio packaging and archival script. The linked branded specification was inaccessible, and I could not verify the exact current tolerances for every AD format or whether Netflix accepts synthetic narration. [Netflix delivery index](https://partnerhelp.netflixstudios.com/hc/en-us/articles/360060568773-Audio-Description-Delivery-Specification) · [Netflix archive specification](https://partnerhelp.netflixstudios.com/hc/en-us/articles/360002110287-Dubbing-and-Audio-Description-Archival-Asset-Specifications)

### Open questions for the founder

- Who should the first mixed export serve: independent producers, broadcasters, or studio post-production teams?
- Which devices and players do invited testers use? Do any testers already need mono delivery or broadcast timecode?

### Suggested next tasks

1. Prioritize the narration WAV, stereo mix, and two MP4 options alongside the existing script exports.
2. Check sample files for sync, loudness, peak levels, and track selection. Include blind and low-vision listeners in playback testing.
3. Validate the studio settings against one actual delivery brief before offering a buyer-named preset.
