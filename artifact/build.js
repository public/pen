/**
 * Copies the playground into artifact/built, ready to publish as a Claude artifact: node artifact/build.js
 * An artifact may not hold archives or file types it does not know, so the room photo and the handwriting model become JSON.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const built = join(root, "artifact", "built");

const ABOUT =
  "An ink simulator that behaves like real pens on paper. Draw with a mouse, finger or stylus, or have it write text and sketches, and watch wet ink shine, spread and dry. " +
  "Pick fountain pens, gel pens, rollerballs, highlighters, papers and lighting, then save drawings or high-resolution pictures. Also: handwriting animation, fountain pen drawing toy.";

/** Fails when the source has moved on, instead of publishing a page that cannot load its data. */
function change(path, replacements) {
  const file = join(built, path);
  let text = readFileSync(file, "utf8");

  for (const [before, after] of replacements) {
    if (text.split(before).length !== 2) {
      throw new Error(`${path} should contain this once: ${before}`);
    }

    text = text.replace(before, () => after);
  }

  writeFileSync(file, text);
}

/** The arrays in an .npz file, which is a zip archive of .npy files. */
function listArrays(archive) {
  const arrays = [];
  const end = archive.lastIndexOf(Buffer.from("PK\x05\x06", "latin1"));
  let entry = archive.readUInt32LE(end + 16);

  for (let left = archive.readUInt16LE(end + 10); left > 0; left -= 1) {
    const nameLength = archive.readUInt16LE(entry + 28);
    const name = archive.toString("utf8", entry + 46, entry + 46 + nameLength);
    const local = archive.readUInt32LE(entry + 42);
    const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    const body = archive.subarray(start, start + archive.readUInt32LE(entry + 20));
    const bytes = archive.readUInt16LE(entry + 10) === 0 ? body : inflateRawSync(body);

    arrays.push({ name: name.replace(/\.npy$/, "").split("/").pop(), npy: bytes.toString("base64") });
    entry += 46 + nameLength + archive.readUInt16LE(entry + 30) + archive.readUInt16LE(entry + 32);
  }

  return arrays;
}

rmSync(built, { recursive: true, force: true });
mkdirSync(join(built, "rooms"), { recursive: true });

for (const path of ["index.html", "style.css", "src"]) {
  cpSync(join(root, path), join(built, path), { recursive: true });
}

rmSync(join(built, "src/hand/pengpt/hand.npz"));
rmSync(join(built, "src/hand/pengpt/LICENSE"));
cpSync(join(root, "src/hand/pengpt/LICENSE"), join(built, "src/hand/pengpt/LICENSE.txt"));

const arrays = listArrays(readFileSync(join(root, "src/hand/pengpt/hand.npz")));
const photo = readFileSync(join(root, "rooms/brown_photostudio_02_2k.hdr"));

writeFileSync(join(built, "src/hand/pengpt/hand.json"), `[\n${arrays.map((array) => JSON.stringify(array)).join(",\n")}\n]\n`);
writeFileSync(join(built, "rooms/brown_photostudio_02_2k.json"), JSON.stringify([{ hdr: photo.toString("base64") }]));
writeFileSync(
  join(built, "src/base64.js"),
  "export function decodeBase64(text) {\n  return Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));\n}\n",
);

change("index.html", [["<title>Pen playground</title>", `<title>Pen playground</title>\n    <meta name="claude:search" content="${ABOUT}" />`]]);
change("src/renderer/reflected-room.js", [["brown_photostudio_02_2k.hdr", "brown_photostudio_02_2k.json"]]);
change("src/renderer/room-photo.js", [
  ["const HEADER_SIZE", 'import { decodeBase64 } from "../base64.js";\n\nconst HEADER_SIZE'],
  ["new Uint8Array(await response.arrayBuffer())", "decodeBase64((await response.json())[0].hdr)"],
]);
change("src/hand/pengpt/pen.js", [["see LICENSE in this folder", "see LICENSE.txt in this folder"], ["function npy(b)", "export function npy(b)"]]);
change("src/hand/pengpt/worker.js", [
  ['import { accelerate, npz, Pen } from "./pen.js";', 'import { decodeBase64 } from "../../base64.js";\nimport { accelerate, npy, Pen } from "./pen.js";'],
  ["./hand.npz", "./hand.json"],
  ["new Pen(await npz(await response.arrayBuffer()))", "new Pen(Object.fromEntries((await response.json()).map(({ name, npy: bytes }) => [name, npy(decodeBase64(bytes))])))"],
]);
