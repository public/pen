import test from "node:test";
import assert from "node:assert/strict";

import { drainGpuTrash } from "../src/simulation/ink-snapshot.js";
import { InkSimulation } from "../src/simulation/ink-simulation.js";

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

test("a copy into a snapshot draws all of it, although the copy before was of single tiles", () => {
  const set = new Map();
  const nothing = () => {};
  const gl = { FLOAT: 1, BOOL: 2, FLOAT_VEC2: 3, SAMPLER_2D: 4, INT: 5, bindFramebuffer: nothing, viewport: nothing, useProgram: nothing, bindVertexArray: nothing, drawArrays: nothing, uniform1i: (location, value) => set.set(location, value), uniform2fv: nothing, activeTexture: nothing, bindTexture: nothing };
  const uniforms = new Map([["u_skipDry", { type: gl.BOOL, location: "u_skipDry" }], ["u_offset", { type: gl.FLOAT_VEC2, location: "u_offset" }]]);

  InkSimulation.prototype.copySubrect.call({ gl, copyProgram: { uniforms } }, ["ink"], {}, 0, 0, [0, 0, 1, 1]);
  assert.equal(set.get("u_skipDry"), false);
});
