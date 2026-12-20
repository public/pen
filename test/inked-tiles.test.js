import test from "node:test";
import assert from "node:assert/strict";

import { InkedTiles } from "../src/simulation/inked-tiles.js";

test("inked tiles expose their tile size for the optics bounds", () => {
  const tiles = new InkedTiles({ width: 132, height: 123 });
  assert.equal(tiles.tileMm, 2);
  tiles.mark({ left: -20, right: -10, bottom: -5, top: 5 });
  const runs = tiles.listRuns({ left: -66, right: 66, bottom: -61.5, top: 61.5 }, true);
  assert.equal(runs.length % 4, 0);
  assert.ok(runs.length >= 4);
  assert.equal(runs[0], -20);
});
