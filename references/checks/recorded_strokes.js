// Runs our pen along curves read from standard input, in millimetres. Writes time-stamped strokes for recorded_strokes.py and stylus_speed.py.

import { readFileSync } from "node:fs";
import { SAMPLES_PER_SECOND, performPaths } from "../../src/hand/pen-motion.js";
import { createPenPath } from "../../src/hand/pen-path.js";
import { DEFAULT_SETTINGS } from "../../src/playground/settings.js";

const PAGE = { width: 400, height: 400 };

function perform({ points, looseness, seed, settings = {} }) {
  const path = createPenPath(points.map(([x, y]) => ({ x, y })), { pressureSeed: seed, detail: 5, isDrawing: true });
  const { x, y, height, pressure } = performPaths([path], { ...DEFAULT_SETTINGS, ...settings, drawingLooseness: looseness }, PAGE, seed);
  const samples = [];

  for (let index = 0; index < x.length; index += 1) {
    if (height[index] === 0) {
      samples.push([index / SAMPLES_PER_SECOND, x[index], y[index], pressure[index]]);
    }
  }

  return samples;
}

process.stdout.write(JSON.stringify(JSON.parse(readFileSync(0, "utf8")).map(perform)));
