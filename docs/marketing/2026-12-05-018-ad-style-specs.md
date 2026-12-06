<!-- OpenAI marketing agent, session sess_06e8f700b570a627806b144fb204988197a408e7ab7502b8d4. Reviewed by Claude, Dec 5, 2026. -->

**Start with Web & Public Sector and Education.** Both can use NarrateCue’s approved script today, and each gives writers a clear reason to choose a different profile. Web projects need a description that works in the published player. Education projects may need to explain a diagram or demonstration before it appears.

[Download the full report](/workspace/outputs/task-18-ad-style-specs.md). It compares 15 sets of published references, proposes six profiles, and records where a buyer’s current instructions are still needed. Sources were checked **5 December 2026**.

## Most important takeaways

1. **Give each project separate choices for writing, playback and delivery.** A writer can follow an education guide, use extended descriptions that pause the video, and still deliver to a client with its own file requirements. [DCMP Description Key](https://dcmp.org/learn/618-description-key---what-to-describe) · [W3C media accessibility requirements](https://www.w3.org/TR/media-accessibility-reqs/)
2. **Make Prime Video the first new streamer writing profile.** Amazon publishes rules for character naming, identity, credits and narration. Its guide specifies a credit for Amazon text-to-speech. I could not verify acceptance of NarrateCue’s synthetic voice or the current numeric delivery settings. [Prime Video style guide](https://cdn.bsp.partner-portal.pv.amazon.dev/a0/e3/e26337af479487021766b194281d/prime-video-audio-description-style-guide-sep-2025.pdf) · [Prime Video delivery instructions](https://videocentral.amazon.com/support/title-management-tools/title-hub-add-descriptive-audio)
3. **Validate broadcast exports one destination at a time.** ITV measures loudness across the programme and specifies Broadcast Wave for separate AD files. PBS Distribution specifies dialogue-based loudness for long-form programmes and accepts a synced, mixed WAV file for AD. [ITV delivery specification](https://assets.ctfassets.net/870j9u9p7ed7/zbAbob16bel0qaxRcawCZ/07f8a1807806045b018e5abdffb9159b/ITV_AS11_PROGRAMME_DELIVERY_SPECIFICATION_Version_6.6_OCTOBER_2026.pdf) · [PBS Distribution specification](https://pbsdistribution.org/wp-content/uploads/2025/09/PBSd-GLOBAL-TECHNICAL-SPECIFICATIONS-September-V2-2025-Update.pdf)
4. **Start Spanish-language authoring with separate Spain and Argentina options.** Both have public guidance. Spain’s paid UNE standard needs a licensing and clause review before NarrateCue offers a profile based on it. [CESyA guide](https://www.rpdiscapacidad.gob.es/estudios-publicaciones/2024_GuiaVideos.pdf) · [Argentina guide](https://www.reddecomunicadorescondiscapacidadvisual.org.ar/gui%CC%81a-de-recomendaciones-para-una-adecuada-audiodescripcion-del-contenido-audiovisual-dnda-2022.pdf) · [AENOR](https://tienda.aenor.com/p/norma-une-153020-2005-n0032787)

## Open questions for the founder

- Do the first pilot clients need an approved script, a narration track their mixer can use, or a finished described video?
- Which video player do the first web or education clients use?
- Which post-production pilot can supply a current delivery brief and verify an export?

## Suggested next tasks

1. Test the Web and Education writing settings on the same sample video. Include a scene with too little room for essential description.
2. Test standard and extended playback with blind and low-vision reviewers on the pilot client’s player.
3. Use one client’s delivery brief to validate the first mixed export before offering it as ready for that destination.

---

## Claude's review note (Dec 5, 2026)

**Verdict: solid and usable.** Every claim comes with a link, it keeps "script ready", "mix approved" and "destination verified" apart, and it says plainly what it could not verify. I spot-checked what our own materials rely on: its ADA Title II dates (April 26, 2027 for 50,000+, April 26, 2028 for smaller governments and special districts, from DOJ's April 2026 interim final rule) match the home page and the deck.

**What I'm adopting:**
1. **Three separate switches per project:** writing guide, playback (fit the gaps / pause the video for extended AD / separate intro) and delivery. That's cleaner than one "Netflix vs. other" dropdown.
2. **First two new profiles: Web & public sector (WCAG 2.1 AA) and Education (DCMP).** They match the clients who already buy our captions, and they work with today's script and WebVTT output. No finished-mix spec is needed.
3. **Later, as named destinations, each verified against a real delivery brief before we call it ready:** Prime Video, UK broadcast (Ofcom + ITV/BBC/Channel 4), PBS Distribution.
4. **Spanish profiles (Spain, Argentina)** move together with the script-translation roadmap item, not before.

**What I'm cautious about:**
- **Paid standards (UNE 153020, ISO/IEC TS 20071-21):** we write our own rules in our own words and never paste their text into prompts. AENOR expressly restricts AI use of its standards.
- **Synthetic voices:** no streamer publicly approves final synthetic narration in general (Prime's guide covers Amazon's own text-to-speech only). Final TTS stays "buyer approval required".
- **Some single-source dates** (CRTC 2025-344's "17 Dec 2027", ITV v6.6, Apple 5.3.23) need re-checking before they go in any sales copy.

**Trimmed list (what the app would offer):**
| Profile | Status |
|---|---|
| Netflix v2.5 | Built (current reference) |
| Web & public sector (WCAG 2.1 AA, DCMP-style writing) | First to build |
| Education (DCMP Description Key) | First to build |
| Prime Video | Later: needs a partner's delivery brief |
| UK broadcast (Ofcom, ITV/BBC/C4 delivery) | Later: needs finished mix |
| North America post (PBS Distribution, AMI/CRTC for Canada) | Later: needs finished mix |
| Spanish (Spain / Argentina, then Colombia) | With script translation; UNE licence check first |
