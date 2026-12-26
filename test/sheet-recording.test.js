import test from "node:test";
import assert from "node:assert/strict";

import { performPaths } from "../src/hand/pen-motion.js";
import { createPenPath } from "../src/hand/pen-path.js";
import { DEFAULT_SETTINGS } from "../src/playground/settings.js";
import { QUALITY_LEVELS } from "../src/presets/quality-levels.js";
import { markFromPenStroke } from "../src/renderer/svg/pen-mark.js";
import { InkPace } from "../src/simulation/ink-pace.js";
import { SheetRecording, countSteps, joinSteps, replaySheet } from "../src/simulation/sheet-recording.js";

const TIP = { across: 1, along: 1, angle: 0 };

function touch(recording, x) {
  recording.addTouch(x, 0, TIP, 0.01, 0.5);
  recording.step(1 / 60, { spread: 1 }, {});
}

/** Where every touch was, in the order they were made. */
function listTouches(events) {
  return events.filter(({ kind }) => kind === "touches").flatMap(({ numbers, each }) => [...numbers].filter((_, index) => index % each === 0));
}

test("undo takes the recording back with the ink, and redo brings the rest again", () => {
  const recording = new SheetRecording();

  touch(recording, 1);

  const before = recording.mark();

  touch(recording, 2);

  const after = recording.mark();

  recording.resume(before);
  assert.deepEqual(listTouches(recording.events), [1]);
  touch(recording, 3);
  assert.deepEqual(listTouches(recording.events), [1, 3], "a finer export gets the strokes from before and after the undo");
  assert.equal(recording.complete, true);

  recording.resume(after);
  assert.deepEqual(listTouches(recording.events), [1, 2]);
  recording.resume(before);
  assert.deepEqual(listTouches(recording.events), [1]);
});

test("time that passes after a mark does not change what was marked", () => {
  const recording = new SheetRecording();

  recording.wait(1, {}, {});

  const mark = recording.mark();

  recording.wait(5, {}, {});
  recording.resume(mark);
  assert.equal(recording.events.reduce((total, { seconds }) => total + seconds, 0), 1);
});

test("ink that comes back lies on the paper that is in use now", () => {
  const recording = new SheetRecording();

  recording.changePaper({ paperColor: "white" });
  touch(recording, 1);

  const mark = recording.mark();

  recording.changePaper({ paperColor: "blue" });
  recording.resume(mark);
  assert.equal(recording.events.findLast(({ kind }) => kind === "paper").settings.paperColor, "blue");
});

test("ink that comes back without a recording is not said to have a whole one", () => {
  const recording = new SheetRecording();

  recording.resume(undefined);
  touch(recording, 1);
  assert.equal(recording.complete, false);
});

test("water and wind are made again too", async () => {
  const recording = new SheetRecording(), calls = [];

  recording.addWater({ mode: "water", amount: 1 });
  recording.addBlow({ strength: 2 });
  recording.step(1 / 60, {}, {});

  const simulation = {
    gl: {},
    applyWetStroke: ({ amount }) => calls.push(`water ${amount}`),
    setBlow: ({ strength }) => calls.push(`blow ${strength}`),
    advance: () => calls.push("step"),
  };

  await replaySheet(simulation, recording.take(), QUALITY_LEVELS.low, () => {});
  assert.deepEqual(calls, ["water 1", "blow 2", "step"]);
});

test("a long recording is made again in fewer steps, with every touch and all of its time", () => {
  const recording = new SheetRecording();

  for (let x = 0; x < 100; x += 1) {
    touch(recording, x);
  }

  recording.keepInk({}, {}, {});
  touch(recording, 100);

  const joined = joinSteps(recording.events, 20);
  const seconds = joined.reduce((total, event) => total + (event.seconds ?? 0), 0);

  assert.ok(joined.filter(({ kind }) => kind === "step").length <= 21);
  assert.deepEqual(listTouches(joined), listTouches(recording.events));
  assert.ok(Math.abs(seconds - 101 / 60) < 1e-9);
  assert.equal(joined[joined.findIndex(({ kind }) => kind === "keep") - 1].kind, "step", "the ink of one pen is down before the next takes over");
  assert.equal(joinSteps(recording.events, 1000), recording.events, "a short one stays exact");
});

