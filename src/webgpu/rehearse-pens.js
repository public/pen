/**
 * Gets the pipelines ready that a pen's first touch needs, so that touch does not wait for them.
 *
 * WebGPU compiles a pipeline when it is first drawn with, and the solver's take seconds. Here each pen writes on a
 * scratch sheet a few cm wide while the context rehearses: its draws only ask for their pipelines, which the
 * browser then compiles in the background. Going through the same code as real ink keeps the two from drifting apart.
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
    putPenDown(sheet, findFootprint(medium, settings, PRESSURE, 0), from, to, FRAME_SECONDS, PRESSURE);
  }

  return { physics: describeInkPhysics(settings), delivery: medium.delivery(settings) };
}

function makeScratchSheet(gl, simulation) {
  const sheet = new InkSimulation(gl);

  sheet.setSheet(PAGE, DETAIL);
  // The paper is only looked at, and making another would take as long as the first.
  sheet.paperSurface = simulation.paperSurface;
  sheet.paperStrands = simulation.paperStrands;

  return sheet;
}

function deleteScratchSheet(gl, sheet) {
  const { wetTiles } = sheet;

  sheet.cover.release();
  sheet.finish.clear();
  sheet.drying.clear();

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

/**
 * `settings` are those of the pen in use, which goes first: `ready` settles once its pipelines are compiled.
 * `finished` settles after every other kind of pen has had its turn.
 */
export function rehearsePens({ gl, simulation, renderer, settings, describeScene }) {
  const sheet = makeScratchSheet(gl, simulation);
  let previous = null;

  const write = (penSettings) => gl.rehearse(() => {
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

  const ready = waitFor(write({ ...settings }));
  const finished = ready.then(async () => {
    try {
      for (const kind of listKindsOfPen()) {
        await waitFor(write({ ...settings, ...kind }));
      }
    } finally {
      deleteScratchSheet(gl, sheet);
    }
  });

  return { ready, finished };
}
