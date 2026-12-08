// Measures the letter height and slant of PenGPT's hands, for the table in src/hand/learned-hands.js, and the gap between our own words.
//
//     node measure-hands.js sam f9zyt …

import { readFileSync } from "node:fs";
import { layOutHandwriting, listWords } from "../src/hand/handwriting.js";
import { accelerate, npz, Pen, spans } from "../src/hand/pengpt/pen.js";
import { DEFAULT_SETTINGS } from "../src/playground/settings.js";

const SHORT_LETTERS = "summer once never sour cream woman concern ear raccoon";
const SAMPLE = "The ink is still wet where the pen slowed down. Thank you for everything, it was lovely to see you";
const STEEPEST_DEGREES = 50;

function findMedian(values) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
}

async function write(pen, text, hand) {
  const words = [];

  for await (const points of pen.write(text, hand)) {
    words.push(spans(points).map(([from, to]) => points.subarray(from * 3, to * 3)));
  }

  return words;
}

function measureHeight(words) {
  const heights = [];
  const bottoms = [];

  for (const strokes of words) {
    const ys = strokes.flatMap((stroke) => [...stroke].filter((_, index) => index % 3 === 1)).sort((a, b) => a - b);

    bottoms.push(ys[Math.floor(ys.length * 0.97)]);
    heights.push(ys[Math.floor(ys.length * 0.97)] - ys[Math.floor(ys.length * 0.03)]);
  }

  return { height: findMedian(heights), bottom: findMedian(bottoms) };
}

/** Degrees from upright, half the steep line leaning less and half more. */
function measureSlant(words) {
  const steps = [];
  let total = 0;

  for (const stroke of words.flat()) {
    for (let index = 3; index < stroke.length; index += 3) {
      const x = stroke[index] - stroke[index - 3];
      const y = stroke[index - 2 + 3] - stroke[index - 2];
      const angle = (Math.atan2(y > 0 ? -x : x, Math.abs(y)) * 180) / Math.PI;

      if (Math.abs(angle) < STEEPEST_DEGREES) {
        steps.push({ angle, length: Math.hypot(x, y) });
        total += Math.hypot(x, y);
      }
    }
  }

  steps.sort((a, b) => a.angle - b.angle);
  let passed = 0;

  for (const { angle, length } of steps) {
    passed += length;

    if (passed > total / 2) {
      return angle;
    }
  }

  return 0;
}

function measureOwnWordGap() {
  const settings = { ...DEFAULT_SETTINGS, variation: 0, slant: 0, letterSize: 1 };
  const paths = layOutHandwriting(SAMPLE, settings, { width: 300, height: 200 }, 1);
  const edges = listWords(paths).map((word) => {
    const xs = paths.filter((path) => path.word === word).flatMap((path) => [...path.xs]);

    return { left: Math.min(...xs), right: Math.max(...xs) };
  });
  const gaps = [];

  for (let index = 1; index < edges.length; index += 1) {
    gaps.push(edges[index].left - edges[index - 1].right);
  }

  return findMedian(gaps);
}

const file = readFileSync(new URL("../src/hand/pengpt/hand.npz", import.meta.url));
const pen = await accelerate(new Pen(await npz(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))));

console.log(`our gap between words ${measureOwnWordGap().toFixed(2)} letter heights`);

for (const hand of process.argv.slice(2)) {
  const { height, bottom } = measureHeight(await write(pen, SHORT_LETTERS, hand));
  const slant = measureSlant(await write(pen, SAMPLE, hand));

  console.log(`${hand} height ${height.toFixed(3)} bottom ${bottom.toFixed(3)} slant ${slant.toFixed(1)}`);
}
