// Downloads the dialogue splitter's model (htdemucs, MIT licence, ONNX copy by
// StemSplitio on Hugging Face) into server/assets/models, pinned to one exact
// version and checked byte for byte. Run while the container image is built
// (Dockerfile); developers can run it once too: node scripts/fetch-dialogue-model.mjs
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { Readable } from "stream";
import { pipeline } from "stream/promises";

const REVISION = "d54ed9eb60e258ea82131c6ee14578628816456a";
const FILE = "htdemucs_fp16weights.onnx";
const SHA256 = "d05c269d0178d2a72ad484b10b11dd370193fc923201c3b27a99f848745db70a";
const URL = `https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/${REVISION}/${FILE}`;

const out = path.join(process.argv[2] || path.join("server", "assets", "models"), FILE);
const hashOf = async (p) => {
  const h = crypto.createHash("sha256");
  await pipeline(fs.createReadStream(p), h);
  return h.digest("hex");
};

if (fs.existsSync(out) && (await hashOf(out)) === SHA256) {
  console.log(`Dialogue model already here: ${out}`);
  process.exit(0);
}
fs.mkdirSync(path.dirname(out), { recursive: true });
const res = await fetch(URL);
if (!res.ok || !res.body) throw new Error(`Download failed: ${res.status}`);
await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(`${out}.part`));
const got = await hashOf(`${out}.part`);
if (got !== SHA256) {
  fs.rmSync(`${out}.part`, { force: true });
  throw new Error(`The dialogue model's checksum doesn't match (${got}); not using it.`);
}
fs.renameSync(`${out}.part`, out);
console.log(`Dialogue model ready: ${out} (${(fs.statSync(out).size / 1e6).toFixed(0)} MB)`);
