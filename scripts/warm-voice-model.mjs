// Runs while the container image is built: downloads the Kokoro voice model
// into the image (same model and quality as server/services/tts/engines.ts),
// then voices one short line to prove it works. No network needed at run time.
import { KokoroTTS } from "kokoro-js";

const model = process.env.KOKORO_MODEL || "onnx-community/Kokoro-82M-v1.0-ONNX";
const tts = await KokoroTTS.from_pretrained(model, { dtype: "q8", device: "cpu" });
const audio = await tts.generate("Ready.", { voice: "af_heart" });
console.log(`Voice model ready: ${model}, test line ${audio.audio.length} samples at ${audio.sampling_rate} Hz`);
