import test from "node:test";
import assert from "node:assert/strict";

import { layOutExample } from "../src/hand/examples.js";
import { layOutHandwriting, listWords } from "../src/hand/handwriting.js";
import { layOutHighlights } from "../src/hand/highlight-sweeps.js";
import { SAMPLES_PER_SECOND, joinPerformances, performPaths } from "../src/hand/pen-motion.js";
import { nextView } from "../src/playground/follow-camera.js";
import { nextView as firstView } from "./fixtures/follow-camera-first.js";
import { Playground } from "../src/playground/main.js";
import { DEFAULT_SETTINGS, loadSettings } from "../src/playground/settings.js";
import { chooseSettings } from "../src/playground/settings-link.js";
import { updateOlderView } from "../src/playground/views.js";

/* The follow camera is judged against the camera it replaced and against its own first version, at the two
   zooms whose fixed views it takes over. All three are stepped at 60 Hz over a real planned performance.
   Speed and acceleration are in screen fractions (view widths or heights a second), so the same numbers
   mean the same at every zoom; what a browser alone can confirm is how the motion looks, these are the
   decisions behind it. The first version is kept, unchanged, in ./fixtures/follow-camera-first.js. */

const PAGE = { width: 132, height: 95 };
const FRAME = 1 / 60;
const ZOOMS = [3.4, 9];
const SETTINGS = { ...DEFAULT_SETTINGS };

function textPerformance() {
  const paths = layOutHandwriting(SETTINGS.text, SETTINGS, PAGE, 7);
  const sweeps = layOutHighlights(listWords(paths), SETTINGS, 7);
  const writing = performPaths(paths, SETTINGS, PAGE, 7, { calligraphic: false });
  const steady = { ...SETTINGS, pace: SETTINGS.pace * 0.6, pressureVariation: 0, looseness: 0 };

  return joinPerformances(writing, performPaths(sweeps, steady, PAGE, 8));
}

function examplePerformance(name) {
  return performPaths(layOutExample(name, 7), SETTINGS, PAGE, 7);
}

/** A plan made of straight strokes and lifts, so a test can say exactly when the pen is where. */
function straightPlan(segments) {
  const samples = segments.reduce((total, segment) => total + Math.round(segment.seconds * SAMPLES_PER_SECOND), 0);
  const x = new Float64Array(samples);
  const y = new Float64Array(samples);
  const height = new Float64Array(samples);
  let at = 0;

  for (const segment of segments) {
    const count = Math.round(segment.seconds * SAMPLES_PER_SECOND);

    for (let index = 0; index < count; index += 1) {
      const share = count > 1 ? index / (count - 1) : 1;

      x[at] = segment.from.x + (segment.to.x - segment.from.x) * share;
      y[at] = segment.from.y + (segment.to.y - segment.from.y) * share;
      height[at] = segment.down ? 0 : 4;
      at += 1;
    }
  }

  return { x, y, height, duration: samples / SAMPLES_PER_SECOND };
}

function sampleAt(performance, time) {
  const { x, y, height } = performance;
  const position = Math.min(x.length - 1.001, Math.max(0, time * SAMPLES_PER_SECOND));
  const index = Math.floor(position);
  const fraction = position - index;

  return {
    x: x[index] + (x[index + 1] - x[index]) * fraction,
    y: y[index] + (y[index + 1] - y[index]) * fraction,
    height: height[index] + (height[index + 1] - height[index]) * fraction,
  };
}

function limitView(view, zoom) {
  const reachX = (PAGE.width / 2) * (1 - 1 / zoom);
  const reachY = (PAGE.height / 2) * (1 - 1 / zoom);

  return {
    x: Math.max(-reachX, Math.min(reachX, view.x)),
    y: Math.max(-reachY, Math.min(reachY, view.y)),
  };
}

/** The camera as it was: a 0.55 s pull towards the raw tip whenever it follows. */
function oldMove(shown, tip, zoom, seconds) {
  const goal = limitView(tip, zoom);
  const pull = 1 - Math.exp(-seconds / 0.55);
  const quick = 1 - Math.exp(-seconds / 0.1);

  shown.x += (goal.x - shown.x) * pull;
  shown.y += (goal.y - shown.y) * pull;
  shown.zoom *= Math.pow(zoom / shown.zoom, quick);
}

