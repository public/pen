import test from "node:test";
import assert from "node:assert/strict";

import { Playground } from "../src/playground/main.js";
import { HOLD_FINISHED_PAGE_SECONDS, recordFrame, stepFrameInk, stepInk } from "../src/playground/ink-step.js";
import { DEFAULT_SETTINGS } from "../src/playground/settings.js";

/* The playground's per-frame ink step, without a browser or an ink simulation. The SVG preview has no
   simulation at all, so these tests make reaching for one an error. The rest of the playground (its DOM and
   canvases) is covered by the browser checks listed in test/README.md. */

class FakeContext {
  constructor(canvas) {
    this.canvas = canvas;
    this.drawn = 0;
  }

  setTransform() {} clearRect() {} save() {} restore() {} beginPath() {} moveTo() {} lineTo() {} stroke() {} fill() {}
  fillRect() {}
  drawImage() { this.drawn += 1; }
  getImageData(x, y, width, height) { return { data: new Uint8ClampedArray(Math.max(1, Math.ceil(width) * Math.ceil(height) * 4)) }; }
  putImageData() {}
  set fillStyle(value) { this._fillStyle = value; }
  get fillStyle() { return this._fillStyle ?? "#000"; }
  set strokeStyle(value) {}
  set lineWidth(value) {}
  set globalAlpha(value) {}
  set globalCompositeOperation(value) {}
}

class FakeCanvas {
  constructor(width = 1, height = 1) {
    this.width = width;
    this.height = height;
    this.clientWidth = width;
    this.clientHeight = height;
    this.context = new FakeContext(this);
  }

