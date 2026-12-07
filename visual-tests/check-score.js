// Checks that the fitting score ignores a scanner's sharpening, and shows how well two parts of one real page score.
// Usage in the page: (await import("/visual-tests/check-score.js")).checkScore(["film-r119", "film-r125"]), with names from rounds/.

import { PAPERS, compare, measure, readPicture, soften } from "./fit-to-scan.js";

// Spread in pixels and amount. Anything stronger leaves a wider or brighter outline than the scans have.
const MILD_SHARPENING = [
  [0.6, 1],
  [0.8, 1],
  [1.2, 0.3],
  [1.5, 0.3],
];

function sharpen(picture, spread, amount) {
  const { pixels: softened } = soften(picture, spread);
  const pixels = picture.pixels.map((value, index) => Math.min(1, Math.max(0, value + amount * (value - softened[index]))));

  return { ...picture, pixels };
}

function cut({ pixels, width, height }, left, top, partWidth, partHeight) {
  const part = new Float32Array(partWidth * partHeight * 3);

  for (let row = 0; row < partHeight; row += 1) {
    const start = ((top + row) * width + left) * 3;
    part.set(pixels.subarray(start, start + partWidth * 3), row * partWidth * 3);
  }

  return { pixels: part, width: partWidth, height: partHeight };
}

export async function checkScore(rounds) {
  const report = [];

  for (const paper of PAPERS) {
    const scan = await readPicture(`targets/${paper}.png`);
    const wanted = measure(scan);
    const { width, height } = scan;
    const halfWidth = width >> 1;
    const halfHeight = height >> 1;

    const entry = {
      paper,
      leftAndRight: compare(measure(cut(scan, 0, 0, halfWidth, height)), measure(cut(scan, halfWidth, 0, halfWidth, height))),
      topAndBottom: compare(measure(cut(scan, 0, 0, width, halfHeight)), measure(cut(scan, 0, halfHeight, width, halfHeight))),
    };

    for (const round of rounds) {
      const picture = await readPicture(`rounds/${round}/${paper}.jpg`);
      const sharpened = MILD_SHARPENING.map(([spread, amount]) => compare(measure(sharpen(picture, spread, amount)), wanted));

      entry[round] = { score: compare(measure(picture), wanted), sharpened };
    }

    report.push(entry);
  }

  return report;
}
