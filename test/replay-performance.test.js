import test from "node:test";
import assert from "node:assert/strict";

import { SAMPLES_PER_SECOND } from "../src/hand/pen-motion.js";
import { DEFAULT_PARAMETERS } from "../src/presets/default-parameters.js";
import { QUALITY_LEVELS } from "../src/presets/quality-levels.js";
import { replayPerformance } from "../src/playground/replay-performance.js";

/* A drawing kept without ink is run again on the simulation. This is the run itself, against a fake sheet:
   the strokes are stamped, the clock moves on in steps, and the recording is built again. What only a
   graphics card can confirm is the ink that comes out of it. */

/** A performance whose pen is on the paper between two samples, with nothing else. */
function fakePerformance({ touchFrom = 10, touchTo = 40, tools = [] } = {}) {
  const count = 60;

  return {
    x: Float32Array.from({ length: count }, (_, index) => index / 10),
    y: Float32Array.from({ length: count }, (_, index) => Math.sin(index / 10)),
    height: Float32Array.from({ length: count }, (_, index) => (index < touchFrom || index > touchTo ? 10 : 0)),
    pressure: Float32Array.from({ length: count }, () => 0.5),
    turn: Float32Array.from({ length: count }, () => 0),
    tools,
    duration: (count - 1) / SAMPLES_PER_SECOND,
  };
}

function fakeSimulation() {
  const calls = [];
  let stampCount = 0;

  return {
    calls,
    get stampCount() {
      return stampCount;
    },
    recording: { complete: false },
    clear() {
      calls.push({ what: "clear" });
      stampCount = 0;
      this.recording.complete = true;
    },
    makePaper(settings) {
      calls.push({ what: "paper", settings });
    },
    addStamp() {
      stampCount += 1;
    },
    keepInk() {
      calls.push({ what: "keep" });
      stampCount = 0;
    },
    advance(seconds, steps) {
      calls.push({ what: "advance", seconds, steps });
      stampCount = 0;
    },
  };
}

test("a performance is stamped on the sheet again and its ink moved on a frame at a time", async () => {
  const simulation = fakeSimulation();
  const performance = fakePerformance();

  await replayPerformance(simulation, performance, DEFAULT_PARAMETERS, QUALITY_LEVELS.low);

  assert.equal(simulation.calls[0].what, "clear", "the sheet starts clean");
  assert.equal(simulation.calls[1].what, "paper", "and gets its paper again");
  assert.ok(simulation.calls.some((call) => call.what === "advance"), "the ink is moved on");
  assert.ok(simulation.calls.some((call) => call.what === "advance" && call.steps >= 1));

  const advanced = simulation.calls.filter((call) => call.what === "advance").reduce((total, call) => total + call.seconds, 0);

  assert.ok(Math.abs(advanced - performance.duration) < 1e-9, "the whole drawing was played");
  assert.equal(simulation.recording.complete, true, "the sheet can be saved again with its ink");

  // The stamps happen between advances; count them through a second run that keeps its own tally.
  let stamps = 0;
  const counting = { ...fakeSimulation(), addStamp() { stamps += 1; } };

  await replayPerformance(counting, performance, DEFAULT_PARAMETERS, QUALITY_LEVELS.low);
  assert.ok(stamps > 0, "the pen's own strokes were stamped");
});

test("the ink of a pen that has been put down is kept when another pen takes over", async () => {
  const performance = fakePerformance({
    tools: [
      { from: 0, tool: { pen: "fountain-pen" } },
      { from: 20 / SAMPLES_PER_SECOND, tool: { pen: "rollerball" } },
    ],
  });
  const simulation = fakeSimulation();

  await replayPerformance(simulation, performance, DEFAULT_PARAMETERS, QUALITY_LEVELS.low);

  // Once, where the pen changes, not every step the ink moves on.
  assert.equal(simulation.calls.filter((call) => call.what === "keep").length, 1);
});

test("a performance is played only up to the moment a drawing was kept at", async () => {
  const performance = fakePerformance({ touchFrom: 10, touchTo: 40 });
  let stamps = 0;
  const simulation = { ...fakeSimulation(), addStamp() { stamps += 1; } };

  // Before the pen touches the paper: no stroke lands, though the page's clock still moves.
  await replayPerformance(simulation, performance, DEFAULT_PARAMETERS, QUALITY_LEVELS.low, 5 / SAMPLES_PER_SECOND);

  assert.equal(stamps, 0);

  const advanced = simulation.calls.filter((call) => call.what === "advance").reduce((total, call) => total + call.seconds, 0);

  assert.ok(advanced <= 5 / SAMPLES_PER_SECOND + 1e-9);
});

