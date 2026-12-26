/**
 * Gets the graphics card ready for a pen's first touch, so that touch does not wait for shaders to compile.
 *
 * Both backends finish compiling when something is first drawn, and the solver's shaders take seconds. Here each pen
 * writes on a scratch sheet a few cm wide first. WebGPU only asks for the pipelines, which the browser compiles in the
 * background. WebGL has no way to ask, so the scratch sheet is really drawn, while the page is still starting.
 * Going through the same code as real ink keeps the two from drifting apart.
 */
import { PEN_PRESETS } from "../presets/pen-presets.js";
import { deleteTarget } from "../simulation/gl.js";
import { describeInkPhysics } from "../simulation/ink-properties.js";
import { InkSimulation } from "../simulation/ink-simulation.js";
import { findFootprint, putPenDown } from "../simulation/pen-contact.js";
import { PENS } from "../simulation/pens.js";

const PAGE = { width: 40, height: 30 };
const DETAIL = 512;
const FRAME_SECONDS = 1 / 60;
const PRESSURE = 0.5;
const FENCE_POLL_MS = 4;
/** A compile that never answers must not keep the ink waiting. */
const LONGEST_WAIT_MS = 15000;

/** One preset for each kind of pen and wet tool, as inks of the same kind share their pipelines. */
export function listKindsOfPen(presets = PEN_PRESETS) {
  const kinds = new Map();

  for (const { values } of presets) {
    const settings = { pen: "fountain-pen", wetTool: "none", ...values };
    const kind = `${settings.pen}:${settings.wetTool}`;

    if (!kinds.has(kind)) {
      kinds.set(kind, settings);
    }
  }

  return [...kinds.values()];
}

function touchSheet(sheet, settings) {
  const medium = PENS[settings.pen];
  const from = { x: -3, y: 0 };
  const to = { x: 3, y: 0 };

  if (settings.wetTool === "water") {
    sheet.applyWetStroke({ mode: "water", from, to, seconds: FRAME_SECONDS, radius: 2, amount: 1 });
  } else if (settings.wetTool === "blow") {
    sheet.setBlow({ from, to, radius: 2, strength: 1 });
  } else {
    if (medium.isWet) {
      // Smudge and the eraser do more to a sheet with graphite and wax on it.
      sheet.graphite.makeRoom();
      sheet.wax.makeRoom();
    }

    putPenDown(sheet, findFootprint(medium, settings, PRESSURE, 0), from, to, FRAME_SECONDS, PRESSURE);
  }

  return { physics: describeInkPhysics(settings), delivery: medium.delivery(settings) };
}

/** The paper is only looked at, and making another would take as long as the first. */
export function lendPaper(sheet, simulation) {
  sheet.paperSurface = simulation.paperSurface;
  sheet.paperStrands = simulation.paperStrands;
  sheet.graphite.paper = simulation.graphite.paper;
}

function makeScratchSheet(gl, simulation) {
  const sheet = new InkSimulation(gl);

  sheet.setSheet(PAGE, DETAIL);
  lendPaper(sheet, simulation);

  return sheet;
}

export function deleteScratchSheet(gl, sheet) {
  const { wetTiles } = sheet;

  sheet.cover.release();
  sheet.graphite.clear();
  sheet.wax.clear();
  sheet.finish.clear();
  sheet.drying.clear();
  sheet.fingertip.release();

  for (const target of [
    sheet.state, sheet.spare, sheet.dents, sheet.shape, sheet.spareShape, sheet.paperTarget, sheet.contactTarget, sheet.opticsTarget,
    wetTiles.blocks, wetTiles.now, wetTiles.before,
  ]) {
    deleteTarget(gl, target);
  }
}

function waitFor(promise) {
  let timer = 0;
  const limit = new Promise((resolve) => {
    timer = setTimeout(resolve, LONGEST_WAIT_MS);
  });

  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

/** Settles once the graphics card has done all it was given so far, without stopping the page. */
function waitForGraphicsCard(gl) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);

  gl.flush();

  return new Promise((resolve) => {
    const look = () => {
      if (!fence || gl.isContextLost() || gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED) {
        gl.deleteSync(fence);
        resolve();
      } else {
        setTimeout(look, FENCE_POLL_MS);
      }
    };

    setTimeout(look, FENCE_POLL_MS);
  });
}

function rehearse(gl, draw) {
  if (gl.isWebGpu) {
    return gl.rehearse(draw);
  }

  draw();

  return waitForGraphicsCard(gl);
}

/**
 * `settings` are those of the pen in use, which goes first. `ready` settles once ink can land without a stall, and
 * `finished` after every other kind of pen has had its turn. In WebGL the others would stop a line being drawn
 * meanwhile, so there `ready` waits for them too. `sooner` is what was asked for already, which this pen may share.
 */
export function rehearsePens({ gl, simulation, renderer, settings, describeScene, sooner = null }) {
  const sheet = makeScratchSheet(gl, simulation);
  let previous = null;

  const write = (penSettings) => rehearse(gl, () => {
    if (previous) {
      // Another pen on the same sheet also fixes the looks of the ink that is already there.
      sheet.keepInk(previous.settings, previous.physics, previous.delivery);
    }

    const { physics, delivery } = touchSheet(sheet, penSettings);
    const area = sheet.advance(FRAME_SECONDS, 2, physics, delivery);

    sheet.updateOptics(area, penSettings);
    renderer.rehearseInk(sheet, describeScene());
    previous = { settings: penSettings, physics, delivery };
  });

  const first = waitFor(Promise.all([sooner, write({ ...settings })]));
  const finished = first.then(async () => {
    try {
      for (const kind of listKindsOfPen()) {
        await waitFor(write({ ...settings, ...kind }));
      }
    } finally {
      deleteScratchSheet(gl, sheet);
    }
  });

  return { ready: gl.isWebGpu ? first : finished, finished };
}
