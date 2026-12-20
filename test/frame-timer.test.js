import test from "node:test";
import assert from "node:assert/strict";

import { AutomaticQuality } from "../src/playground/frame-timer.js";

function timer({ gpu = 1, frame = 16.7, extension = {} } = {}) {
  return { gpuMilliseconds: gpu, frameMilliseconds: frame, extension };
}

/** Feeds frames for up to `seconds`, returning true when the level changes. */
function feed(automatic, clock, seconds, step = 0.1, gpu = undefined) {
  let changed = false;

  for (let elapsed = 0; elapsed < seconds; elapsed += step) {
    if (gpu !== undefined) {
      clock.gpuMilliseconds = gpu;
    }

    if (automatic.update(clock, step)) {
      changed = true;
      break;
    }
  }

  return changed;
}

test("automatic quality starts low, probes low and medium, and jumps to the level that fits", () => {
  const automatic = new AutomaticQuality();
  const clock = timer({ gpu: 1 });

  assert.equal(automatic.level, "low", "first load starts at the lightest level");
  assert.equal(feed(automatic, clock, 1.2), true, "probes low then moves to test medium");
  assert.equal(automatic.level, "medium");
  assert.equal(automatic.phase, "probe-medium");

  // A fast GPU keeps almost the same time at medium, so fixed overhead dominates and ultra fits easily.
  assert.equal(feed(automatic, clock, 1.2, 0.1, 0.9), true, "jumps straight to the predicted level");
  assert.equal(automatic.level, "ultra");
  assert.equal(automatic.phase, "watch");
});

test("automatic quality leaves a struggling GPU at low and steps down from a struggling medium", () => {
  const slow = new AutomaticQuality();
  const slowClock = timer({ gpu: 16 });
  assert.equal(feed(slow, slowClock, 1.2), false);
  assert.equal(slow.level, "low");
  assert.equal(slow.phase, "watch");

  const medium = new AutomaticQuality();
  const mediumClock = timer({ gpu: 1 });
  assert.equal(feed(medium, mediumClock, 1.2), true);
  assert.equal(medium.level, "medium");
  assert.equal(feed(medium, mediumClock, 1.2, 0.1, 15), true);
  assert.equal(medium.level, "low");
  assert.equal(medium.ceiling, 0);
});

test("automatic quality forgets a level that struggled and only steps up after a long spare window", () => {
  const automatic = new AutomaticQuality();
  const clock = timer({ gpu: 1 });
  feed(automatic, clock, 1.2);
  feed(automatic, clock, 1.2, 0.1, 2);
  assert.equal(automatic.level, "high");

  assert.equal(feed(automatic, clock, 0.8, 0.1, 16), false, "one short bad stretch is not enough");
  assert.equal(feed(automatic, clock, 1.2, 0.1, 16), true, "sustained struggle steps down");
  assert.equal(automatic.level, "medium");
  assert.equal(automatic.ceiling, 1);

  assert.equal(feed(automatic, clock, 3.5, 0.1, 1), false, "spare time must last");
  assert.equal(feed(automatic, clock, 1, 0.1, 1), false, "a downgraded level is not climbed back to");
  assert.equal(automatic.level, "medium");
});

test("without a GPU timer automatic quality climbs one level at a time from low", () => {
  const automatic = new AutomaticQuality();
  const clock = timer({ gpu: null, frame: 16.7, extension: null });
  const climb = () => feed(automatic, clock, 3.0, 0.1);

  assert.equal(automatic.level, "low");
  assert.equal(climb(), true);
  assert.equal(automatic.level, "medium");
  assert.equal(climb(), true);
  assert.equal(automatic.level, "high");
});

test("slow frame pacing still steps quality down when the GPU timer looks fast", () => {
  const automatic = new AutomaticQuality();
  const clock = timer({ gpu: 1, frame: 16.7 });
  feed(automatic, clock, 1.2);
  feed(automatic, clock, 1.2, 0.1, 0.9);
  assert.equal(automatic.level, "ultra");

  clock.gpuMilliseconds = 1;
  clock.frameMilliseconds = 50;
  assert.equal(feed(automatic, clock, 1.2), false, "one short bad stretch is not enough");
  assert.equal(feed(automatic, clock, 1.2), true, "sustained slow frames step down");
  assert.equal(automatic.level, "high");

  automatic.ceiling = 3;
  clock.gpuMilliseconds = 1;
  clock.frameMilliseconds = 21;
  assert.equal(feed(automatic, clock, 5), false, "no climbing while frames lack headroom");
  assert.equal(automatic.level, "high");
});
