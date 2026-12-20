import test from "node:test";
import assert from "node:assert/strict";

import { WebGpuContext } from "../src/webgpu/context.js";
import { createPipelineChecked } from "../src/webgpu/errors.js";
import { programSources } from "../src/webgpu/program-sources.js";

if (typeof globalThis.GPUShaderStage === "undefined") {
  globalThis.GPUShaderStage = { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 };
}

function fakeDevice({ rejectCompute = false, storageTextures = 8, compilationErrors = [] } = {}) {
  const listeners = new Map();
  const scopes = [];
  const warnings = [];
  const device = {
    listeners,
    scopes,
    limits: {
      minUniformBufferOffsetAlignment: 256,
      maxStorageTexturesPerShaderStage: storageTextures,
    },
    features: new Set(),
    queue: {},
    createBindGroupLayout: (descriptor) => ({ descriptor }),
    createPipelineLayout: (descriptor) => ({ descriptor }),
    createBindGroup: (descriptor) => ({ descriptor }),
    createShaderModule: (descriptor) => ({
      label: descriptor.label,
      code: descriptor.code,
      getCompilationInfo: async () => ({ messages: compilationErrors }),
    }),
    createComputePipelineAsync: async (descriptor) => {
      if (rejectCompute) throw new Error(`rejected ${descriptor.label}`);
      return { descriptor };
    },
    createRenderPipeline: (descriptor) => ({ descriptor }),
    pushErrorScope: () => { scopes.push("push"); },
    async popErrorScope() {
      scopes.push("pop");
      return null;
    },
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(listener);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    dispatch(type, event) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
  };
  return device;
}

function texturesFor(context, program, values = {}) {
  const texture = context.createTexture();
  const meta = context.getMeta(texture);
  meta.format = "rgba32float";
  meta.filter = context.NEAREST;
  meta.isCube = false;
  meta.raw = {};
  for (const entry of program.fragmentBindings.byBinding.values()) {
    values[entry.name] = texture;
  }
  values.u_wetNow = texture;
  values.u_wetBefore = texture;
  return values;
}

function programFor(context, label) {
  const source = programSources().find((pair) => pair.label === label);
  assert.ok(source, `missing program source ${label}`);
  return context.createGpuProgram(source.vertex, source.fragment);
}

test("createPipelineChecked rejects on async compute pipeline failure and pops its error scope", async () => {
  const device = fakeDevice({ rejectCompute: true });
  await assert.rejects(createPipelineChecked(device, { label: "bad" }, "compute"), /rejected bad/);
  assert.deepEqual(device.scopes, ["push", "pop"]);
});

test("a rejected split compute pipeline switches the context to render passes", async () => {
  const device = fakeDevice({ rejectCompute: true, storageTextures: 4 });
  const warnings = [];
  const context = new WebGpuContext(device, {}, {}, {}, "bgra8unorm", { warn: (...args) => warnings.push(args.join(" ")) });
  const program = programFor(context, "shape");
  const values = texturesFor(context, program);

  assert.equal(context.getSplitPipeline(program, values, "rgba32float", "shape"), null);
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(context.splitComputeReady, false);
  assert.ok(warnings.some((line) => /split shape compute pipeline failed/.test(line)));
  assert.equal(context.canSplitShape(context.TRIANGLE_STRIP, 4, 1, { ...values, u_firstTile: [0, 0], u_tilesAcross: 1 }), false);
});

test("a rejected fused compute pipeline switches the context to render passes", async () => {
  const device = fakeDevice({ rejectCompute: true, storageTextures: 8 });
  const warnings = [];
  const context = new WebGpuContext(device, {}, {}, {}, "bgra8unorm", { warn: (...args) => warnings.push(args.join(" ")) });
  const shape = programFor(context, "shape");
  const step = programFor(context, "step");
  const values = texturesFor(context, shape);
  texturesFor(context, step, values);

  assert.equal(context.getFusedPipeline(shape, values, step, values, "rgba32float"), null);
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(context.computeReady, false);
  assert.ok(warnings.some((line) => /fused compute pipeline failed/.test(line)));
});

test("uncaptured WebGPU errors are logged once per message and shown once", () => {
  const device = fakeDevice();
  const warnings = [];
  const problems = [];
  const context = new WebGpuContext(device, {}, {}, {}, "bgra8unorm", {
    warn: (...args) => warnings.push(args.join(" ")),
    onProblem: (message) => problems.push(message),
  });
  assert.ok(context);

  device.dispatch("uncapturederror", { error: new Error("first validation error") });
  device.dispatch("uncapturederror", { error: new Error("first validation error") });
  device.dispatch("uncapturederror", { error: new Error("second validation error") });

  assert.equal(warnings.length, 2);
  assert.ok(warnings[0].includes("first validation error"));
  assert.ok(warnings[1].includes("second validation error"));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /WebGPU reported a graphics error/);
});

test("shader compile errors are logged with the label and shown once", async () => {
  const device = fakeDevice({
    compilationErrors: [{ type: "error", lineNum: 3, linePos: 7, message: "unknown identifier" }],
  });
  const warnings = [];
  const problems = [];
  const context = new WebGpuContext(device, {}, {}, {}, "bgra8unorm", {
    warn: (...args) => warnings.push(args.join(" ")),
    onProblem: (message) => problems.push(message),
  });

  context.createShaderModuleTracked({ label: "broken.fs", code: "fn main() {}" });
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.ok(warnings.some((line) => line.includes("broken.fs:3:7 unknown identifier")));
  assert.equal(problems.length, 1);
});