function percentile(sorted, share) {
  const at = (sorted.length - 1) * share;
  const low = Math.floor(at);
  const high = Math.min(sorted.length - 1, low + 1);

  return sorted[low] + (sorted[high] - sorted[low]) * (at - low);
}

/**
 * Follows a performance and measures the view's motion and what the pen saw. `which` is "old" (the camera
 * before), "first" (the first follow camera) or "new" (this one).
 */
function follow(performance, zoom, which, seconds = performance.duration) {
  let view = which === "old" ? { x: 0, y: 0, zoom } : { x: 0, y: 0, zoom, vx: 0, vy: 0, targetVx: 0, targetVy: 0 };
  let time = 0;
  let down = 0;
  let outside70 = 0;
  let outside90 = 0;
  let previous = { x: 0, y: 0 };
  let previousVelocity = { x: 0, y: 0 };
  let largestAcceleration = 0;
  const speeds = [];

  while (time < seconds) {
    const pen = sampleAt(performance, time);

    if (which === "old") {
      oldMove(view, pen, zoom, FRAME);
    } else if (which === "first") {
      view = firstView(view, performance, time, PAGE, zoom, FRAME);
    } else {
      view = nextView(view, performance, time, PAGE, zoom, FRAME);
    }

    const width = PAGE.width / view.zoom;
    const height = PAGE.height / view.zoom;
    const velocity = { x: (view.x - previous.x) / FRAME, y: (view.y - previous.y) / FRAME };
    const speed = Math.hypot(velocity.x / width, velocity.y / height);

    speeds.push(speed);
    largestAcceleration = Math.max(
      largestAcceleration,
      Math.hypot((velocity.x - previousVelocity.x) / FRAME / width, (velocity.y - previousVelocity.y) / FRAME / height),
    );

    if (pen.height === 0) {
      down += 1;

      const screenX = ((pen.x - view.x) * view.zoom) / PAGE.width;
      const screenY = ((pen.y - view.y) * view.zoom) / PAGE.height;

      if (Math.abs(screenX) > 0.35 || Math.abs(screenY) > 0.35) {
        outside70 += 1;
      }

      if (Math.abs(screenX) > 0.45 || Math.abs(screenY) > 0.45) {
        outside90 += 1;
      }
    }

    previous = { x: view.x, y: view.y };
    previousVelocity = velocity;
    time += FRAME;
  }

  speeds.sort((one, other) => one - other);

  return {
    outside70: outside70 / down,
    outside90: outside90 / down,
    p50: percentile(speeds, 0.5),
    p90: percentile(speeds, 0.9),
    p99: percentile(speeds, 0.99),
    max: speeds[speeds.length - 1],
    acceleration: largestAcceleration,
    over2: speeds.filter((speed) => speed > 2).length / speeds.length,
  };
}

const PERCENT = (share) => `${(share * 100).toFixed(1)}%`;

function report(rows) {
  console.log("| case | camera | outside 70% | outside 90% | p50 | p90 | p99 | max | frames over 2 | accel max |");
  console.log("|---|---|---|---|---|---|---|---|---|---|");

  for (const { name, zoom, which, result } of rows) {
    console.log(
      `| ${name} z${zoom} | ${which} | ${PERCENT(result.outside70)} | ${PERCENT(result.outside90)} | ` +
        `${result.p50.toFixed(2)} | ${result.p90.toFixed(2)} | ${result.p99.toFixed(2)} | ${result.max.toFixed(2)} | ` +
        `${PERCENT(result.over2)} | ${result.acceleration.toFixed(1)} |`,
    );
  }
}

const PERFORMANCES = {
  sentence: textPerformance(),
  fern: examplePerformance("fern"),
  sprig: examplePerformance("sprig"),
};

