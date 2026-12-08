// Moves our pen along PenGPT's words and along our own, for compare-letters.py. Reads and writes JSON.

import { readFileSync } from "node:fs";
import { layOutHandwriting, listWords } from "../src/hand/handwriting.js";
import { performPaths } from "../src/hand/pen-motion.js";
import { createPenPath } from "../src/hand/pen-path.js";
import { createRandom, hashText } from "../src/random.js";
import { DEFAULT_SETTINGS } from "../src/playground/settings.js";

const PAGE = { width: 300, height: 200 };

function measureAcross(paths) {
  let left = Infinity;
  let right = -Infinity;

  for (const path of paths) {
    for (const x of path.xs) {
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }

  return { left, right };
}

function listPathsByWord(paths) {
  const words = [];

  for (const word of listWords(paths)) {
    words.push(paths.filter((path) => path.word === word));
  }

  return words;
}

function measureWordGap(paths) {
  const words = listPathsByWord(paths);
  const gaps = [];

  for (let index = 1; index < words.length; index += 1) {
    if (words[index][0].word.line === words[index - 1][0].word.line) {
      gaps.push(measureAcross(words[index]).left - measureAcross(words[index - 1]).right);
    }
  }

  return gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
}

/** Places PenGPT's words on lines like ours, with the same uneven gaps and sloping lines. */
function placeWords({ text, words, xHeight }, settings, gap, seed) {
  const random = createRandom(seed + 7);
  const paths = [];
  let wordIndex = 0;

  for (const [lineIndex, line] of text.split("\n").entries()) {
    const slope = random.normal() * 0.008 * settings.variation;
    const baseline = -lineIndex * xHeight * settings.lineSpacing;
    let penX = random.normal() * 0.6 * settings.variation;

    for (const word of line.split(" ")) {
      const strokes = words[wordIndex];
      const xs = strokes.flat().map(([x]) => x);
      const left = Math.min(...xs);

      for (const [strokeIndex, stroke] of strokes.entries()) {
        const points = [];

        for (const [x, y] of stroke) {
          points.push({ x: penX + x - left, y: baseline + y + (penX + x - left) * slope });
        }

        paths.push(
          createPenPath(points.length > 1 ? points : [points[0], { x: points[0].x + 0.05, y: points[0].y }], {
            pressureSeed: hashText(`${word}:${strokeIndex}`),
            detail: xHeight,
          }),
        );
      }

      penX += Math.max(...xs) - left + gap * (1 + random.normal() * 0.12 * settings.variation);
      wordIndex += 1;
    }
  }

  return paths;
}

/** Pen-down lines, moved so that both sides start in the same corner. */
function perform(paths, settings, seed) {
  const { x, y, height } = performPaths(paths, settings, PAGE, seed);
  const strokes = [];
  let stroke = [];

  for (let index = 0; index < x.length; index += 1) {
    if (height[index] === 0) {
      stroke.push([x[index], y[index]]);
    } else if (stroke.length > 0) {
      strokes.push(stroke);
      stroke = [];
    }
  }

  const points = strokes.flat();
  const left = points.reduce((least, point) => Math.min(least, point[0]), Infinity);
  const top = points.reduce((most, point) => Math.max(most, point[1]), -Infinity);

  return strokes.map((line) => line.map(([pointX, pointY]) => [pointX - left, pointY - top]));
}

const answers = [];

for (const [index, request] of JSON.parse(readFileSync(0, "utf8")).entries()) {
  const seed = 41 + index;
  const settings = { ...DEFAULT_SETTINGS, letterSize: request.xHeight, slant: request.slant, text: request.text };
  const ours = layOutHandwriting(request.text, settings, PAGE, seed);

  answers.push({
    ours: perform(ours, settings, seed),
    pengpt: perform(placeWords(request, settings, measureWordGap(ours), seed), settings, seed),
  });
}

process.stdout.write(JSON.stringify(answers));
