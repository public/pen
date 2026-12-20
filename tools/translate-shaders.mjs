/** Translates every GLSL program in src/webgpu/program-sources.js to WGSL and rewrites src/webgpu/shaders.js. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import glslangInit from "@webgpu/glslang";
import { parseSpirv, validate, writeWgsl } from "naga-wasm";
import { hashProgram } from "../src/webgpu/hash.js";
import { programSources } from "../src/webgpu/program-sources.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const glslang = glslangInit();

function wgslLayout(type) {
  // returns { align, size, stride? , kind?, elem? }
  const t = type.trim();
  if (t === "f32" || t === "i32" || t === "u32") return { align: 4, size: 4, kind: t };
  if (t === "bool") return { align: 4, size: 4, kind: "u32" };
  const v = t.match(/^vec([234])<f32>$/);
  if (v) { const n = Number(v[1]); return { align: n === 2 ? 8 : 16, size: n * 4, kind: `vec${n}f` }; }
  const a = t.match(/^array<(.+),\s*(\d+)>$/);
  if (a) {
    const inner = wgslLayout(a[1]);
    // Uniform array members start 16-byte aligned, but elements are tightly strided by their own alignment.
    const stride = Math.ceil(inner.size / inner.align) * inner.align;
    return { align: Math.max(16, inner.align), size: stride * Number(a[2]), kind: "array", elem: inner, stride, count: Number(a[2]), elemType: a[1] };
  }
  throw new Error(`unknown WGSL type ${type}`);
}

function parseUniformStruct(code) {
  const m = code.match(/struct\s+Uniforms\s*\{([\s\S]*?)\}/);
  if (!m) return null;
  const fields = [];
  let offset = 0;
  let maxAlign = 1;
  for (const part of m[1].split(/\n/)) {
    const line = part.trim().replace(/,$/, "");
    if (!line) continue;
    const f = line.match(/^(\w+)\s*:\s*(.+?)\s*,?$/);
    if (!f) throw new Error(`bad struct field ${line}`);
    const layout = wgslLayout(f[2]);
    offset = Math.ceil(offset / layout.align) * layout.align;
    fields.push({ name: f[1], type: layout.kind, wgslType: f[2], offset, ...(layout.stride ? { stride: layout.stride, count: layout.count, elemType: layout.elemType, elemKind: layout.elem.kind } : {}) });
    offset += layout.size;
    maxAlign = Math.max(maxAlign, layout.align);
  }
  const size = Math.ceil(offset / maxAlign) * maxAlign;
  return { name: "Uniforms", fields, size };
}

function translate({ name, stage, src, vertexOutMap = null, fragmentOutCount = 0 }) {
  const group = stage === "vertex" ? 1 : 0;
  let s = String(src);
  if (name.startsWith('paperSlope')) s = s.replace(/\(texel \+ 2048\) % 2048/g, '(texel + 2048) & 2047');
  if (!s.includes("#version 300 es")) throw new Error(`${name}: missing #version 300 es`);
  s = s.replace("#version 300 es", "#version 450");
  s = s.replace(/^precision\s+.*?;\s*$/gm, "");
  s = s.replace(/\bgl_VertexID\b/g, "gl_VertexIndex").replace(/\bgl_InstanceID\b/g, "gl_InstanceIndex");
  // `shared` is a reserved memory qualifier in Vulkan GLSL.
  s = s.replace(/\bshared\b/g, "sharedCoverage");
  // GLSL 450 requires const mat3 initializers to be constant expressions; fold inverse(mat3(...)).
  s = s.replace(/inverse\(mat3\(([^)]*)\)\)/g, (m, nums) => {
    const v = nums.split(",").map((x) => Number(x.trim()));
    // GLSL mat3 arguments are column-major.
    const G = [
      [v[0], v[3], v[6]],
      [v[1], v[4], v[7]],
      [v[2], v[5], v[8]],
    ];
    const [[a, b, c], [d, e, f], [g, h, i]] = G;
    const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
    const D = -(b * i - c * h), E = a * i - c * g, F = -(a * h - b * g);
    const H2 = b * f - c * e, I = -(a * f - c * d), J = a * e - b * d;
    const det = a * A + b * B + c * C;
    // Inverse rows are [A,D,H2], [B,E,I], [C,F,J]; GLSL wants them as columns.
    const inv = [
      A / det, B / det, C / det,
      D / det, E / det, F / det,
      H2 / det, I / det, J / det,
    ];
    return `mat3(${inv.map((x) => x.toFixed(10)).join(", ")})`;
  });

  // Collect and assign varyings / outputs.
  const varNames = [];
  if (stage === "vertex") {
    s = s.replace(/^(?:flat\s+)?(in|out)\s+([a-zA-Z0-9_]+(?:\s*\[[^\]]*\])?)\s+(\w+)\s*;$/gm, (m, dir, type, nm) => {
      if (dir === "in") return m; // attributes already have explicit layout(location=...) in sources
      const loc = varNames.length;
      varNames.push(nm);
      return `${/^flat/.test(m) ? "flat " : ""}layout(location=${loc}) out ${type} ${nm};`;
    });
    if (vertexOutMap === null) vertexOutMap = new Map(varNames.map((n, i) => [n, i]));
  } else {
    let outIndex = 0;
    s = s.replace(/^(flat\s+)?(layout\(location\s*=\s*(\d+)\)\s+)?(in|out)\s+([a-zA-Z0-9_]+(?:\s*\[[^\]]*\])?)\s+(\w+)\s*;$/gm, (m, flat, locPart, locNum, dir, type, nm) => {
      if (dir === "in") {
        if (!vertexOutMap || !vertexOutMap.has(nm)) throw new Error(`${name}: fragment input ${nm} has no vertex output (${[...(vertexOutMap?.keys() ?? [])]})`);
        const loc = vertexOutMap.get(nm);
        return `${flat ?? ""}layout(location=${loc}) in ${type} ${nm};`;
      }
      const loc = locPart ? Number(locNum) : outIndex++;
      if (!locPart) outIndex = Math.max(outIndex, loc + 1);
      return `${flat ?? ""}layout(location=${loc}) out ${type} ${nm};`;
    });
  }

  // Texture render passes use drawBuffers? no.

  // Sampler-typed helper function parameters -> separate texture + sampler parameters.
  const helperFunctions = [];
  s = s.replace(/\b(\w+)\s+(\w+)\s*\(\s*sampler(2D|Cube)\s+(\w+)\s*,/g, (m, ret, fn, kind, param) => {
    helperFunctions.push({ fn, kind, param });
    return `${ret} ${fn}(texture${kind} ${param}_tex, sampler ${param}_sampler,`;
  });
  // Rewrite uses of sampler parameters inside their function (names are unique enough in these shaders).
  for (const { kind, param } of helperFunctions) {
    for (const fn of ["texture", "textureLod", "texelFetch", "textureSize", "textureGrad"]) {
      s = s.replace(new RegExp(`\\b${fn}\\(\\s*${param}\\s*,`, "g"), `${fn}(sampler${kind}(${param}_tex, ${param}_sampler),`);
    }
  }
  // Rewrite call sites to those helpers by inserting the matching sampler for the first argument.
  for (const { fn } of helperFunctions) {
    s = s.replace(new RegExp(`\\b${fn}\\(\\s*([a-zA-Z0-9_]+)\\s*,`, "g"), (m, arg) => `${fn}(${arg}, ${arg}_sampler,`);
  }

  // Separate sampler declarations.
  const textures = [];
  let binding = 1;
  s = s.replace(/^uniform\s+(sampler2D|samplerCube)\s+(\w+)\s*;\s*$/gm, (m, kind, nm) => {
    const texBinding = binding++;
    const sampBinding = binding++;
    const wgslKind = kind === "samplerCube" ? "Cube" : "2D";
    textures.push({ name: nm, binding: texBinding, samplerBinding: sampBinding, kind: wgslKind });
    return `layout(set=${group}, binding=${texBinding}) uniform texture${wgslKind} ${nm};\nlayout(set=${group}, binding=${sampBinding}) uniform sampler ${nm}_sampler;`;
  });
  for (const { name: nm, kind } of textures) {
    for (const fn of ["texture", "textureLod", "texelFetch", "textureSize", "textureGrad"]) {
      s = s.replace(new RegExp(`\\b${fn}\\(\\s*${nm}\\s*,`, "g"), `${fn}(sampler${kind}(${nm}, ${nm}_sampler),`);
    }
  }

  // Individual uniform declarations -> one uniform block.
  const uniformDecls = [];
  const uniformRe = /^uniform\s+(?!sampler)([a-zA-Z0-9_]+)\s+([a-zA-Z0-9_]+)((?:\s*\[[^\]]*\])?)\s*;\s*$/gm;
  s = s.replace(uniformRe, (m, type, nm, arr) => {
    uniformDecls.push({ type, name: nm, arr: arr.replace(/\s+/g, "") });
    return "";
  });
  const hasUniforms = uniformDecls.length > 0;
  if (hasUniforms) {
    const fields = uniformDecls.map((u) => `  ${u.type} ${u.name}${u.arr};`).join("\n");
    // Insert after #version 450
    s = s.replace("#version 450\n", `#version 450\nlayout(set=${group}, binding=0) uniform Uniforms {\n${fields}\n};\n`);
  }

  let spirv;
  try {
    spirv = glslang.compileGLSL(s, stage);
  } catch (e) {
    const msg = e.message || String(e);
    throw new Error(`${name} glslang failed: ${msg}\n----- GLSL -----\n${s}`);
  }
  let wgsl;
  try {
    const mod = parseSpirv(spirv);
    const info = validate(mod);
    wgsl = writeWgsl(mod, info);
  } catch (e) {
    throw new Error(`${name} naga failed: ${e.formatted || e.message || e}\n----- GLSL -----\n${s}\n----- WGSL -----\n${wgsl ?? ''}`);
  }
  let uniform;
  try { uniform = parseUniformStruct(wgsl); } catch(e) { throw new Error(`${name} layout failed: ${e.message}\n${wgsl.match(/struct Uniforms[\s\S]*?\}/)?.[0]}`); }
  return {
    code: wgsl,
    ...(uniform ? { uniform } : {}),
    textures,
    hasUniforms,
  };
}

const out = {};
const sources = {};
let failed = false;

function translateWithVertexMap({ name, stage, src, vertexOutMap }) {
  // Derive the varying locations in declaration order, matching the vertex stage's generated outputs.
  const names = [];
  const re = /^(?:flat\s+)?out\s+([a-zA-Z0-9_]+(?:\s*\[[^\]]*\])?)\s+(\w+)\s*;$/gm;
  let m;
  while ((m = re.exec(String(src))) !== null) names.push(m[2]);
  const map = new Map(names.map((n, i) => [n, i]));
  return { result: translate({ name, stage, src, vertexOutMap: map }), map };
}

for (const { label, vertex, fragment } of programSources()) {
  try {
    sources[label] = [vertex, fragment];
    const vertexOut = translateWithVertexMap({ name: label + ".vs", stage: "vertex", src: vertex, vertexOutMap: null });
    const fragmentOut = translate({ name: label + ".fs", stage: "fragment", src: fragment, vertexOutMap: vertexOut.map });
    out[label] = { vertex: vertexOut.result, fragment: fragmentOut };
    console.log("OK", label, `vs:${vertexOut.result.code.length} fs:${fragmentOut.code.length}`);
  } catch (e) {
    failed = true;
    console.error("FAIL", label, String(e.message || e).slice(0, 5000));
  }
}

// Canvas-drawn overlay uses WebGPU's top-left fragCoord; flip to the scene's bottom-left math.
if (out.modelOverlay) {
  const code = out.modelOverlay.fragment.code;
  const uniformMatch = code.match(/@group\(0\) @binding\(0\)\nvar<uniform> (\w+): Uniforms;/);
  if (!uniformMatch) throw new Error("modelOverlay: uniform variable not found");
  const flipped = code.replace(
    "gl_FragCoord_1 = gl_FragCoord;",
    `gl_FragCoord_1 = vec4<f32>(gl_FragCoord.x, ${uniformMatch[1]}.u_canvasSize.y - gl_FragCoord.y, gl_FragCoord.z, gl_FragCoord.w);`,
  );
  if (flipped === code) throw new Error("modelOverlay: fragment entry not found for Y flip");
  out.modelOverlay.fragment.code = flipped;
}

if (failed) {
  console.error("Translation failed; src/webgpu/shaders.js was not changed.");
  process.exit(1);
}

const lines = [
  "// Generated by tools/translate-shaders.mjs (glslang -> SPIR-V -> naga -> WGSL). Do not edit by hand.",
  "export const SHADERS = {",
];
for (const [label, stages] of Object.entries(out)) {
  lines.push(`  ${JSON.stringify(label)}: {`);
  for (const stage of ["vertex", "fragment"]) {
    const s = stages[stage];
    lines.push(`    ${stage}: {`);
    lines.push(`      code: ${JSON.stringify(s.code)},`);
    lines.push(`      hasUniforms: ${s.hasUniforms ? "true" : "false"},`);
    if (s.uniform) lines.push(`      uniform: ${JSON.stringify(s.uniform)},`);
    lines.push(`      textures: ${JSON.stringify(s.textures)},`);
    lines.push(`    },`);
  }
  lines.push(`  },`);
}
lines.push("};");
lines.push("export const SHADER_HASHES = {");
for (const label of Object.keys(out)) {
  const [vertex, fragment] = sources[label];
  lines.push(`  ${JSON.stringify(hashProgram(vertex, fragment))}: ${JSON.stringify(label)},`);
}
lines.push("};");
fs.mkdirSync(path.join(root, "src/webgpu"), { recursive: true });
fs.writeFileSync(path.join(root, "src/webgpu/shaders.js"), lines.join("\n") + "\n");
console.log("wrote src/webgpu/shaders.js", fs.statSync(path.join(root, "src/webgpu/shaders.js")).size, "labels", Object.keys(out).length);
