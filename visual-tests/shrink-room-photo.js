/**
 * Makes the small room photo that the page loads from a full panorama.
 * The page reflects the window in detail but only the broad tone of the rest, so everything outside the window becomes flat blocks.
 *
 * node visual-tests/shrink-room-photo.js <panorama.hdr, 2048 wide> <small.hdr>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { STUDIO_PHOTO } from "../src/renderer/reflected-room.js";
import { decodeRoomPhoto, separateWindow } from "../src/renderer/room-photo.js";

const WIDTH = 1024;
const BLOCK = 16;
const LONGEST_RUN = 127;
const LONGEST_COPY = 128;

/** Averages squares of `size` pixels. */
function shrink({ width, height, pixels }, size) {
  const small = { width: width / size, height: height / size, pixels: new Float32Array((width * height * 4) / size ** 2) };

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const target = (Math.floor(y / size) * small.width + Math.floor(x / size)) * 4;

      for (let channel = 0; channel < 4; channel += 1) {
        small.pixels[target + channel] += pixels[(y * width + x) * 4 + channel] / size ** 2;
      }
    }
  }

  return small;
}

function flattenOutsideWindow(photo, { left, right, top, bottom }) {
  const { width, height, pixels } = photo;
  const blocks = shrink(photo, BLOCK);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const column = Math.floor(x / BLOCK);
      const row = Math.floor(y / BLOCK);
      const besideWindow = (column + 1) * BLOCK > left * width && column * BLOCK < right * width;
      const levelWithWindow = (row + 1) * BLOCK > top * height && row * BLOCK < bottom * height;

      if (!besideWindow || !levelWithWindow) {
        const start = (row * blocks.width + column) * 4;

        pixels.set(blocks.pixels.subarray(start, start + 4), (y * width + x) * 4);
      }
    }
  }
}

/** Radiance's run-length packing: a count above 128 repeats the next byte, a smaller one copies that many bytes. */
function packRow(values) {
  const packed = [];
  let copied = [];

  function writeCopied() {
    if (copied.length) {
      packed.push(copied.length, ...copied);
      copied = [];
    }
  }

  for (let start = 0; start < values.length; ) {
    let length = 1;

    while (length < LONGEST_RUN && values[start + length] === values[start]) {
      length += 1;
    }

    if (length > 2) {
      writeCopied();
      packed.push(128 + length, values[start]);
      start += length;
    } else {
      copied.push(values[start]);
      start += 1;

      if (copied.length === LONGEST_COPY) {
        writeCopied();
      }
    }
  }

  writeCopied();

  return packed;
}

function encode({ width, height, pixels }) {
  const parts = [Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`, "latin1")];

  for (let y = 0; y < height; y += 1) {
    const channels = Array.from({ length: 4 }, () => new Uint8Array(width));

    for (let x = 0; x < width; x += 1) {
      const color = pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 3);
      const brightest = Math.max(...color);

      if (brightest > 1e-32) {
        let exponent = Math.floor(Math.log2(brightest)) + 1;

        // Rounding up may need one more step of range.
        if (Math.round(brightest * 2 ** (8 - exponent)) > 255) {
          exponent += 1;
        }

        for (let channel = 0; channel < 3; channel += 1) {
          channels[channel][x] = Math.round(color[channel] * 2 ** (8 - exponent));
        }

        channels[3][x] = exponent + 128;
      }
    }

    parts.push(Buffer.from([2, 2, width >> 8, width & 255, ...channels.flatMap(packRow)]));
  }

  return Buffer.concat(parts);
}

const [from, to] = process.argv.slice(2);
const full = decodeRoomPhoto(readFileSync(from));
const small = shrink(full, full.width / WIDTH);

flattenOutsideWindow(small, STUDIO_PHOTO.window);

const bytes = encode(small);

writeFileSync(to, bytes);
console.log(`${Math.round(bytes.length / 1000)} kB`);

// The light from the window and the room, which should hardly change.
for (const photo of [full, decodeRoomPhoto(bytes)]) {
  console.log(JSON.stringify(separateWindow(photo, STUDIO_PHOTO.window), (key, value) => (typeof value === "number" ? Number(value.toFixed(4)) : value)));
}
