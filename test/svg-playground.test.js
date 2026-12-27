import test from "node:test";
import assert from "node:assert/strict";

import { Playground } from "../src/playground/main.js";
import { HOLD_FINISHED_PAGE_SECONDS, recordFrame, stepFrameInk, stepInk } from "../src/playground/ink-step.js";
import { DEFAULT_SETTINGS } from "../src/playground/settings.js";
import { drawingFromPenSvg } from "../src/playground/svg-import.js";
import { describePaper, exportPenSvg, strokeFromSegments, strokesFromPerformance } from "../src/export/pen-svg.js";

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

    // Saving keeps the performance, and never asks the missing simulation for ink.
    const drawing = playground.takeDrawing({ withInk: true });

    assert.equal(drawing.recording, null);
    assert.equal(drawing.ink, null);
    assert.ok(drawing.performance.x.length > 0, "the plan travels with the drawing");

    // Opening it again draws the performance, with no simulation to put ink into.
    await assert.doesNotReject(() => playground.openDrawing(structuredClone(drawing)));
    assert.equal(playground.opened, true);
    assert.ok(playground.svgScene.planned.length > 0, "the performance is planned again");
  });
});

test("a sheet that is all drawn is stored without a time, so that nothing on it is drawn twice", async () => {
  await withFakePage(async () => {
    const settings = { ...DEFAULT_SETTINGS, content: "sketch", sketch: "sprig", renderer: "svg", quality: "low" };
    const playground = new Playground(null, new FakeCanvas(800, 400), settings, "svg");

    playground.time = playground.playedDuration / 2;
    assert.equal(playground.describeForRecovery().time, playground.time, "a pen that is still drawing goes on");

    // As after an undo: the clock is that of an older plan.
    playground.time = playground.playedDuration + 0.4;
    assert.equal(playground.describeForRecovery().time, Infinity);
    assert.equal(playground.takeDrawing({ withInk: false }).time, Infinity);
  });
});

test("a drawing kept with the SVG renderer has no ink, and its plan and pointer strokes round-trip", async () => {
  await withFakePage(async () => {
    const settings = { ...DEFAULT_SETTINGS, content: "sketch", sketch: "sprig", renderer: "svg", quality: "low" };
    const canvas = new FakeCanvas(800, 400);
    const playground = new Playground(null, canvas, settings, "svg");

    playground.frame(1 / 60);

    const drawing = playground.takeDrawing({ withInk: true });

    assert.equal(drawing.ink, null, "the SVG renderer has no simulated ink to keep");
    assert.equal(drawing.recording, null);
    assert.ok(drawing.performance.x.length > 0);
    assert.ok(drawing.settings.inkColor, "the settings travel with it");

    // IndexedDB stores it as a structured clone, so that is the round trip that matters.
    const stored = structuredClone(drawing);

    assert.deepEqual([...stored.performance.x], [...drawing.performance.x]);
    assert.deepEqual([...stored.performance.height], [...drawing.performance.height]);
    assert.deepEqual(stored.settings, drawing.settings);
    assert.deepEqual(stored.drawnLines, drawing.drawnLines);

    // A fresh SVG page opens it and plans the same performance.
    const reopened = new Playground(null, new FakeCanvas(800, 400), settings, "svg");

    await reopened.openDrawing(structuredClone(stored));

    assert.equal(reopened.opened, true);
    assert.equal(reopened.performance.duration, drawing.performance.duration);
    assert.equal(reopened.svgScene.planned.length, playground.svgScene.planned.length);
  });
});

