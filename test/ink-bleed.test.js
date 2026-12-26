import test from "node:test";
import assert from "node:assert/strict";

import { DEFAULT_SETTINGS } from "../src/playground/settings.js";
import { PAPER_PRESETS } from "../src/presets/paper-presets.js";
import { describeInkPhysics } from "../src/simulation/ink-properties.js";
import { InkSimulation } from "../src/simulation/ink-simulation.js";

const bleedOn = (name, pen = {}) => describeInkPhysics({ ...DEFAULT_SETTINGS, ...PAPER_PRESETS.find((paper) => paper.name === name).values, ...pen }).bleed;

function fakeSheet() {
  return Object.assign(Object.create(InkSimulation.prototype), { stampCount: 0, rested: 0, clock: 0, wetAreas: [], weakSpots: [], stampData: new Float32Array(1e5), findWeakSpots() {} });
}

const TIP = { across: 0.3, along: 0.3, angle: 0 };

test("ink bleeds further on paper that takes up more of it", () => {
  assert.ok(bleedOn("Smooth notebook") > 0);
  assert.ok(bleedOn("Smooth notebook") < bleedOn("Cream office"));
  assert.ok(bleedOn("Cream office") < bleedOn("Washi"));
  assert.ok(bleedOn("Washi") < bleedOn("Cheap notepad"));
});

test("a gel, which does not spread, does not bleed", () => {
  assert.equal(bleedOn("Cheap notepad", { spreading: 0 }), 0);
});

test("only a pen that stands still gets more room for its ink to run", () => {
  const physics = describeInkPhysics({ ...DEFAULT_SETTINGS, absorbency: 0.85 });
  const writing = fakeSheet(), resting = fakeSheet();

  for (let frame = 0; frame < 300; frame += 1) {
    writing.addStamp(frame * 0.5, 0, TIP, 1 / 60, 0.5);
    resting.addStamp(0, 0, TIP, 1 / 60, 0.5);
  }

  assert.equal(writing.rested, 0);
  assert.ok(Math.abs(resting.rested - 299 / 60) < 1e-9);
  assert.equal(writing.findMargin(physics, writing.wetAreas[0].rested), writing.findMargin(physics));
  assert.ok(resting.findMargin(physics, resting.wetAreas[0].rested) > resting.findMargin(physics) + 2);
});

test("a sheet stored before ink could bleed still has a margin", () => {
  const { bleed, ...physics } = describeInkPhysics(DEFAULT_SETTINGS);

  assert.ok(bleed > 0);
  assert.ok(Number.isFinite(fakeSheet().findMargin(physics, 5)));
});
