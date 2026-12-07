// Draws the same strokes every time, from light to hard, to judge the dents they press into the sheet.
// Usage in the page: (await import("./visual-tests/capture-dents.js")).captureDents("dents-a", { only: ["dry-low"] })

import { drawRuler } from "./ruler.js";

const RECEIVER = "http://localhost:4748";
const PEN_SPEED = 30;
const { DEFAULT_SETTINGS, LOOKS, describeInkPhysics } = await import(new URL("src/settings.js", document.baseURI));
const { SceneRenderer } = await import(new URL("src/scene-renderer.js", document.baseURI));
const { fountainPen } = await import(new URL("src/fountain-pen.js", document.baseURI));
const { playground } = window.penPlayground;

const DRY = { look: "Dry pen, dents only", changes: {} };
const HARD = { look: "Royal blue", changes: { softness: 0.35 } };
const SOFT = { look: "Royal blue", changes: { softness: 1 } };

// microns: per picture pixel. Alex's monitor shows 100 microns per pixel, so 100 is life size there. drying: seconds.
export const VIEWS = {
  "dry-low": { ...DRY, light: 16, microns: 8, crop: [1700, 1300] },
  "dry-middle": { ...DRY, light: 45, microns: 8, crop: [1700, 1300] },
  "dry-low-double": { ...DRY, light: 16, microns: 50, crop: [560, 420] },
  "dry-low-life": { ...DRY, light: 16, microns: 100, crop: [280, 210] },
  "ink-low": { ...HARD, light: 16, microns: 8, crop: [1700, 1300], drying: 60 },
  "ink-middle": { ...HARD, light: 45, microns: 8, crop: [1700, 1300], drying: 60 },
  "ink-wet-low": { ...HARD, light: 16, microns: 8, crop: [1700, 1300], drying: 0 },
  "ink-low-double": { ...HARD, light: 16, microns: 50, crop: [560, 420], drying: 60 },
  "ink-low-life": { ...HARD, light: 16, microns: 100, crop: [280, 210], drying: 60 },
  "soft-ink-low": { ...SOFT, light: 16, microns: 8, crop: [1700, 1300], drying: 60 },
  "soft-ink-low-double": { ...SOFT, light: 16, microns: 50, crop: [560, 420], drying: 60 },
  "soft-ink-low-life": { ...SOFT, light: 16, microns: 100, crop: [280, 210], drying: 60 },
  "ink-backlit": { ...HARD, light: 12, microns: 8, crop: [1700, 1300], drying: 60, changes: { softness: 0.35, backlight: 1, brightness: 0, fill: 0.05 } },
};

/** Three straight strokes pressed lightly, firmly and hard, a looping line that gets harder, and one stroke across them all. */
function planStrokes() {
  const strokes = [];

  for (const [index, pressure] of [0.3, 0.6, 1].entries()) {
    const x = -5.2 + index * 1.5;

    strokes.push([{ x: x + 0.7, y: 3.4, pressure }, { x, y: -2.6, pressure }]);
  }

  const loops = [];

  for (let step = 0; step <= 240; step += 1) {
    const t = step / 240;
    const turn = t * Math.PI * 6 - 1.2;

    loops.push({ x: -0.6 + t * 5 + Math.cos(turn) * 0.9, y: 0.6 + Math.sin(turn) * 1.8, pressure: 0.25 + 0.75 * t });
  }

  strokes.push(loops);
  strokes.push([{ x: -5.6, y: -1.7, pressure: 0.8 }, { x: 5.6, y: -2.4, pressure: 0.8 }]);

  return strokes;
}

function advance(seconds) {
  const { settings, simulation, medium } = playground;

  simulation.advance(seconds, 6, describeInkPhysics(settings), medium.delivery(settings));
}

