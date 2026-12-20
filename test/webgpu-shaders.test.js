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