/** What coverage each case is allowed to cost, at each zoom, for a camera that never whips. */
const COVERAGE = {
  sentence: { 3.4: { outside70: 0.16, outside90: 0.12 }, 9: { outside70: 0.58, outside90: 0.51 } },
  fern: { 3.4: { outside70: 0.04, outside90: 0.03 }, 9: { outside70: 0.63, outside90: 0.44 } },
  sprig: { 3.4: { outside70: 0.2, outside90: 0.1 }, 9: { outside70: 0.74, outside90: 0.64 } },
};

test("the camera is calm, and reports what its calm costs, at both fixed zooms", () => {
  const rows = [];
  const measured = {};

  for (const [name, performance] of Object.entries(PERFORMANCES)) {
    for (const zoom of ZOOMS) {
      for (const which of ["old", "first", "new"]) {
        const result = follow(performance, zoom, which);

        rows.push({ name, zoom, which, result });
        measured[`${name} ${zoom} ${which}`] = result;
      }

      const before = measured[`${name} ${zoom} old`];
      const first = measured[`${name} ${zoom} first`];
      const after = measured[`${name} ${zoom} new`];
      const allowed = COVERAGE[name][zoom];

      assert.ok(after.max <= 1.51, `${name} z${zoom}: ${after.max} widths/s`);
      assert.ok(after.acceleration <= 6.01, `${name} z${zoom}: ${after.acceleration} widths/s²`);
      assert.ok(after.max < first.max, `${name} z${zoom}: ${after.max} against the first version's ${first.max}`);
      assert.ok(after.max < before.max, `${name} z${zoom}: ${after.max} against the old camera's ${before.max}`);
      assert.ok(after.acceleration < first.acceleration, `${name} z${zoom}: acceleration ${after.acceleration}`);
      assert.ok(after.p99 <= 1.51, `${name} z${zoom}: p99 ${after.p99}`);
      assert.ok(after.over2 === 0, `${name} z${zoom}: ${PERCENT(after.over2)} of frames over 2 widths/s`);
      assert.ok(after.outside70 <= allowed.outside70, `${name} z${zoom}: ${PERCENT(after.outside70)} outside 70%`);
      assert.ok(after.outside90 <= allowed.outside90, `${name} z${zoom}: ${PERCENT(after.outside90)} outside 90%`);
    }
  }

  // The first 12 s of the default sentence is the window the browser measurement in the report used.
  for (const zoom of ZOOMS) {
    for (const which of ["old", "first", "new"]) {
      rows.push({ name: "sentence (12 s)", zoom, which, result: follow(PERFORMANCES.sentence, zoom, which, 12) });
    }
  }

  report(rows);
});

test("a small stroke inside the dead zone does not move the view at all", () => {
  for (const zoom of ZOOMS) {
    // A tenth of the view of writing on the middle of the sheet, then stillness.
    const length = (PAGE.width / zoom) * 0.1;
    const performance = straightPlan([
      { from: { x: 0, y: 0 }, to: { x: length, y: 0 }, seconds: 1, down: true },
      { from: { x: length, y: 0 }, to: { x: length, y: 0 }, seconds: 1, down: true },
    ]);
    let view = { x: 0, y: 0, zoom, vx: 0, vy: 0, targetVx: 0, targetVy: 0 };
    const positions = [];
    let fastest = 0;

    for (let time = 0; time < performance.duration; time += FRAME) {
      view = nextView(view, performance, time, PAGE, zoom, FRAME);
      positions.push([view.x, view.y]);
      fastest = Math.max(fastest, Math.hypot(view.vx / (PAGE.width / zoom), view.vy / (PAGE.height / zoom)));
    }

    assert.deepEqual(positions, positions.map(() => [0, 0]), `zoom ${zoom}: a small stroke moved the view`);
    assert.ok(fastest < 0.05, `zoom ${zoom}: the view reached ${fastest} widths/s`);
  }
});

