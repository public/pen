import test from "node:test";
import assert from "node:assert/strict";

import { MouseBalancer, PointerResampler, catmullRomPoint } from "../src/hand/pointer-resampling.js";

test("mouse balancer drops sub-threshold jitter but eventually accepts a move", () => {
  const balancer = new MouseBalancer({ minDistance: 1, maxSkip: 2 });

  assert.deepEqual(balancer.start({ x: 0, y: 0 }), { x: 0, y: 0 });
  assert.equal(balancer.push({ x: 0.2, y: 0 }), null);
  assert.equal(balancer.push({ x: 0.4, y: 0 }), null);
  assert.deepEqual(balancer.push({ x: 0.6, y: 0 }), { x: 0.6, y: 0 });
});

test("centripetal interpolation passes through segment endpoints", () => {
  const p0 = { x: 0, y: 0 };
  const p1 = { x: 1, y: 0 };
  const p2 = { x: 2, y: 1 };
  const p3 = { x: 3, y: 1 };

  assert.ok(Math.abs(catmullRomPoint(p0, p1, p2, p3, 0).x - 1) < 1e-9);
  assert.ok(Math.abs(catmullRomPoint(p0, p1, p2, p3, 1).x - 2) < 1e-9);
  assert.ok(Math.abs(catmullRomPoint(p0, p1, p2, p3, 1).y - 1) < 1e-9);
});

test("resampler emits smooth spaced points and flushes the final segment", () => {
  const resampler = new PointerResampler({ spacing: 1 });

  resampler.start({ x: 0, y: 0 });
  const first = resampler.push({ x: 4, y: 0 });
  const second = resampler.push({ x: 8, y: 3 });
  const end = resampler.finish();

  assert.equal(first.length, 0);
  assert.ok(second.length > 0);
  assert.ok(end.length > 0);
  const all = [...second, ...end];

  assert.ok(all.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)));
});
