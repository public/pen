import test from "node:test";
import assert from "node:assert/strict";

import { lendPaper } from "../src/playground/rehearse-pens.js";
import { DEFAULT_SETTINGS } from "../src/playground/settings.js";
import { Fingertip } from "../src/simulation/fingertip.js";
import { addInkedTiles, drainGpuTrash } from "../src/simulation/ink-snapshot.js";
import { GraphiteLayer } from "../src/simulation/graphite.js";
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

test("rubbing graphite goes both ways between its two layers, and ends in the one that is kept", () => {
  const drawn = [];
  const layer = (name) => ({ target: name, textures: [`${name} graphite`, `${name} dust`], makeRoom() {} });
  const simulation = {
    cell: 0.05, page: { width: 100, height: 100 }, paperTarget: { textures: ["paper"] },
    findCells: () => ({ x: 0, y: 0, width: 1, height: 1 }),
    drawWhole: (program, target, area, { u_graphite, u_dust, u_moved }) => drawn.push({ target, u_graphite, u_dust, u_moved }),
  };
  const graphite = Object.assign(Object.create(GraphiteLayer.prototype), { isThere: true, kept: layer("kept"), spare: layer("spare") });

  graphite.lift(simulation, { from: { x: 0, y: 0 }, to: { x: 6, y: 0 }, radius: 5, strength: 1 });
  assert.equal(drawn.length % 2, 0);
  assert.equal(drawn.at(-1).target, "kept");
  drawn.forEach(({ target, u_graphite, u_dust }) => assert.ok(!u_graphite.startsWith(target) && !u_dust.startsWith(target), "never reads what it draws into"));
  assert.ok(Math.abs(drawn.reduce((sum, { u_moved }) => sum + u_moved, 0) - 6) < 1e-9);

  drawn.length = 0;
  graphite.isThere = false;
  graphite.wash(simulation, { from: { x: 0, y: 0 }, to: { x: 6, y: 0 }, radius: 5, strength: 1 });
  assert.equal(drawn.length, 0, "nothing to do on a sheet without graphite");
});

test("a finger smears ink from one texture into the other, ends with the same in both, and never reads what it draws into", () => {
  const drawn = [];
  const target = (name, count = 1) => ({ name, textures: Array.from({ length: count }, (_, index) => `${name} ${index}`) });
  const finger = new Fingertip({ isWebGpu: true, createGpuProgram: (vertex, fragment) => fragment });
  const simulation = {
    page: { width: 100, height: 100 }, paperTarget: target("paper"), state: target("state", 4), spare: target("spare", 4),
    graphite: { isThere: false }, wax: { isThere: false },
    drawWhole: (program, into, area, uniforms, size) => drawn.push({ program, into, uniforms, size }),
  };

  Object.assign(finger.ink, { now: target("skin now", 2), spare: target("skin spare", 2), skinProgram: "skin", smearProgram: "smear" });

  const kept = simulation.state;

  finger.smear(simulation, { from: { x: 0, y: 0 }, to: { x: 6, y: 0 }, radius: 5, strength: 1 }, {});
  assert.equal(simulation.state, kept, "an even number of hops");

  for (const { into, uniforms } of drawn) {
    assert.ok(Object.values(uniforms).every((value) => !into.textures.includes(value)), into.name);
  }

  const smears = drawn.filter(({ program }) => program === "smear");

  assert.ok(Math.abs(smears.reduce((sum, { uniforms }) => sum + uniforms.u_moved, 0) - 6) < 1e-9);
  assert.equal(smears.at(-1).uniforms.u_moved, 0, "the last one only copies");
  assert.ok(drawn.filter(({ program }) => program === "skin").every(({ size }) => size[0] === size[1]), "the skin has a size of its own");
});

test("the sheet that pens rehearse on has all that drawing its ink asks for", () => {
  const sheet = { graphite: Object.assign(Object.create(GraphiteLayer.prototype), { paper: null }) };

  lendPaper(sheet, { paperSurface: "surface", paperStrands: "strands", graphite: { paper: { ...DEFAULT_SETTINGS } } });
  assert.ok(sheet.graphite.describeFlakes(0.05).u_grain.every((value) => value > 0), "the bumps of the paper place the flakes");
});

test("after a change of pen, undo copies the tiles with ink and not the whole sheet", () => {
  const listRuns = () => [-50, -45, -50, -45];
  const simulation = { width: 2560, height: 2560, page: { width: 100, height: 100 }, inkedTiles: { listRuns } };

  assert.deepEqual([...addInkedTiles(simulation, null)], [0]);
  assert.deepEqual([...addInkedTiles(simulation, { tiles: new Map([[7, {}]]) })], [0, 7], "also where there was some before");
});