test("the view eases into and out of a long move instead of starting or stopping abruptly", () => {
  const performance = straightPlan([
    { from: { x: -40, y: 15 }, to: { x: -35, y: 15 }, seconds: 1.5, down: true },
    { from: { x: -35, y: 15 }, to: { x: 35, y: -15 }, seconds: 1.5, down: false },
    { from: { x: 35, y: -15 }, to: { x: 40, y: -15 }, seconds: 1.5, down: true },
    { from: { x: 40, y: -15 }, to: { x: 40, y: -15 }, seconds: 2, down: true },
  ]);

  for (const zoom of ZOOMS) {
    const width = PAGE.width / zoom;
    const height = PAGE.height / zoom;
    let view = { x: 0, y: 0, zoom, vx: 0, vy: 0, targetVx: 0, targetVy: 0 };
    let previous = { x: 0, y: 0 };
    let previousSpeed = { x: 0, y: 0 };
    let largestAcceleration = 0;
    const speeds = [];

    for (let time = 0; time < performance.duration; time += FRAME) {
      view = nextView(view, performance, time, PAGE, zoom, FRAME);
      const speed = { x: (view.x - previous.x) / FRAME / width, y: (view.y - previous.y) / FRAME / height };

      speeds.push(Math.hypot(speed.x, speed.y));
      largestAcceleration = Math.max(largestAcceleration, Math.hypot(speed.x - previousSpeed.x, speed.y - previousSpeed.y) / FRAME);
      previous = { x: view.x, y: view.y };
      previousSpeed = speed;
    }

    const fastest = Math.max(...speeds);
    const firstFast = speeds.findIndex((speed) => speed > 0.5);
    const moving = speeds.filter((speed) => speed > 0.05).length;

    assert.ok(fastest <= 1.51, `zoom ${zoom}: ${fastest} widths/s`);
    assert.ok(largestAcceleration <= 6.01, `zoom ${zoom}: ${largestAcceleration} widths/s²`);
    // It starts from rest a frame at a time and comes back to rest, over many frames rather than in one.
    assert.ok(speeds[0] <= 6 * FRAME + 1e-9, `zoom ${zoom}: the first frame was already at ${speeds[0]} widths/s`);
    assert.ok(speeds[4] > speeds[0] * 2, `zoom ${zoom}: the speed did not build up (${speeds.slice(0, 5).join(", ")})`);
    assert.ok(firstFast >= 4, `zoom ${zoom}: it was at 0.5 widths/s by frame ${firstFast}`);
    assert.ok(moving > 30, `zoom ${zoom}: the move lasted ${moving} frames`);
    assert.ok(speeds[speeds.length - 1] < 0.01, `zoom ${zoom}: the view was still moving at ${speeds[speeds.length - 1]}`);
  }
});

test("the aim looks along the plan, so it moves towards the next line while the pen is still writing", () => {
  // A short word, a long lift, and another word across the sheet: a calm camera must leave early.
  const lift = 2;
  const landing = 40;
  const performance = straightPlan([
    { from: { x: 0, y: 0 }, to: { x: 8, y: 0 }, seconds: 1.5, down: true },
    { from: { x: 8, y: 0 }, to: { x: landing, y: 0 }, seconds: lift, down: false },
    { from: { x: landing, y: 0 }, to: { x: 48, y: 0 }, seconds: 1.5, down: true },
  ]);

  for (const zoom of ZOOMS) {
    const width = PAGE.width / zoom;
    let view = { x: 0, y: 0, zoom, vx: 0, vy: 0, targetVx: 0, targetVy: 0 };
    let previous = 0;
    let previousSpeed = 0;
    let speedBeforeLift = 0;
    let whenLanded = null;
    let largestAcceleration = 0;

    for (let time = 0; time < performance.duration; time += FRAME) {
      view = nextView(view, performance, time, PAGE, zoom, FRAME);
      const speed = (view.x - previous) / FRAME / width;

      largestAcceleration = Math.max(largestAcceleration, Math.abs(speed - previousSpeed) / FRAME);
      previous = view.x;
      previousSpeed = speed;

      if (time < 1.5 - FRAME && time >= 1.5 - 0.1) {
        speedBeforeLift = speed;
      }

      if (whenLanded === null && time >= 1.5 + lift) {
        whenLanded = view.x;
      }
    }

    // The glide has started before the pen lifts, and the free time of the lift is spent travelling.
    assert.ok(speedBeforeLift > 0.1, `zoom ${zoom}: the view was only at ${speedBeforeLift} widths/s when the pen lifted`);
    assert.ok(whenLanded !== null, `zoom ${zoom}: the pen never landed`);
    assert.ok(
      Math.abs(landing - whenLanded) / width <= 0.25,
      `zoom ${zoom}: the view was ${((landing - whenLanded) / width).toFixed(2)} widths from where the pen landed`,
    );
    assert.ok(largestAcceleration <= 6.01, `zoom ${zoom}: ${largestAcceleration} widths/s²`);
  }
});

