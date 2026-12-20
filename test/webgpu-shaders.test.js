import test from "node:test";
import assert from "node:assert/strict";

import { SHADERS, SHADER_HASHES } from "../src/webgpu/shaders.js";
import { hashProgram } from "../src/webgpu/hash.js";
import { programSources } from "../src/webgpu/program-sources.js";

test("every GLSL program has a matching WebGPU translation", () => {
  const sources = programSources();
  const labels = new Map();
  const hashes = new Map();

  for (const { label, vertex, fragment } of sources) {
    const hash = hashProgram(vertex, fragment);

    assert.ok(!labels.has(label), `duplicate program label ${label}`);
    assert.equal(
      SHADER_HASHES[hash],
      label,
      `No WebGPU translation for ${label}. Run "npm run translate-shaders" and commit src/webgpu/shaders.js.`,
    );
    assert.ok(SHADERS[label], `SHADERS is missing ${label}; run "npm run translate-shaders".`);
    assert.equal(typeof SHADERS[label].vertex.code, "string", `${label} vertex code is missing`);
    assert.equal(typeof SHADERS[label].fragment.code, "string", `${label} fragment code is missing`);
    assert.ok(!hashes.has(hash), `${label} has the same hash as ${hashes.get(hash)}`);
    labels.set(label, hash);
    hashes.set(hash, label);
  }

  for (const [hash, label] of Object.entries(SHADER_HASHES)) {
    assert.equal(labels.get(label), hash, `SHADER_HASHES has a stale entry for ${label}; run "npm run translate-shaders".`);
  }

  assert.deepEqual(Object.keys(SHADERS).sort(), [...labels.keys()].sort(), "SHADERS has extra or missing programs");
  assert.equal(Object.keys(SHADER_HASHES).length, sources.length, "SHADER_HASHES has extra or missing entries");
});

test("uniform arrays in every shader use 16-byte element strides and no layout extension", () => {
  for (const [label, program] of Object.entries(SHADERS)) {
    for (const stage of ["vertex", "fragment"]) {
      const shader = program[stage];
      assert.ok(!/requires\s+uniform_buffer_standard_layout/.test(shader.code), `${label}.${stage} requires the non-portable uniform layout extension`);
      for (const field of shader.uniform?.fields ?? []) {
        if (field.type !== "array") continue;
        assert.equal(field.stride % 16, 0, `${label}.${stage}.${field.name} has uniform array stride ${field.stride}; core WGSL needs a multiple of 16`);
      }
    }
  }
});

test("paper height passes its bands as vec4 arrays packed like WebGL uniform4fv", async () => {
  const { WebGpuContext } = await import("../src/webgpu/context.js");
  const context = Object.create(WebGpuContext.prototype);
  context.packScratch = new Map();
  const field = (name, offset) => ({ name, type: "array", offset, stride: 16, count: 2, elemKind: "vec4f" });
  const meta = { fields: [field("u_pileBands", 0), field("u_topBands", 32)], size: 64 };
  const bands = [1, 2, 3, 4, 5, 6, 7, 8];
  const bytes = context.packUniforms(meta, { u_pileBands: bands, u_topBands: bands.map((x) => x * 10) });
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(view.getFloat32(0, true), 1);
  assert.equal(view.getFloat32(12, true), 4);
  assert.equal(view.getFloat32(16, true), 5);
  assert.equal(view.getFloat32(28, true), 8);
  assert.equal(view.getFloat32(32, true), 10);
  assert.equal(view.getFloat32(44, true), 40);
  assert.equal(view.getFloat32(48, true), 50);
  assert.equal(view.getFloat32(60, true), 80);
});
