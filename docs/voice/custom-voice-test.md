# Custom voice: test plan (owner's decision, Dec 7, 2026)

**Goal:** test how a voice model is made and how it would plug into the app, and make the owner's own voice for later use. **Not used in the app or demos until the owner decides.** Kokoro stays the voice meanwhile; ElevenLabs stays on hold.

## Facts checked (Dec 7, 2026)
- Kokoro (our free voice, Apache 2.0) has no official cloning or training. A community "voice tuner" (remsky/kokoro-inno-clone-tuner, Apache 2.0, code at github.com/remsky/inno-kokoro) makes a Kokoro voice pack from a short recording; its author calls it customization, not a strong identity clone. ⚠️ Its training data lists the Emilia dataset, which is non-commercial: ask the lawyer whether a voice pack made with it can be used in a paid product.
- The app runs Kokoro through `kokoro-js`. Its voices are raw `float32` files of `510 × 256` numbers, the same shape the tuner outputs, so a custom pack can be loaded without a new engine.
- Stronger cloning that is free to sell with: Qwen3-TTS (Apache 2.0, needs a graphics card), Chatterbox (MIT, retired by its makers in Aug 2026). Non-commercial (not usable): F5-TTS, XTTS v2, Fish Speech.

## Steps
1. **Owner approves the tool install.** Installing the tuner pulls code from one community developer; the session's safety check stopped it until the owner says yes. It runs in a separate sandbox, never in the app or on the live server.
2. **Dry run without a real person:** a stock Kokoro voice is the "recording"; check the pack sounds like it. Proves the pipeline.
3. **Owner's recording (consent first):** 30–60 s, quiet room, phone voice memo is fine, reading the script below. It opens with the consent sentence. Upload to the private Drive folder; it never goes in the repo, the app or an AI agent.
4. **Make the pack**, render the same 5 AD lines with the stock voice and the owner's pack, owner listens and scores (likeness, clarity, naturalness, 1–5).
5. **Integration plan (written, not built):**
   - Engine: `KokoroEngine` gets "custom voices" loaded from a private S3 key (`voices/<owner>/<name>.bin`), rendering with the stored style numbers instead of a stock voice name.
   - Who can use it: only its owner's projects; listed as "Your voice" in the voice picker; never offered to other users.
   - Consent record kept with it (who, when, the recording's consent sentence, what it may be used for); deleting the record deletes the voice.
   - Cache key includes the pack's fingerprint, so changing the pack never reuses old renders.
   - Same rules as today: text never changed; speed-up limits; spoken scripts follow vo-style.md.
6. **Step 2 (roadmap, later; owner, Dec 7, 2026):** if the likeness is weak, Qwen3-TTS on a free Google Colab graphics card (a ready-to-run notebook; the owner uploads the recordings). Not on the office Mac (owner: it isn't used for this project), not on the owner's PC (its Radeon RX 580 isn't supported by these tools).

## How the recordings are used (checked in the tuner's docs, Dec 7, 2026)
- **No set text:** any clean speech works. The scripts below are suggestions; the owner may write or improvise their own.
- **Only the first 30 seconds count** (the tuner reads the first 30 s of a file). So: the **consent sentence goes in its own file**, and each voice sample is 15–30 s.
- **The pack copies the delivery, not just the voice:** read dramatically and every AD line comes out dramatic. AD (Netflix guide) wants clear, calm, unobtrusive narration for most work. So record **one sample per tone** and keep them as separate packs to pick from per project: (1) neutral AD narrator, (2) warm host (podcast intros), (3) expressive or spooky storyteller (Described Classics horror). Each in English and in Spanish: 6 short samples.
- **More samples don't train step 1:** the tuner makes a pack from one clip in one pass. Several clips help only by letting us pick the best take.
- **More samples do help step 2 (later):** Qwen3-TTS clones from a few seconds, but fine-tuning it for a close likeness wants a larger set of clean sentences (tens of minutes is typical). Worth collecting over time: clean takes, same mic and room, each kept with the consent file in the private Drive folder.

## Two languages (owner, Dec 7, 2026: record English and Spanish)
- **The Kokoro model speaks Spanish** (it has Latin-American-friendly Spanish voices), but **the package our app uses (`kokoro-js`) only speaks English.** Spanish voice-overs in the app would need the Spanish pronunciation step added (the Python or ONNX version of Kokoro does it); that's its own PR, after this test.
- A voice pack is a "sound of the voice" fingerprint, not tied to a language, so one pack can read both. The test makes **two packs** (from the English and the Spanish recording) and compares four renders: EN pack reading English and Spanish, ES pack reading English and Spanish. Some English accent may carry into Spanish (and the other way); the test shows how much.
- The tuner was trained mostly on English with some European-language data, so Spanish likeness may be weaker: we'll hear it.
- Stronger multi-language cloning (if needed): Qwen3-TTS (Apache 2.0, several languages incl. Spanish, needs a graphics card).

## Recording script, English (spoken; say-it rules from vo-style.md)
> I, [your full name], agree that Narrate Cue may make a synthetic voice from this recording, for testing, and only use it where I say so.
>
> Rain streaks the window. Maya pockets the map and slips out the back door. A car winds up a narrow road toward an old cemetery. Two figures step out of the shadows, slowly. The lights flicker, then go dark. She grabs the phone; the line is dead. Morning. Sunlight spills across an empty kitchen table. On the screen: "Chapter one, nineteen sixty-eight."

## Recording script, Spanish (Latin American, said as you'd naturally say it)
> Yo, [tu nombre completo], acepto que Narrate Cue cree una voz sintética a partir de esta grabación, para pruebas, y que solo la use donde yo lo indique.
>
> La lluvia corre por la ventana. Maya guarda el mapa en el bolsillo y sale por la puerta de atrás. Un auto sube por un camino angosto hacia un viejo cementerio. Dos figuras salen de las sombras, despacio. Las luces parpadean y se apagan. Ella toma el teléfono; no hay línea. Amanece. La luz del sol cae sobre una mesa de cocina vacía. En la pantalla: «Capítulo uno, mil novecientos sesenta y ocho».

Tips (all): record the consent sentence as its own file first, then each tone as its own 15–30 s file; same distance from the phone the whole time, no music or fan noise, normal narrating pace, one take is fine.

## The three tones: how to hit them (one 15–30 s file each, in English and in Spanish)

**1. Neutral AD narrator (everyday work).** Picture a quiet museum guide whispering to one person: calm, even, clear. Medium pace, a little slower than conversation; pitch stays in the middle; no smiling in the voice, no drama; every word clean, especially the ends of words. Leave a short beat between sentences.
- EN: "A woman in a red coat crosses the empty square. She stops at a fountain and looks back. A door opens behind her. A man steps out, holding an umbrella. Rain begins to fall."
- ES: "Una mujer de abrigo rojo cruza la plaza vacía. Se detiene junto a una fuente y mira hacia atrás. Detrás de ella se abre una puerta. Sale un hombre con un paraguas. Empieza a llover."

**2. Warm host (podcast intros and outros).** Picture welcoming a friend into your home. Smile while you talk (it shows in the voice); a little brighter and more relaxed; natural ups and downs; slightly closer to the phone.
- EN: "Welcome back to Described Classics. Grab a blanket and get comfortable. Tonight we're watching a film that scared audiences for generations, and we'll describe every moment along the way."
- ES: "Bienvenidos de nuevo a Clásicos Descritos. Ponte cómodo y busca una manta. Hoy vemos una película que asustó a generaciones, y te vamos a describir cada momento."

**3. Expressive storyteller (horror classics).** Picture telling a ghost story at a campfire. Lower and slower; softer, almost confidential; real pauses before the scary part; lean into a word now and then, but don't shout or put on a character voice.
- EN: "The house is silent. Too silent. Somewhere upstairs, a floorboard creaks. She holds her breath. The handle turns… slowly. And the door swings open, into darkness."
- ES: "La casa está en silencio. Demasiado silencio. Arriba, cruje una tabla del piso. Ella contiene la respiración. La manija gira… despacio. Y la puerta se abre hacia la oscuridad."

Consent file (its own recording, once per language): the consent sentence from the scripts above.

## Results

### First test (Dec 7, 2026)
- **Inputs:** two owner recordings, one in English and one in Spanish (WAV, 48 kHz, 24-bit, mono, 50–56 s each). They are kept in the private Drive folder only. The tuner used the first 30 s of each.
- **Renders:**
  - One pack per recording.
  - The same neutral AD lines in English and Spanish.
  - Renderer: Kokoro (kokoro-onnx), on this session's computer.
- **Owner's verdict:** clips where each pack reads its own language: **3 of 5, "in my direction"**. That matches the tool's own claim of about one-third of the speaker's identity.
- **Setup notes:**
  - Use the plain Hugging Face download: set `HF_HUB_DISABLE_XET=1`, because the newer download server is blocked here.
  - Spanish renders need the Python or ONNX version of Kokoro; `kokoro-js` speaks English only.
- **Next:**
  1. Write the integration plan on paper (step 5).
  2. Optional: a calm, plain 20–30 s take per tone for fairer packs.
  3. For a close likeness, step 2 (Qwen3-TTS on Colab), when the owner chooses.
