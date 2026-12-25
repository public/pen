import test from "node:test";
import assert from "node:assert/strict";

import {
  WebGpuContext,
  mipmapDirtyPlan,
  packUniformsInto,
  parseBindings,
  parseTexSubImageArgs,
} from "../src/webgpu/context.js";
import { hashProgram } from "../src/webgpu/hash.js";
import { SHADERS } from "../src/webgpu/shaders.js";
import { STEP_FRAGMENT } from "../src/simulation/ink-simulation.js";
import { buildFusedCompute } from "../src/webgpu/fused-compute.js";

function scratch(bytes) {
  const buffer = new ArrayBuffer(bytes);
  return { buffer, view: new DataView(buffer), bytes: new Uint8Array(buffer) };
}

test("hashProgram is deterministic FNV-1a over the vertex and fragment GLSL", () => {
  const one = hashProgram("vertex", "fragment");
  assert.equal(one, hashProgram("vertex", "fragment"));
  assert.notEqual(one, hashProgram("vertex", "fragment2"));
  assert.match(one, /^[0-9a-f]+$/);
});

test("parseBindings finds uniform, texture and sampler bindings by name and binding", () => {
  const parsed = parseBindings(`
@group(0) @binding(0) var<uniform> params: Uniforms;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(2) var source_sampler: sampler;
@group(0) @binding(3) var cube: texture_cube<f32>;
@group(0) @binding(4) var storage: texture_storage_2d<rgba8unorm, write>;
`, 0);
  assert.equal(parsed.byBinding.size, 5);
  assert.deepEqual(parsed.byName.get("params"), { binding: 0, name: "params", type: "Uniforms", kind: "uniform" });
  assert.equal(parsed.byName.get("source").kind, "texture2d");
  assert.equal(parsed.byName.get("source_sampler").kind, "sampler");
  assert.equal(parsed.byName.get("cube").kind, "texturecube");
  assert.equal(parsed.byName.get("storage").kind, "other");
});

test("uniform packing follows offsets and strides for scalars, vectors, matrices and arrays", () => {
  const scalarMeta = {
    size: 64,
    fields: [
      { name: "a", type: "f32", offset: 0 },
      { name: "i", type: "i32", offset: 4 },
      { name: "u", type: "u32", offset: 8 },
      { name: "flag", type: "bool", offset: 12 },
      { name: "v2", type: "vec2f", offset: 16 },
      { name: "v3", type: "vec3f", offset: 32 },
      { name: "v4", type: "vec4f", offset: 48 },
    ],
  };
  const s = scratch(64);
  packUniformsInto(scalarMeta, { a: 1.5, i: -3, u: 7, flag: true, v2: [2, 3], v3: [4, 5, 6], v4: [7, 8, 9, 10] }, s);
  const read = (offset) => s.view.getFloat32(offset, true);
  assert.equal(read(0), 1.5);
  assert.equal(s.view.getInt32(4, true), -3);
  assert.equal(s.view.getUint32(8, true), 7);
  assert.equal(s.view.getUint32(12, true), 1);
  assert.deepEqual([16, 20].map(read), [2, 3]);
  assert.deepEqual([32, 36, 40].map(read), [4, 5, 6]);
  assert.deepEqual([48, 52, 56, 60].map(read), [7, 8, 9, 10]);

  const matrix = scratch(32);
  packUniformsInto({ size: 32, fields: [{ name: "m", type: "mat", offset: 0, columns: 2, rows: 2, stride: 8 }] }, { m: [[11, 12], [13, 14]] }, matrix);
  assert.deepEqual([0, 4, 8, 12].map((offset) => matrix.view.getFloat32(offset, true)), [11, 12, 13, 14]);

  const flat = scratch(32);
  packUniformsInto({ size: 32, fields: [{ name: "flat", type: "array", offset: 0, stride: 16, count: 2, elemKind: "f32" }] }, { flat: [15, 16] }, flat);
  assert.deepEqual([0, 16].map((offset) => flat.view.getFloat32(offset, true)), [15, 16]);

  const vectors = scratch(64);
  packUniformsInto({ size: 64, fields: [{ name: "vecs", type: "array", offset: 0, stride: 16, count: 2, elemKind: "vec4f" }] }, { vecs: [17, 18, 19, 20, 21, 22, 23, 24] }, vectors);
  assert.deepEqual([0, 4, 8, 12, 16, 20, 24, 28].map((offset) => vectors.view.getFloat32(offset, true)), [17, 18, 19, 20, 21, 22, 23, 24]);
});