test("the same limits hold whatever the frame rate", () => {
  for (const rate of [24, 30, 60, 120, 144]) {
    const seconds = 1 / rate;

    for (const zoom of ZOOMS) {
      for (const performance of Object.values(PERFORMANCES)) {
        let view = { x: 0, y: 0, zoom, vx: 0, vy: 0, targetVx: 0, targetVy: 0 };
        let previous = { x: 0, y: 0 };
        let previousSpeed = { x: 0, y: 0 };
        let largestSpeed = 0;
        let largestAcceleration = 0;

        for (let time = 0; time < performance.duration; time += seconds) {
          view = nextView(view, performance, time, PAGE, zoom, seconds);

          const width = PAGE.width / view.zoom;
          const height = PAGE.height / view.zoom;
          const speed = { x: (view.x - previous.x) / seconds / width, y: (view.y - previous.y) / seconds / height };

          largestSpeed = Math.max(largestSpeed, Math.hypot(speed.x, speed.y));
          largestAcceleration = Math.max(largestAcceleration, Math.hypot(speed.x - previousSpeed.x, speed.y - previousSpeed.y) / seconds);
          previous = { x: view.x, y: view.y };
          previousSpeed = speed;
        }

        assert.ok(largestSpeed <= 1.51, `${rate} Hz, zoom ${zoom}: ${largestSpeed} widths/s`);
        assert.ok(largestAcceleration <= 6.01, `${rate} Hz, zoom ${zoom}: ${largestAcceleration} widths/s²`);
      }
    }
  }
});

test("a freehand tip pulls the view only when it leaves the dead zone", () => {
  for (const zoom of ZOOMS) {
    const width = PAGE.width / zoom;
    let view = { x: 0, y: 0, zoom, vx: 0, vy: 0, targetVx: 0, targetVy: 0 };
    let previous = { x: 0, y: 0 };
    let previousSpeed = 0;
    let largestAcceleration = 0;

    // A tip wandering a tenth of a view either side of the middle: the view should not move at all.
    for (let frame = 0; frame < 60; frame += 1) {
      const tip = { x: Math.sin(frame / 10) * width * 0.1, y: 0 };

      view = nextView(view, null, 0, PAGE, zoom, FRAME, { tip });
    }

    assert.deepEqual([view.x, view.y], [0, 0], `zoom ${zoom}: a tip inside the dead zone moved the view`);

    // Then it walks away across the sheet: the view follows with the same calm limits.
    for (let frame = 0; frame < 120; frame += 1) {
      const tip = { x: width * (0.1 + (0.9 * frame) / 120), y: 0 };

      view = nextView(view, null, 0, PAGE, zoom, FRAME, { tip });

      const speed = (view.x - previous.x) / FRAME / width;

      largestAcceleration = Math.max(largestAcceleration, Math.abs(speed - previousSpeed) / FRAME);
      previous = { x: view.x, y: view.y };
      previousSpeed = speed;
    }

    assert.ok(view.x > width * 0.4, `zoom ${zoom}: the view followed the tip to ${view.x}`);
    assert.ok(largestAcceleration <= 6.01, `zoom ${zoom}: ${largestAcceleration} widths/s²`);
  }
});

test("reduced motion keeps the pen in view in steps", () => {
  for (const zoom of ZOOMS) {
    const after = followReduced(PERFORMANCES.sentence, zoom);

    assert.equal(after.outside, 0, `zoom ${zoom}: ${PERCENT(after.outside)} outside`);
  }
});

