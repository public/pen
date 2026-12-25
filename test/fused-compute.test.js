import test from "node:test";
import assert from "node:assert/strict";

import { SHADERS } from "../src/webgpu/shaders.js";
import { buildFusedCompute, buildSplitShapeCompute, buildSplitStepCompute } from "../src/webgpu/fused-compute.js";

test("the fused shape and step shader shares shape inputs and writes storage textures", () => {
  const built = buildFusedCompute(SHADERS.shape, SHADERS.step, "rgba32float");

  assert.match(built.code, /@compute @workgroup_size\(16, 16\)/);
  assert.match(built.code, /var<workgroup> fusedNewShape: array<vec4<f32>, 324>/);
  assert.match(built.code, /workgroupBarrier\(\)/);
  assert.match(built.code, /textureStore\(fusedOutShape, position,/);
  assert.match(built.code, /textureStore\(fusedOutFixed, position, st_o_fixed\)/);
  assert.match(built.code, /fusedShapeAt\(/);
  assert.doesNotMatch(built.code, /@fragment/);
  assert.deepEqual([...built.stepExcluded].sort(), [
    "u_dents", "u_dents_sampler",
    "u_keptHold", "u_keptHold_sampler",
    "u_mobile", "u_mobile_sampler",
    "u_shape", "u_shape_sampler",
    "u_water", "u_water_sampler",
  ]);
});

test("the fused shader substitutes the storage texture format", () => {
  const built = buildFusedCompute(SHADERS.shape, SHADERS.step, "rgba16float");
  assert.match(built.code, /texture_storage_2d<rgba16float, write>/);
  assert.doesNotMatch(built.code, /texture_storage_2d<rgba32float/);
});

test("the split compute shaders stay within four storage textures for mobile limits", () => {
  const shape = buildSplitShapeCompute(SHADERS.shape, "rgba32float");
  assert.match(shape.code, /texture_storage_2d<rgba32float, write>/);
  assert.match(shape.code, /@group\(1\) @binding\(0\) var outShape/);
  assert.match(shape.code, /@compute @workgroup_size\(16, 16\)/);
  assert.doesNotMatch(shape.code, /@fragment/);

  const step = buildSplitStepCompute(SHADERS.step, "rgba16float");
  for (const output of ["outWater", "outSuspended", "outMobile", "outFixed"]) {
    assert.match(step.code, new RegExp(`var ${output}: texture_storage_2d<rgba16float, write>`));
  }
  assert.equal([...step.code.matchAll(/@group\(1\) @binding\(\d+\) var out\w+: texture_storage_2d</g)].length, 4);
  assert.doesNotMatch(step.code, /@fragment/);
});