export function drawStrokes({ look, changes, light, drying = 0 }, extra = {}) {
  const { values } = LOOKS.find(({ name }) => name === look);

  playground.playing = false;
  playground.medium = fountainPen;
  Object.assign(playground.settings, DEFAULT_SETTINGS, values, { loop: false, quality: "high", lightElevation: light }, changes, extra);
  playground.applyQuality();
  playground.applySurface();
  playground.simulation.clear();

  for (const points of planStrokes()) {
    for (let index = 1; index < points.length; index += 1) {
      const from = points[index - 1];
      const to = points[index];
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      const pieces = Math.max(1, Math.ceil(length / (PEN_SPEED / 60)));

      for (let piece = 0; piece < pieces; piece += 1) {
        const at = (share) => ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share });
        const start = at(piece / pieces);
        const end = at((piece + 1) / pieces);

        playground.putPenDown(start.x, start.y, end.x, end.y, length / pieces / PEN_SPEED, from.pressure + (to.pressure - from.pressure) * (piece / pieces));
        advance(length / pieces / PEN_SPEED);
      }
    }
  }

  for (let step = 0; step < drying * 60; step += 1) {
    advance(1 / 60);
  }
}

export function takePicture({ microns, crop: [width, height] }) {
  const { canvas, page, settings } = playground;
  const zoom = (page.width * 1000) / (canvas.width * microns);

  // The view cannot show more than the sheet, so a smaller picture shows it smaller.
  if (zoom < 1) {
    canvas.width = Math.round(canvas.width * zoom);
    canvas.height = Math.round(canvas.height * zoom);
  }

  settings.zoom = Math.max(1, zoom);
  playground.view = { x: 0, y: 0 };
  playground.shownView = { x: 0, y: 0, zoom: settings.zoom };
  playground.redrawAll = true;
  playground.draw();

  const picture = Object.assign(document.createElement("canvas"), { width, height });

  picture.getContext("2d").drawImage(canvas, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height, 0, 0, width, height);

  return drawRuler(picture, 1000 / microns);
}

/** Swaps parts of the renderer's shader, to see what each does. changes: pairs of text to find and text to put there. */
export function patchRenderer(changes) {
  const { gl } = playground;
  const original = gl.shaderSource;

  gl.shaderSource = (shader, source) => {
    let patched = source;

    for (const [find, replacement] of changes) {
      if (source.includes("shadePaper(vec2 point)") && !source.includes(find)) {
        throw new Error(`Not in the shader: ${find}`);
      }

      patched = patched.replaceAll(find, replacement);
    }

    original.call(gl, shader, patched);
  };

  try {
    const { inkedProgram, blankProgram } = new SceneRenderer(gl, () => {});

    Object.assign(playground.renderer, { inkedProgram, blankProgram });
  } finally {
    delete gl.shaderSource;
  }
}

/** Depth from 0 to 1 in every cell of one row, y in mm, with the x of each in mm. */
export function readDents(y) {
  const { gl, simulation } = playground;
  const row = Math.round((y + simulation.page.height / 2) / simulation.cell);
  const pixels = new Float32Array(simulation.width * 4);

  gl.bindFramebuffer(gl.FRAMEBUFFER, simulation.state.framebuffer);
  gl.readBuffer(gl.COLOR_ATTACHMENT0);
  gl.readPixels(0, row, simulation.width, 1, gl.RGBA, gl.FLOAT, pixels);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  return Array.from({ length: simulation.width }, (_, index) => ({
    x: (index + 0.5) * simulation.cell - simulation.page.width / 2,
    dent: pixels[index * 4 + 2],
  }));
}

export async function save(round, name, picture) {
  const blob = await (await fetch(picture.toDataURL("image/png"))).blob();
  const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${name}`, { method: "POST", body: blob });

  if (!ok) {
    throw new Error(`The receiver did not save ${round} ${name}`);
  }
}

export async function captureDents(round, { only = Object.keys(VIEWS), extra = {} } = {}) {
  for (const name of only) {
    drawStrokes(VIEWS[name], extra);
    await save(round, name, takePicture(VIEWS[name]));
  }

  return `${only.length} saved, GL error ${playground.gl.getError()}`;
}
