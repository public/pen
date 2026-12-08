// Draws the same straight line at every quality level and measures the dye left across it once dry.
// Usage in the page: (await import("/visual-tests/compare-quality.js")).compareQuality({ edgeDarkening: 0 })
// Open the page at 127.0.0.1 to keep it away from the settings saved for localhost.

import { loadFromPage } from "./load-version.js";

const { DEFAULT_SETTINGS, QUALITY_LEVELS, describeInkPhysics } = await loadFromPage("settings");

const { playground } = window.penPlayground;

const LINE_MM = 16;
const PEN_SPEED = 30;
const DRYING_SECONDS = 40;
const BAND_MM = 0.05;
const BANDS = 8;
// Off the grid's own directions, so cells fall at every distance from the middle of the line.
const DIRECTION = { x: Math.cos(0.15), y: Math.sin(0.15) };

function drawLine(settings, steps, physicsChanges) {
  const { simulation, medium } = playground;
  const physics = { ...describeInkPhysics(settings), ...physicsChanges };
  const delivery = medium.delivery(settings);
  const frames = Math.round((LINE_MM / PEN_SPEED) * 60);

  for (let frame = 0; frame < frames + DRYING_SECONDS * 60; frame += 1) {
    if (frame < frames) {
      const from = (frame / frames - 0.5) * LINE_MM;
      const to = ((frame + 1) / frames - 0.5) * LINE_MM;

      playground.putPenDown(from * DIRECTION.x, from * DIRECTION.y, to * DIRECTION.x, to * DIRECTION.y, 1 / 60, 0.5);
    }

    simulation.advance(1 / 60, steps, physics, delivery);
  }
}

/** Dye per area in bands going out from the middle of the line, leaving out its ends. */
function measureAcross() {
  const { gl, simulation } = playground;
  const { width, height, cell, page, state } = simulation;
  const pixels = new Float32Array(width * height * 4);
  const dye = new Float32Array(width * height);

  gl.bindFramebuffer(gl.FRAMEBUFFER, state.framebuffer);

  for (let layer = 1; layer < 4; layer += 1) {
    gl.readBuffer(gl.COLOR_ATTACHMENT0 + layer);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, pixels);

    for (let index = 0; index < dye.length; index += 1) {
      dye[index] += pixels[index * 4 + 1];
    }
  }

  gl.readBuffer(gl.COLOR_ATTACHMENT0);

  const sums = new Float64Array(BANDS);
  const counts = new Float64Array(BANDS);

  for (let index = 0; index < dye.length; index += 1) {
    const x = ((index % width) + 0.5) * cell - page.width / 2;
    const y = (Math.floor(index / width) + 0.5) * cell - page.height / 2;
    const along = x * DIRECTION.x + y * DIRECTION.y;
    const band = Math.floor(Math.abs(y * DIRECTION.x - x * DIRECTION.y) / BAND_MM);

    if (Math.abs(along) < LINE_MM / 2 - 2 && band < BANDS) {
      sums[band] += dye[index];
      counts[band] += 1;
    }
  }

  return Array.from(sums, (sum, band) => sum / counts[band]);
}

/** The second argument changes what describeInkPhysics returns. */
export function compareQuality(changes = {}, physicsChanges = {}) {
  const found = {};

  playground.playing = false;

  for (const [quality, { steps }] of Object.entries(QUALITY_LEVELS)) {
    const settings = { ...DEFAULT_SETTINGS, nibWidth: 0.45, skipping: 0, ...changes, quality };

    Object.assign(playground.settings, settings);
    playground.applyQuality();
    playground.simulation.makePaper(settings);
    playground.simulation.clear();
    drawLine(settings, steps, physicsChanges);

    const across = measureAcross();
    const total = across.reduce((sum, value) => sum + value, 0);

    found[quality] = { cell: Number(playground.simulation.cell.toFixed(4)), total: Number(total.toFixed(2)), across: across.map((value) => Number(value.toFixed(2))) };
  }

  return found;
}
