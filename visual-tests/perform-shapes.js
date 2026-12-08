// Draws marks people make on a page with our pen, at several loosenesses. Reads and writes JSON for compare-shapes.py.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { loadFrom } from "./load-version.js";

const source = process.argv[2] ? pathToFileURL(`${resolve(process.argv[2])}/`) : new URL("../src/", import.meta.url);
const { DEFAULT_SETTINGS, createPenPath, performPaths } = await loadFrom(source, "pen-path", "pen-motion", "settings");

const PAGE = { width: 200, height: 150 };

function perform({ shape, looseness, fluency = DEFAULT_SETTINGS.drawingFluency, seed, mayStray }) {
  const paths = [];

  for (const [index, points] of shape.entries()) {
    const controlPoints = points.map(([x, y, corner]) => ({ x, y, corner: Boolean(corner) }));
    const detail = Math.max(...points.map(([x]) => x)) - Math.min(...points.map(([x]) => x));

    const path = createPenPath(controlPoints, { pressureSeed: index + 3, detail: Math.max(2, Math.min(8, detail / 3)), isDrawing: true });

    paths.push({ ...path, mayStray });
  }

  const { x, y, height } = performPaths(paths, { ...DEFAULT_SETTINGS, looseness, drawingLooseness: looseness, drawingFluency: fluency }, PAGE, seed);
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

  return strokes;
}

process.stdout.write(JSON.stringify(JSON.parse(readFileSync(0, "utf8")).map(perform)));