function followReduced(performance, zoom) {
  let view = { x: 0, y: 0, zoom };
  let time = 0;
  let down = 0;
  let outside = 0;

  while (time < performance.duration) {
    const pen = sampleAt(performance, time);

    view = nextView(view, performance, time, PAGE, zoom, FRAME, { reducedMotion: true });

    if (pen.height === 0) {
      down += 1;

      const screenX = ((pen.x - view.x) * view.zoom) / PAGE.width;
      const screenY = ((pen.y - view.y) * view.zoom) / PAGE.height;

      if (Math.abs(screenX) > 0.35 || Math.abs(screenY) > 0.35) {
        outside += 1;
      }
    }

    time += FRAME;
  }

  return { outside: outside / down };
}

test("changing the zoom while following keeps following the pen", () => {
  const performance = PERFORMANCES.sentence;
  const sheet = {
    settings: { ...DEFAULT_SETTINGS, zoom: 3.4, follow: true },
    page: PAGE,
    view: { x: 0, y: 0 },
    shownView: { x: 0, y: 0, zoom: 3.4 },
    freehand: null,
    time: 3,
    performance,
    reducedMotion: false,
    needsDrawing: false,
    needsWritingAgain: () => false,
    change: Playground.prototype.change,
    moveCamera: Playground.prototype.moveCamera,
    limitView: Playground.prototype.limitView,
  };

  sheet.change("zoom", 9);
  assert.equal(sheet.settings.follow, true, "the zoom does not turn following off");

  for (let frame = 0; frame < 90; frame += 1) {
    sheet.moveCamera(FRAME);
    sheet.time += FRAME;
  }

  assert.ok(Math.abs(sheet.shownView.zoom - 9) < 0.01, `the view zoomed to ${sheet.shownView.zoom}`);

  const pen = sampleAt(performance, sheet.time);

  assert.ok(Math.abs(((pen.x - sheet.shownView.x) * 9) / PAGE.width) <= 0.35, "the pen is still in the central 70% across");
  assert.ok(Math.abs(((pen.y - sheet.shownView.y) * 9) / PAGE.height) <= 0.35, "the pen is still in the central 70% down");
});

test("old view names in settings and links still open the view they meant", () => {
  const macro = updateOlderView({ ...DEFAULT_SETTINGS, view: "Macro" });

  assert.equal(macro.zoom, 9);
  assert.equal(macro.follow, true);
  assert.equal(Object.hasOwn(macro, "view"), false);

  const storage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: () => JSON.stringify({ view: "close", text: "From before" }),
    setItem() {},
    removeItem() {},
  };

  try {
    const remembered = loadSettings();

    assert.equal(remembered.zoom, 3.4);
    assert.equal(remembered.follow, true);
    assert.equal(remembered.text, "From before");
  } finally {
    globalThis.localStorage = storage;
  }

  const close = chooseSettings({ ...DEFAULT_SETTINGS, renderer: "svg" }, "#view=close");

  assert.equal(close.zoom, 3.4);
  assert.equal(close.follow, true);
  assert.equal(close.renderer, "svg");

  const page = chooseSettings(DEFAULT_SETTINGS, "#write=Hello&view=Page");

  assert.equal(page.zoom, 1);
  assert.equal(page.follow, false);

  // A link that also names the zoom or follow itself still says what it means.
  const chosen = chooseSettings(DEFAULT_SETTINGS, "#view=macro&zoom=2&follow=false");

  assert.equal(chosen.zoom, 2);
  assert.equal(chosen.follow, false);
});

test("a zoom gets there, and does not creep on", async () => {
  const { easeZoom } = await import("../src/playground/follow-camera.js");
  let zoom = 1, steps = 0;

  while (zoom !== 16 && steps < 1000) {
    zoom = easeZoom(zoom, 16, .2);
    steps += 1;
  }

  assert.equal(zoom, 16);
  assert.ok(steps < 40, `${steps} steps`);
  assert.equal(easeZoom(4, 1, 0), 4);
});