  getContext(kind) { return kind === "2d" ? this.context : null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
  setPointerCapture() {}
  addEventListener() {}
}

/** Just enough of the page for the playground to make and draw an SVG sheet. */
async function withFakePage(run) {
  const oldDocument = globalThis.document, oldWindow = globalThis.window, oldImage = globalThis.Image, oldStorage = globalThis.localStorage;
  const elements = new Map();

  for (const id of ["web-page", "light-layer", "motion-graph", "line-graph"]) {
    elements.set(id, id === "web-page" ? { inert: false, querySelector: () => ({}) } : new FakeCanvas(400, 200));
  }

  const stage = { classList: { toggle() {} } };

  globalThis.document = {
    getElementById: (id) => elements.get(id) ?? null,
    querySelector: (selector) => (selector === ".stage" ? stage : null),
    createElement: () => new FakeCanvas(),
  };
  globalThis.window = { devicePixelRatio: 2 };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.Image = class { set src(value) { this.source = value; } decode() { return Promise.resolve(); } };

  try {
    return await run();
  } finally {
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
    globalThis.Image = oldImage;
    globalThis.localStorage = oldStorage;
  }
}

function svgSheet({ animating = false } = {}) {
  const clock = { seconds: 0 };
  const sheet = {
    svg: true,
    svgScene: {
      get time() {
        return clock.seconds;
      },
      get isAnimating() {
        return animating;
      },
      advance(seconds) {
        clock.seconds += seconds;
      },
    },
    describeTool() {
      throw new Error("the SVG preview has no tool for the simulation");
    },
    settings: { ...DEFAULT_SETTINGS, loop: false },
    freehand: null,
    blank: false,
    playedDuration: 0,
    finishedFor: 0,
    restarts: 0,
    restart() {
      this.restarts += 1;
    },
  };

  Object.defineProperty(sheet, "simulation", {
    get() {
      throw new Error("the SVG preview has no simulation");
    },
  });

  return sheet;
}

test("the SVG backend steps frames with no simulation, and never reaches for one", () => {
  const sheet = svgSheet();

  for (let frame = 0; frame < 5; frame += 1) {
    assert.doesNotThrow(() => stepFrameInk(sheet, 1 / 60));
  }

  assert.ok(Math.abs(sheet.svgScene.time - 5 / 60) < 1e-12);
});

test("the playground draws SVG frames with no simulation, renderer, timer or WebGL context", async () => {
  await withFakePage(async () => {
    const settings = { ...DEFAULT_SETTINGS, content: "text", text: "Hi", letters: "own", renderer: "svg", quality: "low" };
    const canvas = new FakeCanvas(800, 400);
    const playground = new Playground(null, canvas, settings, "svg");

    assert.equal(playground.simulation, null);
    assert.equal(playground.renderer, null);
    assert.equal(playground.timer, null);

    for (let frame = 0; frame < 120; frame += 1) {
      assert.doesNotThrow(() => playground.frame(1 / 60));

      // Let the stroke pictures that light ink makes asynchronously arrive.
      if (frame % 30 === 0) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.ok(playground.svgScene.strokes.length > 0, "the planned writing became strokes");
    assert.ok(canvas.context.drawn > 0, "a stroke reached the canvas");
    assert.ok(Math.abs(playground.svgScene.time - playground.time) < 1e-9, "the SVG clock follows the performance");

    // Quality is not used by the SVG preview, but changing it must still leave a drawable sheet.
    assert.doesNotThrow(() => playground.change("quality", "medium"));
    assert.doesNotThrow(() => playground.frame(1 / 60));

    // Saving and opening are hidden in this mode; neither may ask the missing simulation for ink.
    const drawing = playground.takeDrawing({ withInk: true });

    assert.equal(drawing.recording, null);
    assert.equal(drawing.ink, null);
    assert.doesNotThrow(() => playground.openDrawing({}));
  });
});

test("a looping SVG sheet starts again once its ink has settled", () => {
  const sheet = svgSheet({ animating: true });

  sheet.settings.loop = true;
  sheet.playedDuration = 2;
  sheet.finishedFor = HOLD_FINISHED_PAGE_SECONDS + 1;

  stepFrameInk(sheet, 1 / 60);
  assert.equal(sheet.restarts, 0, "not while a stroke is still being drawn");

  const settled = svgSheet();

  settled.settings.loop = true;
  settled.playedDuration = 2;
  settled.finishedFor = HOLD_FINISHED_PAGE_SECONDS + 1;

  stepFrameInk(settled, 1 / 60);
  assert.equal(settled.restarts, 1);
});

test("the WebGL backend still steps its simulation, and reports the area that changed", () => {
  const calls = [];
  const changed = { left: 1, right: 2, top: 3, bottom: 4 };
  const settings = { ...DEFAULT_SETTINGS };
  const sheet = {
    svg: false,
    simulation: {
      advance(...args) {
        calls.push(args);

        return changed;
      },
    },
    quality: { steps: 6 },
    lastTool: { nibWidth: 0.7 },
    lastMedium: { delivery: (given) => ({ fullFilm: given.nibWidth }) },
    describeTool: (tool) => ({ ...settings, ...tool }),
    changedArea: null,
    needsDrawing: false,
  };

  assert.equal(stepInk(sheet, 0.5), false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 0.5);
  assert.ok(calls[0][1] > 0, "the ink steps are counted from the quality");
  assert.equal(calls[0][2].reach, 0.35, "the physics come from the tool in use");
  assert.equal(calls[0][3].fullFilm, 0.7);
  assert.deepEqual(sheet.changedArea, changed);
  assert.equal(sheet.needsDrawing, true);

  sheet.simulation.advance = () => null;
  assert.equal(stepInk(sheet, 0.5), true);
});

test("a frame's time is only measured where there is a WebGL timer", () => {
  const measured = [];
  const svgSheetWithoutTimer = { timer: null };
  const webglSheet = { timer: { recordFrame: (milliseconds) => measured.push(milliseconds) } };

  assert.doesNotThrow(() => recordFrame(svgSheetWithoutTimer, 16));
  recordFrame(webglSheet, 16);

  assert.deepEqual(measured, [16]);
});

test("the SVG preview stays at two device pixels per CSS pixel while the pen writes and the view moves", async () => {
  await withFakePage(async () => {
    const settings = { ...DEFAULT_SETTINGS, content: "text", text: "Hi", letters: "own", renderer: "svg", quality: "low" };
    const canvas = new FakeCanvas(800, 400);
    const playground = new Playground(null, canvas, settings, "svg");

    assert.equal(canvas.width, 1600, "two device pixels per CSS pixel from the first frame");
    assert.equal(canvas.height, 800);

    // Writing and moving do not lower the backing store.
    playground.settings.zoom = 2;

    for (let frame = 0; frame < 30; frame += 1) {
      playground.frame(1 / 60);
      assert.equal(canvas.width, 1600, "still full while the pen writes");
    }
  });
});
