import test from "node:test";
import assert from "node:assert/strict";

import { drainGpuTrash } from "../src/simulation/ink-snapshot.js";

test("retired snapshot targets are deleted in slices instead of during a push", () => {
  const deleted = [];
  const gl = {
    deleteFramebuffer(value) { deleted.push(value); },
    deleteTexture(value) { deleted.push(value); },
  };
  const simulation = {
    gl,
    gpuTrash: [
      { framebuffer: "f1", textures: ["t1", "t2"] },
      { framebuffer: "f2", textures: ["t3"] },
    ],
  };

  assert.equal(drainGpuTrash(simulation, 0), true, "one target at a time when the slice is short");
  assert.deepEqual(deleted, ["f2", "t3"]);

  assert.equal(drainGpuTrash(simulation, 100), false, "the rest goes on the next slice");
  assert.deepEqual(deleted, ["f2", "t3", "f1", "t1", "t2"]);
  assert.equal(simulation.gpuTrash.length, 0);
});
