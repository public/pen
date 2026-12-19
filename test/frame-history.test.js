import test from "node:test";
import assert from "node:assert/strict";

import { FrameHistory, percentile } from "../src/playground/frame-history.js";

test("percentiles interpolate between neighbours", () => {
  assert.equal(percentile([], 0.5), 0);
  assert.equal(percentile([10], 0.999), 10);
  assert.equal(percentile([10, 20, 30, 40], 0.5), 25);
  assert.equal(percentile([10, 20, 30, 40], 0), 10);
  assert.equal(percentile([10, 20, 30, 40], 1), 40);
});

test("frame history reports the stats of the last 30 seconds only", () => {
  const history = new FrameHistory({ duration: 30000 });

  for (let second = 0; second < 40; second += 1) {
    history.push(second * 1000, 10 + second);
  }

  const stats = history.stats(39001);

  assert.equal(stats.count, 30);
  assert.equal(stats.mean, 34.5);
  assert.equal(stats.p50, 34.5);
  assert.ok(stats.p95 >= stats.p50);
  assert.ok(stats.p99 >= stats.p95);
  assert.ok(stats.p999 >= stats.p99);
  assert.equal(stats.max, 49);
});

test("frame history keeps samples in order when its ring wraps", () => {
  const history = new FrameHistory({ duration: 30000, capacity: 3 });

  history.push(1000, 10);
  history.push(2000, 20);
  history.push(3000, 30);
  history.push(4000, 40);

  const { times, values } = history.samples(4000);
  assert.deepEqual(times, [2000, 3000, 4000]);
  assert.deepEqual(values, [20, 30, 40]);
});