test("steps in which graphite or a finger rubs the sheet are never joined, and the drying after them is", () => {
  for (const delivery of [{ lead: {} }, { wax: {} }, { smears: 1 }, { rubsOut: 1 }]) {
    const recording = new SheetRecording();

    for (let step = 0; step < 200; step += 1) {
      if (step < 40) {
        recording.addTouch(step, 0, { across: 1, along: 1, angle: 0 }, 0.01, 1);
      }

      recording.step(1 / 60, {}, delivery);
    }

    const joined = joinSteps(recording.events, 20);
    const rubbed = joined.filter((event, index) => event.kind === "step" && joined[index - 1]?.kind === "touches");
    const seconds = joined.reduce((total, event) => total + (event.seconds ?? 0), 0);

    assert.equal(rubbed.length, 40);
    assert.ok(rubbed.every((event) => event.seconds === 1 / 60));
    assert.ok(joined.filter(({ kind }) => kind === "step").length < 60);
    assert.deepEqual(listTouches(joined), listTouches(recording.events));
    assert.ok(Math.abs(seconds - 200 / 60) < 1e-9);
  }
});

test("ink takes the same steps on a screen of any speed", () => {
  for (const [name, quality] of Object.entries(QUALITY_LEVELS)) {
    for (const rate of [60, 90, 120, 144, 165, 240]) {
      const pace = new InkPace();
      let steps = 0;
      let seconds = 0;

      for (let frame = 0; frame < rate * 10; frame += 1) {
        const due = pace.take(quality, 1 / rate);

        seconds += due;
        steps += due > 0 ? countSteps(quality, due) : 0;
      }

      assert.ok(Math.abs(steps / 10 / (quality.steps * 60) - 1) < 0.02, `${name} at ${rate} Hz took ${steps / 10} steps a second`);
      assert.ok(Math.abs(seconds - 10) < 0.02, "and no time is lost");
    }
  }
});

test("a slow computer gets longer steps instead of ever more of them", () => {
  assert.equal(countSteps(QUALITY_LEVELS.high, 1 / 60), 6);
  assert.equal(countSteps(QUALITY_LEVELS.high, 1 / 20), 12);
  assert.equal(countSteps(QUALITY_LEVELS.high, 1), 24);
});

test("touches that cannot wait get a step at once", () => {
  assert.equal(new InkPace().take(QUALITY_LEVELS.low, 0), 0);
  assert.ok(new InkPace().take(QUALITY_LEVELS.low, 0, { now: true }) > 0);
});

test("a very long line can be planned again, and drawn by the SVG renderer", () => {
  const points = Array.from({ length: 12000 }, (_, index) => ({ x: Math.sin(index / 9) * 20, y: Math.cos(index / 11) * 20 }));
  const path = createPenPath(points, { detail: 5 });

  assert.ok(path.length > 10000, "more than ten metres");
  assert.ok(performPaths([path], DEFAULT_SETTINGS, { width: 200, height: 100 }, 7).duration > 10);

  const stroke = {
    kind: "stroke",
    ink: "#000000",
    surface: "#ffffff",
    duration: 400,
    index: 0,
    points: Array.from({ length: 200000 }, (_, index) => ({ x: Math.sin(index / 900) * 20, y: Math.cos(index / 1100) * 20, t: index / 500, v: 10, p: 0.5, w: 0.5 })),
  };
  const mark = markFromPenStroke(stroke, { page: { width: 200, height: 100 }, view: { x: 0, y: 0, zoom: 1 }, width: 800, height: 400, dpr: 1 });

  assert.ok(mark.width > 100 && Number.isFinite(mark.height));
});

test("a sheet can go on from the middle of a recording, and stop on the way", async () => {
  const recording = new SheetRecording();

  recording.changePaper({ name: "first" });
  touch(recording, 1);
  recording.changePaper({ name: "second" });

  const from = recording.events.length;

  touch(recording, 2);

  const middle = recording.events.length;

  touch(recording, 3);

  const end = recording.events.length;
  const calls = [];
  const simulation = {
    gl: {},
    makePaper: ({ name }) => calls.push(name),
    addStamp: (x) => calls.push(x),
    advance: () => {},
  };

  await replaySheet(simulation, recording, { steps: 2 }, () => {}, {
    from,
    stops: [from, middle, middle, end],
    onReach: (count) => calls.push(`at ${count}`),
  });
  assert.deepEqual(calls, ["second", `at ${from}`, 2, `at ${middle}`, `at ${middle}`, 3, `at ${end}`]);
});
