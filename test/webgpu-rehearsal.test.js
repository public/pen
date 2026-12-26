import test from "node:test";
import assert from "node:assert/strict";

import { stepInk } from "../src/playground/ink-step.js";
import { PENS } from "../src/simulation/pens.js";
import { WebGpuContext } from "../src/webgpu/context.js";
import { listKindsOfPen } from "../src/playground/rehearse-pens.js";

function rehearsingContext(device = {}) {
  const context = Object.create(WebGpuContext.prototype);

  return Object.assign(context, { device, rehearsal: null, pendingShape: null, renderPipelinePromises: new Map(), enabled: new Set(), blend: {}, colorWriteMask: 15 });
}

test("a rehearsal puts back the uniforms of the programs it touched, even when it fails", async () => {
  const context = rehearsingContext();
  const used = { pendingUniforms: { u_water: "real" } };
  const unused = { pendingUniforms: null };

  await context.rehearse(() => {
    context.setUniforms(used, { u_water: "scratch", u_extra: 1 });
    context.setUniforms(unused, { u_water: "scratch" });
    assert.deepEqual(used.pendingUniforms, { u_water: "scratch", u_extra: 1 });
  });
  assert.deepEqual(used.pendingUniforms, { u_water: "real" });
  assert.equal(unused.pendingUniforms, null);

  assert.throws(() => context.rehearse(() => {
    context.setUniforms(used, { u_water: "scratch" });
    throw new Error("no");
  }), /no/);
  assert.deepEqual(used.pendingUniforms, { u_water: "real" });
  assert.equal(context.rehearsal, null);
});

test("a rehearsal puts back the drawing state it changed", async () => {
  const context = rehearsingContext();

  context.blend = { srcRGB: 1 };
  await context.rehearse(() => {
    context.enable(5);
    context.blendFunc(7, 8);
    context.colorMask(true, false, false, false);
  });
  assert.deepEqual(context.blend, { srcRGB: 1 });
  assert.equal(context.enabled.size, 0);
  assert.equal(context.colorWriteMask, 15);
});

test("MAX blending always uses the factors WebGPU accepts, whatever an earlier draw left set", () => {
  const context = rehearsingContext();

  Object.assign(context, { BLEND: 1, ZERO: 0, ONE: 2, ONE_MINUS_DST_ALPHA: 3, FUNC_ADD: 4, MAX: 5 });
  context.enable(context.BLEND);
  context.blendFunc(context.ONE_MINUS_DST_ALPHA, context.ZERO);
  context.blendEquationSeparate(context.FUNC_ADD, context.MAX);
  assert.deepEqual(context.getBlendState(), {
    color: { srcFactor: "one-minus-dst-alpha", dstFactor: "zero", operation: "add" },
    alpha: { srcFactor: "one", dstFactor: "one", operation: "max" },
  });
});

test("a prepared pipeline is compiled once, kept for the real draw, and left out when it fails", async () => {
  let compiled = 0;
  const context = rehearsingContext({
    createRenderPipelineAsync: async ({ label }) => {
      compiled += 1;
      if (label === "bad") throw new Error("invalid");
      return `pipeline ${label}`;
    },
  });
  const program = { pipelineKeys: new Map() };

  await Promise.all([
    context.prepareRenderPipeline(program, "good", { label: "good" }, { fragmentLayout: 1 }),
    context.prepareRenderPipeline(program, "good", { label: "good" }, { fragmentLayout: 1 }),
    context.prepareRenderPipeline(program, "bad", { label: "bad" }, {}),
  ]);
  assert.equal(compiled, 2);
  assert.deepEqual([...program.pipelineKeys], [["good", { pipeline: "pipeline good", fragmentLayout: 1 }]]);
  assert.equal(context.renderPipelinePromises.size, 0);
});

test("every kind of pen and wet tool is rehearsed once", () => {
  const kinds = listKindsOfPen().map(({ pen, wetTool }) => `${pen}:${wetTool}`);

  assert.equal(new Set(kinds).size, kinds.length);
  for (const [pen, { work }] of Object.entries(PENS)) {
    // Water and blow put down no nib, so they are rehearsed as wet tools.
    assert.ok(kinds.includes(work ? `fountain-pen:${pen}` : `${pen}:none`), `${pen} is not rehearsed`);
  }
});

test("ink waits while pipelines compile, but not past the room for its touches", () => {
  let advanced = 0;
  const sheet = {
    inkIsWaiting: true,
    quality: { steps: 2 },
    lastTool: null,
    lastMedium: { delivery: () => ({}) },
    describeTool: () => ({}),
    simulation: { stampCount: 100, advance: () => { advanced += 1; return null; } },
  };

  assert.equal(stepInk(sheet, 1 / 60), false);
  assert.equal(advanced, 0);
  sheet.simulation.stampCount = 7000;
  stepInk(sheet, 1 / 60);
  assert.equal(advanced, 1);
  sheet.simulation.stampCount = 100;
  stepInk(sheet, 0, { now: true });
  assert.equal(advanced, 2, "nor when another pen is about to touch the sheet");
  sheet.inkIsWaiting = false;
  assert.equal(stepInk(sheet, 1 / 20), true);
  assert.equal(advanced, 3);
});