test("texSubImage2D overloads resolve 6, 7, 9 and 10 argument forms", () => {
  const canvas = { width: 32, height: 16 };
  const seven = parseTexSubImageArgs([3553, 0, 0, 0, 6407, 5121, canvas]);
  assert.deepEqual({ ...seven, pixels: undefined }, { target: 3553, level: 0, x: 0, y: 0, width: 32, height: 16, format: 6407, type: 5121, pixels: undefined, srcOffset: 0 });
  assert.equal(seven.pixels, canvas);

  const six = parseTexSubImageArgs([3553, 0, 1, 2, 6407, canvas]);
  assert.equal(six.width, 32);
  assert.equal(six.height, 16);
  assert.equal(six.format, 6407);
  assert.equal(six.srcOffset, 0);

  const pixels = new Uint8Array(64);
  const nine = parseTexSubImageArgs([3553, 2, 3, 4, 5, 6, 6408, 5121, pixels]);
  assert.deepEqual({ ...nine, pixels: undefined }, { target: 3553, level: 2, x: 3, y: 4, width: 5, height: 6, format: 6408, type: 5121, pixels: undefined, srcOffset: 0 });
  const ten = parseTexSubImageArgs([3553, 2, 3, 4, 5, 6, 6408, 5121, pixels, 12]);
  assert.equal(ten.srcOffset, 12);
  assert.throws(() => parseTexSubImageArgs([3553, 0, 0, 0, 1, 1]), /source has no size|Unsupported/);
});

test("dirty mipmap plan narrows each level by half and clamps at the edges", () => {
  const full = mipmapDirtyPlan(64, 32, 4, null, true);
  assert.equal(full.full, true);
  assert.equal(mipmapDirtyPlan(64, 32, 4, { x: 0, y: 0, width: 64, height: 32 }, true).full, true);
  assert.equal(mipmapDirtyPlan(64, 32, 4, { x: 100, y: 100, width: 1, height: 1 }, true), null);

  const plan = mipmapDirtyPlan(64, 32, 4, { x: 10.4, y: 5.2, width: 12, height: 7 }, true);
  assert.equal(plan.full, false);
  assert.deepEqual(plan.rect, { x: 10, y: 5, width: 13, height: 8 });
  assert.deepEqual(plan.levelRects, [
    { level: 1, x: 5, y: 2, width: 7, height: 5 },
    { level: 2, x: 2, y: 1, width: 4, height: 3 },
    { level: 3, x: 1, y: 0, width: 2, height: 2 },
  ]);
});

test("step shader only reads shape at here or the four-neighbour there", () => {
  const reads = [...STEP_FRAGMENT.matchAll(/texelFetch\(\s*u_shape\s*,\s*([A-Za-z_]\w*)\s*,/g)].map((match) => match[1]);
  assert.ok(reads.length > 0);
  for (const coordinate of reads) {
    assert.ok(coordinate === "here" || coordinate === "there", `STEP_FRAGMENT reads u_shape at ${coordinate}; only here and there are allowed`);
  }
  assert.ok(reads.includes("here"));
  assert.ok(reads.includes("there"));
  assert.match(STEP_FRAGMENT, /ivec2 there = clamp\(here \+ offsets\[i\],/);
});

test("fused builder rejects changed shape read counts and can guard bounds", () => {
  const extra = {
    ...SHADERS.step,
    fragment: {
      ...SHADERS.step.fragment,
      code: SHADERS.step.fragment.code.replace(/textureLoad\(u_shape,[^)]*\)/, (call) => `${call} + ${call}`),
    },
  };
  assert.throws(() => buildFusedCompute(SHADERS.shape, extra, "rgba32float"), /expected 2 step shape reads/);

  const missing = {
    ...SHADERS.step,
    fragment: {
      ...SHADERS.step.fragment,
      code: SHADERS.step.fragment.code.replace(/textureLoad\(u_shape,[^)]*\)/, "vec4<f32>(0.0)"),
    },
  };
  assert.throws(() => buildFusedCompute(SHADERS.shape, missing, "rgba32float"), /expected 2 step shape reads/);

  const guarded = buildFusedCompute(SHADERS.shape, SHADERS.step, "rgba32float", { guardShapeBounds: true });
  assert.match(guarded.code, /local\.x >= 18/);
  assert.match(guarded.code, /vec4<f32>\(-999\.0, 999\.0, -999\.0, 999\.0\)/);
});

test("WebGpuContext still exposes packUniforms through its pure helper", () => {
  assert.equal(typeof WebGpuContext.prototype.packUniforms, "function");
  const context = Object.create(WebGpuContext.prototype);
  context.packScratch = new Map();
  const bytes = context.packUniforms({ size: 4, fields: [{ name: "x", type: "f32", offset: 0 }] }, { x: 3 });
  assert.equal(new DataView(bytes.buffer, bytes.byteOffset).getFloat32(0, true), 3);
});
