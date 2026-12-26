import test from "node:test";
import assert from "node:assert/strict";

import {
  OrientationFilter,
  PointerConditioner,
  PressureSmoother,
  VelocityMeasure,
  pointerTypeCode,
  shapePressure,
} from "../src/hand/pointer-conditioning.js";

test("pressure shaping leaves neutral settings unchanged and respects bounds", () => {
  assert.ok(Math.abs(shapePressure(0.37, {}) - 0.37) < 1e-9);
  assert.equal(shapePressure(0, { pressureMin: 0.2 }), 0.2);
  assert.equal(shapePressure(1, { pressureMax: 0.8 }), 0.8);
  assert.ok(Math.abs(shapePressure(0.25, { pressureGain: 2 }) - 0.5) < 1e-9);
  assert.ok(Math.abs(shapePressure(0.25, { pressureInvert: true }) - 0.75) < 1e-9);
  assert.ok(shapePressure(0.25, { pressureSoftness: 0.5 }) > 0.25);
});

/** How far one step takes a smoother from 0 towards 1. */
function stepFromZero(tau, dt) {
  return new PressureSmoother(tau, 0).step(1, dt);
}

test("pressure smoother moves less in a shorter step", () => {
  assert.ok(stepFromZero(0.05, 0.002) < stepFromZero(0.05, 0.016));
  assert.ok(stepFromZero(0.05, 0.016) < stepFromZero(0.05, 0.1));
});

test("pressure smoother moves less with a longer time constant", () => {
  assert.ok(stepFromZero(0.1, 0.016) < stepFromZero(0.01, 0.016));
});

test("pressure smoother covers the same ground however the time is cut into steps", () => {
  const smoother = new PressureSmoother(0.05, 0);

  for (let step = 0; step < 25; step += 1) {
    smoother.step(1, 0.002);
  }

  assert.ok(Math.abs(smoother.value - stepFromZero(0.05, 0.05)) < 1e-9);
  assert.ok(Math.abs(smoother.value - (1 - Math.exp(-1))) < 1e-9);
});

test("pressure smoother jumps at once with no time constant and ignores a missing target", () => {
  assert.equal(stepFromZero(0, 0.002), 1);

  const smoother = new PressureSmoother(0.05, 0.2);

  assert.equal(smoother.step(Number.NaN, 0.002), 0.2);
  assert.equal(smoother.step(null, 0.002), 0.2);
});

test("pressure smoother starts at its first target when given no initial value", () => {
  assert.equal(new PressureSmoother(0.05).step(0.4, 0.002), 0.4);
});

test("orientation filter takes the shortest turn across the wrap", () => {
  const filter = new OrientationFilter(170, 0.5);
  const first = filter.step(-170);

  assert.ok(Math.abs(Math.abs(first) - 180) < 1e-9);
  assert.ok(Math.abs(filter.step(190) + 175) < 1e-9);
});

test("velocity grows with distance and keeps scaled pointer types distinct", () => {
  const pen = new VelocityMeasure({ pointerType: pointerTypeCode("pen"), windowSeconds: 0.04 });
  const mouse = new VelocityMeasure({ pointerType: pointerTypeCode("mouse"), windowSeconds: 0.04 });
  let penMeasure;
  let mouseMeasure;

  for (let index = 0; index <= 8; index += 1) {
    const time = index * 0.01;
    penMeasure = pen.addSample(index * 2, 0, time);
    mouseMeasure = mouse.addSample(index * 2, 0, time);
  }

  assert.ok(penMeasure.speed > 0);
  assert.ok(penMeasure.speed > mouseMeasure.speed);
});

test("pointer conditioner shapes pressure and smooths orientation per stroke", () => {
  const conditioner = new PointerConditioner({ pressureGain: 2, orientationSmoothing: 0 }, "pen");
  const start = conditioner.start({ x: 0, y: 0 }, { pressure: 0.25, orientation: 10, time: 0 });

  assert.ok(Math.abs(start.pressure - 0.5) < 1e-9);
  assert.ok(Math.abs(start.turn - 10) < 1e-9);

  const next = conditioner.follow({ x: 2, y: 0 }, { pressure: 0.4, orientation: 20, time: 0.01 });

  assert.ok(Math.abs(next.pressure - 0.8) < 1e-9);
  assert.ok(Math.abs(next.turn - 20) < 1e-9);
  assert.ok(next.speed > 0);
});

test("pointer rotation follows movement direction when turn with stroke is on", () => {
  const conditioner = new PointerConditioner({ strokeTurn: 1, orientationSmoothing: 0 }, "mouse");

  conditioner.start({ x: 0, y: 0 }, { time: 0 });
  const right = conditioner.follow({ x: 10, y: 0 }, { time: 0.1 });
  const down = conditioner.follow({ x: 10, y: -10 }, { time: 0.2 });

  assert.ok(Math.abs(right.turn) < 1e-9);
  assert.ok(Math.abs(down.turn + 90) < 1e-9);
});

test("speed can make pressure heavier or lighter without changing neutral defaults", () => {
  const neutral = new PointerConditioner({}, "mouse");
  neutral.start({ x: 0, y: 0 }, { pressure: 0.5, time: 0 });
  assert.ok(Math.abs(neutral.follow({ x: 50, y: 0 }, { pressure: 0.5, time: 0.1 }).pressure - 0.5) < 1e-9);

  const heavier = new PointerConditioner({ speedPressure: 1 }, "mouse");
  heavier.start({ x: 0, y: 0 }, { pressure: 0.5, time: 0 });
  const slow = heavier.follow({ x: 2, y: 0 }, { pressure: 0.5, time: 0.2 });
  const fast = heavier.follow({ x: 60, y: 0 }, { pressure: 0.5, time: 0.3 });

  assert.ok(fast.pressure > slow.pressure);
});

test("travel direction is smoothed over the recent window instead of snapping to one noisy step", () => {
  const conditioner = new PointerConditioner({ strokeTurn: 1, orientationSmoothing: 0.7 }, "mouse");
  conditioner.start({ x: 0, y: 0 }, { time: 0 });
  conditioner.follow({ x: 10, y: 0 }, { time: 0.016 });
  conditioner.follow({ x: 20, y: 0 }, { time: 0.032 });
  const stable = conditioner.turn;
  conditioner.follow({ x: 21, y: 2 }, { time: 0.04 });

  assert.ok(Math.abs(stable) < 15);
  assert.ok(Math.abs(conditioner.turn - stable) < 20);
});
