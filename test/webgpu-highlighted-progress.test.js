import test from "node:test";
import assert from "node:assert/strict";

import { HighlightedProgress } from "../src/webgpu/highlighted-progress.js";

function makeProgress(parts = {}) {
  const drawn = [];
  const progress = Object.assign(Object.create(HighlightedProgress.prototype), {
    note: { line: { from: -15, to: 15, y: 0 } }, done: 0, seconds: 0, finishing: null, stopped: false, writing: true,
    element: { style: { setProperty: (name, value) => drawn.push(Number(value)) } },
    moveInk() {}, show() {},
    stop() { this.stopped = true; this.onStop?.(); },
    ...parts,
  });

  return { progress, drawn };
}

test("the highlighter only goes forward, and does not reach the end before the ink is ready", () => {
  const { progress, drawn } = makeProgress();

  for (let frame = 0; frame < 1200; frame += 1) progress.frame(1 / 60);

  assert.ok(drawn.every((done, index) => index === 0 || done >= drawn[index - 1]));
  assert.ok(drawn.at(-1) > 0.9 && drawn.at(-1) < 1);
  assert.equal(progress.stopped, false);
});

test("the highlighter finishes its line once the ink is ready", async () => {
  const { progress, drawn } = makeProgress();

  progress.frame(0.3);
  const finished = progress.finish();

  for (let frame = 0; frame < 600 && !progress.stopped; frame += 1) progress.frame(1 / 60);

  await finished;
  assert.equal(drawn.at(-1), 1);
  // Slow enough to be seen, even when the ink was ready at once.
  assert.ok(progress.seconds >= 1.9 && progress.seconds < 2.2, `took ${progress.seconds} s`);
  assert.equal(progress.stopped, true);
});

test("a highlighter that has been going for a while finishes without waiting again", async () => {
  const { progress } = makeProgress();

  for (let frame = 0; frame < 300; frame += 1) progress.frame(1 / 60);

  const before = progress.seconds;
  const finished = progress.finish();

  for (let frame = 0; frame < 600 && !progress.stopped; frame += 1) progress.frame(1 / 60);

  await finished;
  assert.ok(progress.seconds - before < 0.6);
});

test("a highlighter that never started does not hold anything up", async () => {
  const { progress, drawn } = makeProgress({ writing: false });

  await progress.finish();
  assert.equal(progress.stopped, true);
  assert.deepEqual(drawn, []);
});
