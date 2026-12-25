import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function staticImports(file) {
  const text = fs.readFileSync(file, "utf8");
  const found = [];
  for (const match of text.matchAll(/(?:^|\n)\s*(?:import|export)\s+(?:[^'"]*?\s+from\s+)?["']([^"']+)["']/g)) {
    if (!match[1].startsWith(".")) continue;
    found.push(path.resolve(path.dirname(file), match[1]));
  }
  return found;
}

function reachableStatic(start) {
  const seen = new Set();
  const stack = [path.resolve(root, start)];
  while (stack.length > 0) {
    const file = stack.pop();
    if (seen.has(file) || !fs.existsSync(file)) continue;
    seen.add(file);
    for (const next of staticImports(file)) stack.push(next);
  }
  return seen;
}

test("WebGL and SVG entry modules do not statically import WebGPU code", () => {
  const entries = [
    "src/simulation/ink-snapshot.js",
    "src/playground/svg-export.js",
    "src/playground/saving.js",
    "src/playground/finer-sheet.js",
    "src/playground/model-overlay.js",
    "src/playground/main.js",
  ];
  for (const entry of entries) {
    const files = [...reachableStatic(entry)].map((file) => path.relative(root, file));
    assert.ok(!files.some((file) => file.startsWith("src/webgpu/")), `${entry} statically reaches WebGPU code: ${files.filter((file) => file.startsWith("src/webgpu/")).join(", ")}`);
    assert.ok(!files.includes("src/webgpu/shaders.js"), `${entry} statically loads shaders.js`);
  }
});
