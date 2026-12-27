import test from "node:test";
import assert from "node:assert/strict";

import { programSources } from "../src/webgpu/program-sources.js";

// GLSL wants a name declared above its first use. The WebGPU translation gathers the uniforms first and lets a late one pass,
// so only WebGL fails, and only in a browser.
test("every uniform of every shader is declared above its first use", () => {
  for (const { label, vertex, fragment } of programSources()) {
    for (const source of [vertex, fragment]) {
      const code = source.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, "");
      const seen = new Set();

      for (const { 0: name, index } of code.matchAll(/\bu_\w+/g)) {
        if (!seen.has(name)) {
          seen.add(name);
          assert.match(code.slice(0, index), /\buniform\s+(?:(?:lowp|mediump|highp)\s+)?\w+\s+(?:\w+(?:\[[^\]]*\])?\s*,\s*)*$/, `${label} uses ${name} above its declaration`);
        }
      }
    }
  }
});