test("opening a WebGL-kept drawing with the SVG renderer uses its performance", async () => {
  await withFakePage(async () => {
    const settings = { ...DEFAULT_SETTINGS, content: "text", text: "Hi", letters: "own", renderer: "svg", quality: "low" };
    const playground = new Playground(null, new FakeCanvas(800, 400), settings, "svg");
    // Not what the page would plan for the same settings: only the saved performance has these samples.
    const count = 60;
    const performance = {
      x: Float32Array.from({ length: count }, (_, index) => 40 + index / 10),
      y: Float32Array.from({ length: count }, (_, index) => 20 + Math.sin(index / 10)),
      height: Float32Array.from({ length: count }, (_, index) => (index < 5 || index > 45 ? 10 : 0)),
      pressure: Float32Array.from({ length: count }, () => 0.5),
      turn: Float32Array.from({ length: count }, () => 0),
      tools: [],
      duration: count / 500,
    };
    // Ink is what a WebGL-kept drawing has, and the SVG renderer must not need it.
    const ink = { page: { width: playground.page.width, height: playground.page.height } };
    const drawing = {
      settings: { ...settings },
      page: playground.page,
      shownView: { x: 0, y: 0, zoom: 1 },
      quality: "low",
      seed: 7,
      time: 0.08,
      view: { x: 0, y: 0 },
      tip: { x: 40, y: 20 },
      drawnLines: [],
      tool: null,
      lastTool: null,
      highlightedLast: false,
      performance,
      recording: { firstPaper: null, events: [], complete: true },
      ink,
    };

    const stored = structuredClone(drawing);
    // A line the pointer drew on the page before it is replaced: it belongs to the old sheet.
    playground.svgScene.recorder.strokes.push({ start: 0, duration: 1, points: [{ x: 0, y: 0, t: 0, v: 0, p: 0.5, w: 1 }], kind: "stroke", ink: "#000000", surface: "#ffffff", key: "older", index: 99 });

    await playground.openDrawing(stored);

    assert.equal(playground.performance, stored.performance, "the saved performance is the one the SVG renderer draws");
    assert.deepEqual([...playground.performance.x], [...performance.x]);
    assert.equal(playground.simulation, null, "and no simulation is needed");
    assert.ok(playground.svgScene.planned.length > 0);
    assert.equal(playground.svgScene.planned[0].points[0].x, performance.x[5], "the planned strokes come from those samples");
    assert.equal(playground.svgScene.time, 0.08, "the sheet shows the moment it was kept at");
    assert.equal(playground.svgScene.strokes.length, playground.svgScene.planned.length, "nothing of the sheet before is left");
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

test("the strokes of an opened SVG drawing are planned once: replayed, saved and reopened, and drawn on", async () => {
  await withFakePage(async () => {
    const settings = { ...DEFAULT_SETTINGS, content: "freehand", renderer: "svg", quality: "low" };
    const strokes = [0, 1, 2].map((run) => {
      const segments = [{ at: run * 0.2, seconds: 0.2, from: { x: -10, y: run * 10 }, to: { x: 10, y: run * 10 }, pressure: 0.5 }];

      return strokeFromSegments({ start: run * 0.2, segments, settings });
    });
    const svg = exportPenSvg({ strokes, page: { width: 100, height: 50 }, paper: describePaper(settings) });
    const open = async (drawing) => {
      const playground = new Playground(null, new FakeCanvas(800, 400), settings, "svg");

      await playground.openDrawing(drawing);

      return playground;
    };
    const runs = (playground) => strokesFromPerformance(playground.planDrawing(), playground.settings).length;
    const playground = await open(drawingFromPenSvg(svg, settings));

    assert.equal(runs(playground), 3);

    playground.replayLines();
    assert.equal(runs(playground), 3, "replayed");
    assert.equal(strokesFromPerformance(playground.performance, playground.settings).length, 3, "what an export now holds");

    const reopened = await open(structuredClone(playground.takeDrawing({ withInk: false })));

    assert.equal(runs(reopened), 3, "saved and opened again");

    reopened.drawnLines.push({ points: [{ x: 0, y: -15 }, { x: 10, y: -15 }], tool: null });
    assert.equal(runs(reopened), 4, "with one more line");
  });
});

test("a window that changes shape keeps the SVG sheet's scale the same both ways, though its canvas cannot be resized", async () => {
  await withFakePage(async () => {
    const drawn = [];
    // Handed to the compositor's worker: the page cannot set its size, and reads the old one until the worker has drawn.
    const canvas = Object.freeze({ clientWidth: 390, clientHeight: 656, width: 2880, height: 1686 });
    const sheet = { svg: true, canvas, overWebPage: false, svgScene: { compositor: {}, draw: (input) => drawn.push(input) } };

    Playground.prototype.resizeCanvas.call(sheet);
    assert.equal(sheet.needsDrawing, true);
    Playground.prototype.draw.call(sheet);

    assert.deepEqual([drawn[0].width, drawn[0].height], [390, 656]);
    assert.equal(drawn[0].dpr, 2, "one CSS pixel is two of the canvas, not the old canvas's width over the new one");
  });
});
