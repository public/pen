import test from "node:test";
import assert from "node:assert/strict";

import { findExample, layOutExample } from "../src/hand/examples.js";

function measure(paths) {
  let length = 0;
  const box = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };

  for (const { xs, ys } of paths) {
    for (let index = 0; index < xs.length; index += 1) {
      assert.ok(Number.isFinite(xs[index]) && Number.isFinite(ys[index]));
      length += index === 0 ? 0 : Math.hypot(xs[index] - xs[index - 1], ys[index] - ys[index - 1]);
      box.left = Math.min(box.left, xs[index]);
      box.right = Math.max(box.right, xs[index]);
      box.bottom = Math.min(box.bottom, ys[index]);
      box.top = Math.max(box.top, ys[index]);
    }
  }

  return { length, ...box };
}

/** How often a line crosses itself. Only pieces that are near each other can. */
function countCrossings({ xs, ys }) {
  const STEP = 5;
  const SQUARE = 1;
  const squares = new Map();
  const side = (a, b, c) => (xs[b] - xs[a]) * (ys[c] - ys[a]) - (ys[b] - ys[a]) * (xs[c] - xs[a]);
  let crossings = 0;

  for (let from = 0; from + STEP < xs.length; from += STEP) {
    const to = from + STEP;
    const column = Math.floor(xs[from] / SQUARE);
    const row = Math.floor(ys[from] / SQUARE);

    for (let x = column - 1; x <= column + 1; x += 1) {
      for (let y = row - 1; y <= row + 1; y += 1) {
        for (const other of squares.get(`${x},${y}`) ?? []) {
          const end = other + STEP;

          if (from - other > STEP && side(from, to, other) * side(from, to, end) < 0 && side(other, end, from) * side(other, end, to) < 0) {
            crossings += 1;
          }
        }
      }
    }

    squares.set(`${column},${row}`, [...(squares.get(`${column},${row}`) ?? []), from]);
  }

  return crossings;
}

const PLOTTER_ART = ["flow-field", "harmonograph", "growing-line", "fracture", "hyphae", "breath-lines", "drifting-rings"];

test("plotter art fits the sheet, and is short enough to replay", () => {
  for (const id of PLOTTER_ART) {
    assert.equal(findExample(id).id, id);

    for (const seed of [1, 2, 3]) {
      const { length, left, right, bottom, top } = measure(layOutExample(id, seed));

      assert.ok(length > 1500 && length < 6500, `${id} ${seed} is ${Math.round(length)} mm long`);
      assert.ok(right - left <= 116 && top - bottom <= 80, `${id} ${seed} fits`);
      assert.ok(right - left > 60 && top - bottom > 55, `${id} ${seed} fills the sheet`);
    }
  }
});

test("a seed always gives the same drawing, and another seed another one", () => {
  for (const id of PLOTTER_ART) {
    assert.deepEqual(measure(layOutExample(id, 4)), measure(layOutExample(id, 4)));
    assert.notDeepEqual(measure(layOutExample(id, 4)), measure(layOutExample(id, 5)));
  }
});

test("the growing line is one closed line that never crosses itself", () => {
  for (const seed of [1, 2, 3, 4]) {
    const paths = layOutExample("growing-line", seed);
    const [line] = paths;

    assert.equal(paths.length, 1);
    assert.ok(Math.hypot(line.xs[0] - line.xs.at(-1), line.ys[0] - line.ys.at(-1)) < 0.01, "closed");
    assert.equal(countCrossings(line), 0, `seed ${seed}`);
  }
});

test("the flow field takes up each of its three inks once, as a plotter does", () => {
  for (const seed of [1, 2, 3]) {
    const inks = layOutExample("flow-field", seed).map(({ tool }) => tool.inkColor);
    const changes = inks.filter((ink, index) => ink !== inks[index - 1]);

    assert.equal(changes.length, 3);
    assert.equal(new Set(inks).size, 3);
  }
});