test("an imported performance is stamped in batches and settled without replaying every frame", async () => {
  const performance = fakePerformance({ tools: [{ from: 0, tool: { pen: "fountain-pen" } }] });
  let stamps = 0;
  let keeps = 0;
  const calls = [];
  const simulation = {
    clock: 0,
    stampCount: 0,
    wetAreas: [],
    recording: { complete: false },
    clear() {
      this.clock = 0;
      this.stampCount = 0;
      this.wetAreas = [];
    },
    makePaper() {},
    addStamp() {
      this.stampCount += 1;
      stamps += 1;
    },
    keepInk() {
      keeps += 1;
    },
    advance(seconds, steps, physics) {
      calls.push({ seconds, steps, stamps: this.stampCount });
      this.clock += seconds;
      const hadStamps = this.stampCount > 0;

      this.stampCount = 0;

      if (hadStamps) {
        this.wetAreas = [{ touchedAt: this.clock - 0.01, physics: { dryingSeconds: physics.dryingSeconds } }];
      } else {
        this.wetAreas = this.wetAreas.filter((area) => this.clock - area.touchedAt <= area.physics.dryingSeconds);
      }

      return {};
    },
  };

  await replayPerformance(simulation, performance, DEFAULT_PARAMETERS, QUALITY_LEVELS.high, Infinity, { fast: true });

  assert.ok(stamps > 0, "the pen's strokes were stamped");
  assert.equal(keeps, 0, "no slow full-sheet keep pass runs while loading");
  assert.ok(calls.length <= 8, "the sheet is advanced in a handful of batches, not once per frame");
  assert.ok(calls.reduce((total, call) => total + call.steps, 0) <= 16, "only a few simulation steps are needed");
  assert.equal(simulation.wetAreas.length, 0, "the sheet is left dry so frames stay cheap");
  assert.equal(simulation.recording.complete, true);
});

/** A sheet that keeps count of the time it has been moved on, and of the areas of it that are still wet. */
function dryingSimulation() {
  return {
    clock: 0,
    stampCount: 0,
    wetAreas: [],
    /** The clock at each batch of stamps the ink was moved on with. */
    stamped: [],
    /** Areas that were let go in one step while they had more than a second of drying left. */
    dropped: 0,
    recording: { complete: false },
    clear() {},
    makePaper() {},
    keepInk() {},
    addStamp() {
      this.stampCount += 1;
    },
    advance(seconds, steps, physics) {
      const before = this.clock;

      if (this.stampCount > 0) {
        this.stamped.push(before);
        this.wetAreas.push({ touchedAt: before });
        this.stampCount = 0;
      }

      this.clock += seconds;
      this.wetAreas = this.wetAreas.filter((area) => {
        const isWet = this.clock - area.touchedAt <= physics.dryingSeconds;

        if (!isWet && physics.dryingSeconds - (before - area.touchedAt) > 1) {
          this.dropped += 1;
        }

        return isWet;
      });
    },
  };
}

/** A fountain pen on the paper for a while, and then a highlighter, which starts `change` seconds in. */
function twoPens(change, settings = {}) {
  const count = Math.round((change + 1) * SAMPLES_PER_SECOND);
  const touches = (index) => (index < 100 || (index > change * SAMPLES_PER_SECOND && index < count - 100) ? 0 : 10);

  return {
    x: Float32Array.from({ length: count }, (_, index) => index / 100),
    y: new Float32Array(count),
    height: Float32Array.from({ length: count }, (_, index) => touches(index)),
    pressure: new Float32Array(count).fill(0.5),
    turn: new Float32Array(count),
    tools: [
      { from: 0, tool: { pen: "fountain-pen", ...settings } },
      { from: change, tool: { pen: "highlighter", ...settings } },
    ],
    duration: (count - 1) / SAMPLES_PER_SECOND,
  };
}

test("an imported drawing's ink dries for as long as its pen took before the next pen meets it", async () => {
  const simulation = dryingSimulation();

  await replayPerformance(simulation, twoPens(5), DEFAULT_PARAMETERS, QUALITY_LEVELS.high, Infinity, { fast: true });

  // The first batch is the fountain pen's, the second the highlighter's.
  assert.ok(Math.abs(simulation.stamped[1] - 5) < 0.1, `the highlighter met ink ${simulation.stamped[1]} s old`);
});

test("an imported drawing's ink is not let go before it has dried", async () => {
  const simulation = dryingSimulation();

  // Ink that dries sooner than the 8 seconds that are waited at most.
  await replayPerformance(simulation, twoPens(20, { dryingTime: 1 }), { ...DEFAULT_PARAMETERS, dryingTime: 1 }, QUALITY_LEVELS.high, Infinity, { fast: true });

  assert.equal(simulation.dropped, 0);
  assert.ok(Math.abs(simulation.stamped[1] - 8) < 0.1, `the highlighter met ink ${simulation.stamped[1]} s old`);
});
