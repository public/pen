import test from "node:test";
import assert from "node:assert/strict";

import { findPlace, HEXAGON_HEIGHT, layoutFan, measureHexagon } from "../src/playground/preset-fan.js";

const size = { width: 120, height: 120 * HEXAGON_HEIGHT };
const desktop = { left: 100, right: 1900, top: 60, bottom: 1000 };

function checkFan(places, bounds) {
  for (const [index, { x, y }] of places.entries()) {
    assert.ok(x - size.width / 2 >= bounds.left && x + size.width / 2 <= bounds.right, "inside from left to right");
    assert.ok(y - size.height / 2 >= bounds.top && y + size.height / 2 <= bounds.bottom, "inside from top to bottom");

    for (const other of places.slice(index + 1)) {
      assert.ok(measureHexagon(other.x - x, other.y - y) >= size.height - 1e-6, "none covers another");
    }
  }
}

test("presets fan out beside a tool, all in view, clear of each other and near", () => {
  for (const y of [100, 500, 960]) {
    const anchor = { x: 50, y };

    for (const count of [2, 3, 7, 12]) {
      const places = layoutFan({ anchor, bounds: desktop, side: "right", size, count });

      assert.equal(places.length, count);
      checkFan(places, desktop);

      if (count <= 7) {
        assert.ok(places.every((place) => Math.hypot(place.x - anchor.x, place.y - anchor.y) < 420), "a short move away");
      }
    }
  }
});

test("on a phone they fan out above the tools, also from either end of the strip", () => {
  const bounds = { left: 8, right: 367, top: 60, bottom: 700 };

  for (const x of [40, 190, 340]) {
    const places = layoutFan({ anchor: { x, y: 750 }, bounds, side: "up", size, count: 7 });

    assert.equal(places.length, 7);
    checkFan(places, bounds);
  }
});

test("where there is no room, those that fit are shown and none is put outside", () => {
  const bounds = { left: 100, right: 400, top: 0, bottom: 230 };
  const places = layoutFan({ anchor: { x: 50, y: 60 }, bounds, side: "right", size, count: 30 });

  assert.ok(places.length > 0 && places.length < 30);
  checkFan(places, bounds);
  assert.deepEqual(layoutFan({ anchor: { x: 50, y: 75 }, bounds: { ...bounds, right: 150 }, side: "right", size, count: 3 }), []);
});

test("letting go picks the preset under the pointer or just beside it, and nothing further off", () => {
  const places = [{ x: 200, y: 100 }, { x: 200, y: 210 }];

  assert.equal(findPlace(places, size, { x: 210, y: 105 }), 0);
  assert.equal(findPlace(places, size, { x: 210, y: 190 }), 1);
  assert.equal(findPlace(places, size, { x: 275, y: 210 }), 1, "a little past it");
  assert.equal(findPlace(places, size, { x: 200, y: 153 }), 0, "between two, the nearer");
  assert.equal(findPlace(places, size, { x: 60, y: 100 }), -1, "still on the tool");
});
