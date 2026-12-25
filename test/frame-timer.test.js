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

test("automatic quality probes low and medium, jumps to the level that fits, and locks it", () => {
  const automatic = new AutomaticQuality();
  const clock = timer({ gpu: 1 });

  assert.equal(automatic.level, "low", "first load starts at the lightest level");
  assert.equal(feed(automatic, clock, 1.2), true, "probes low then moves to test medium");
  assert.equal(automatic.level, "medium");
  assert.equal(automatic.phase, "probe-medium");

  assert.equal(feed(automatic, clock, 1.2, 0.1, 0.9), true, "jumps straight to the predicted level");
  assert.equal(automatic.level, "ultra");
  assert.equal(automatic.phase, "locked");

  assert.equal(feed(automatic, clock, 60, 0.1, 1), false, "locked quality ignores spare time");
  assert.equal(feed(automatic, clock, 60, 0.1, 40), false, "locked quality ignores struggle");
  assert.equal(automatic.level, "ultra");
});

test("automatic quality locks at low when low or medium is struggling", () => {
  const slow = new AutomaticQuality();
  const slowClock = timer({ gpu: 16 });
  assert.equal(feed(slow, slowClock, 1.2), false);
  assert.equal(slow.level, "low");
  assert.equal(slow.phase, "locked");

  const medium = new AutomaticQuality();
  const mediumClock = timer({ gpu: 1 });
  assert.equal(feed(medium, mediumClock, 1.2), true);
  assert.equal(medium.level, "medium");
  assert.equal(feed(medium, mediumClock, 1.2, 0.1, 15), true);
  assert.equal(medium.level, "low");
  assert.equal(medium.phase, "locked");
  assert.equal(feed(medium, mediumClock, 10, 0.1, 1), false);
  assert.equal(medium.level, "low");
});

test("lock stops the probe where it is and keeps the current level", () => {
  const automatic = new AutomaticQuality();
  const clock = timer({ gpu: 1 });

  assert.equal(feed(automatic, clock, 0.4), false, "still warming up");
  assert.equal(automatic.level, "low");
  automatic.lock();

  assert.equal(automatic.phase, "locked");
  assert.equal(feed(automatic, clock, 60, 0.1, 0.9), false, "a lock stops any jump");
  assert.equal(automatic.level, "low");

  const manual = new AutomaticQuality();
  assert.equal(feed(manual, clock, 1.2), true, "a fresh instance probes again after a manual quality change");
});

test("a probe that drawing cut short says so, and one that settled does not", () => {
  const early = new AutomaticQuality();

  assert.equal(early.isProbing, true);
  early.lock();
  assert.equal(early.isProbing, false);
  assert.equal(early.interrupted, true, "the next clean sheet may measure again");

  const settled = new AutomaticQuality();
  const clock = timer({ gpu: 1 });

  feed(settled, clock, 1.2);
  feed(settled, clock, 1.2, 0.1, 0.9);
  settled.lock();
  assert.equal(settled.interrupted, false);
});

test("without a GPU timer automatic quality picks once from frame spacing", () => {
  const automatic = new AutomaticQuality();
  const clock = timer({ gpu: null, frame: 16.7, extension: null });

  assert.equal(automatic.level, "low");
  assert.equal(feed(automatic, clock, 3.0, 0.1), true, "moves to test medium");
  assert.equal(automatic.level, "medium");
  assert.equal(automatic.phase, "probe-medium");
  assert.equal(feed(automatic, clock, 3.0, 0.1), false, "locks at medium");
  assert.equal(automatic.level, "medium");
  assert.equal(automatic.phase, "locked");

  const slow = new AutomaticQuality();
  const slowClock = timer({ gpu: null, frame: 33, extension: null });
  assert.equal(feed(slow, slowClock, 3.0, 0.1), false);
  assert.equal(slow.level, "low");
  assert.equal(slow.phase, "locked");
});

test("a slow display cap does not lower automatic quality when GPU time is fast", () => {
  const automatic = new AutomaticQuality();
  const clock = timer({ gpu: 1, frame: 33 });
  assert.equal(feed(automatic, clock, 1.2), true);
  assert.equal(automatic.level, "medium");
  assert.equal(feed(automatic, clock, 1.2, 0.1, 0.9), true);
  assert.equal(automatic.level, "ultra");
  assert.equal(automatic.phase, "locked");
});
