import test from "node:test";
import assert from "node:assert/strict";

import { SAMPLES_PER_SECOND } from "../src/hand/pen-motion.js";
import { CONTROL_GROUPS } from "../src/playground/control-groups.js";
import { DEFAULT_SETTINGS } from "../src/playground/settings.js";
import { DEFAULT_PARAMETERS } from "../src/presets/default-parameters.js";
import { chooseRenderer, isSoftwareRenderer, usableWebGpuAdapter } from "../src/playground/renderer-choice.js";
import { drawnSoFar, inkLite, SETTLE } from "../src/renderer/svg/lite.js";
import { reveal } from "../src/renderer/svg/ink-render.js";
import { fillIn, markPicture, markSvg, steadyLine, rgbOf, toLin, toSrgb } from "../src/renderer/svg/lite-svg.js";
import { createPenRecorder, findPenWidth, findPixelsPerMillimetre, isDarkSurface, markFromPenStroke, pageToPixels, planPenStrokes, surfaceOf } from "../src/renderer/svg/pen-mark.js";
import { SvgScene, strokesReached } from "../src/renderer/svg/svg-scene.js";
import { fountainPen } from "../src/simulation/fountain-pen.js";
import { highlighter } from "../src/simulation/highlighter.js";
import { PENS } from "../src/simulation/pens.js";
import { sweptMask } from "../src/renderer/svg/ink-drying.js";
import { GrowingSweep, sweepNib } from "../src/renderer/svg/swept-nib.js";
import { rollerball } from "../src/simulation/ball-pens.js";

/* The SVG backend's mapping from pen's millimetres and time to light ink's pixels, colours and reveals.
   No browser needed: these are the pure parts. What needs a browser is noted in test/README.md. */

const settings = (changes = {}) => ({ ...DEFAULT_PARAMETERS, ...changes });

/** A performance with one pen-down run for each list of [x, y, pressure], separated by the pen in the air. */
function performanceOf(runs, rest = 10) {
  const x = [], y = [], height = [], pressure = [], turn = [];

  for (const points of runs) {
    for (let index = 0; index < rest; index += 1) {
      x.push(x.at(-1) ?? 0);
      y.push(y.at(-1) ?? 0);
      height.push(10);
      pressure.push(0);
      turn.push(0);
    }

    for (const [px, py, p] of points) {
      x.push(px);
      y.push(py);
      height.push(0);
      pressure.push(p);
      turn.push(0);
    }
  }

  return { x: Float32Array.from(x), y: Float32Array.from(y), height: Float32Array.from(height), pressure: Float32Array.from(pressure), turn: Float32Array.from(turn), tools: [], duration: x.length / SAMPLES_PER_SECOND };
}

/** A straight run with a pressure ramp from 0 to 1. */
function ramp({ length = 41, across = .1 } = {}) {
  return Array.from({ length }, (_, index) => [index * across, 0, index / (length - 1)]);
}

test("the backend is WebGPU when it can be, then WebGL, and SVG when WebGL2 is missing or software", () => {
  assert.equal(chooseRenderer("auto", { webgl2: true, software: false }), "webgl");
  assert.equal(chooseRenderer("auto", { webgl2: true, software: true }), "svg");
  assert.equal(chooseRenderer("auto", { webgl2: false }), "svg");
  assert.equal(chooseRenderer("webgl", { webgl2: true, software: false }), "webgl");
  // an explicit WebGL choice cannot be honoured without WebGL2
  assert.equal(chooseRenderer("webgl", { webgl2: false }), "svg");
  assert.equal(chooseRenderer("svg", { webgl2: true }), "svg");
  assert.equal(chooseRenderer("auto", { webgl2: true, webgpu: true }), "webgpu");
  assert.equal(chooseRenderer("auto", { webgl2: true, webgpu: true, software: true }), "webgpu");
  assert.equal(chooseRenderer("auto", { webgl2: false, webgpu: true }), "webgpu");
  // an explicit WebGL choice never turns into WebGPU
  assert.equal(chooseRenderer("webgl", { webgl2: true, webgpu: true, software: true }), "webgl");
  assert.equal(chooseRenderer("webgl", { webgl2: false, webgpu: true }), "svg");
  assert.equal(chooseRenderer("webgpu", { webgl2: true, webgpu: true }), "webgpu");
  assert.equal(chooseRenderer("webgpu", { webgl2: true, webgpu: false }), "webgl");
  assert.equal(chooseRenderer("webgpu", { webgl2: true, webgpu: false, software: true }), "svg");
  assert.equal(chooseRenderer("webgpu", { webgl2: false, webgpu: false }), "svg");
  assert.equal(usableWebGpuAdapter({ info: { isFallbackAdapter: false } }), true);
  assert.equal(usableWebGpuAdapter({ info: { isFallbackAdapter: true } }), false);
  assert.equal(usableWebGpuAdapter({ isFallbackAdapter: true }), false);
  assert.equal(usableWebGpuAdapter(null), false);

  assert.equal(isSoftwareRenderer("Google SwiftShader"), true);
  assert.equal(isSoftwareRenderer("Mesa/X.org llvmpipe (LLVM 15.0.7)"), true);
  assert.equal(isSoftwareRenderer("Apple M5 Pro"), false);
});

test("the sheet's millimetres become the view's CSS pixels, with y turned to face down the screen", () => {
  const view = { x: 10, y: -5, zoom: 2 };
  const page = { width: 100, height: 50 };
  const pixelsPerMillimetre = findPixelsPerMillimetre(page.width, 800, view.zoom);

  assert.equal(pixelsPerMillimetre, 16);
  assert.deepEqual(pageToPixels({ x: 10, y: -5 }, view, 800, 400, pixelsPerMillimetre), { x: 400, y: 200 });
  // ten millimetres right and five up from the middle of the view
  assert.deepEqual(pageToPixels({ x: 20, y: 0 }, view, 800, 400, pixelsPerMillimetre), { x: 560, y: 120 });
});

test("a stroke becomes a mark at the canvas's size and device-pixel ratio", () => {
  const performance = performanceOf([[[0, 0, .5], [1, 0, .5], [2, 0, .5]]]);
  const [stroke] = planPenStrokes(performance, settings());
  const mark = markFromPenStroke(stroke, { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 800, height: 400, dpr: 2, seed: 7 });

  assert.equal(mark.dpr, 2);
  assert.equal(mark.strokes.length, 1);
  // only the stroke's own corner of the sheet is kept, and its origin puts it back
  assert.ok(mark.width < 800 && mark.height < 400);
  // the sheet is 100 mm across 800 CSS px, so 8 px to the millimetre
  assert.equal(mark.strokes[0].points[1].x + mark.origin.x, 400 + 8);
  assert.equal(mark.strokes[0].points[1].y + mark.origin.y, 200);
  // mm/s becomes px/s
  assert.equal(mark.strokes[0].points[1].v, 1 * 8 * SAMPLES_PER_SECOND);
});

test("the nib's width, and its change with pressure, come from the same footprint the simulation stamps", () => {
  const nibWidth = .6, flex = .5;
  const fountain = settings({ nibWidth, flex, stub: 0, nibAngle: 40 });

  const atZero = Math.max(.35, 1 + flex * -.5 * 2.2), atOne = 1 + flex * .5 * 2.2;

  assert.ok(Math.abs(findPenWidth(fountainPen, fountain, 0, { x: 1, y: 0 }) - nibWidth * atZero) < 1e-9);
  assert.ok(Math.abs(findPenWidth(fountainPen, fountain, 1, { x: 1, y: 0 }) - nibWidth * atOne) < 1e-9);

  const [stroke] = planPenStrokes(performanceOf([ramp()]), fountain);
  const mark = markFromPenStroke(stroke, { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 1000, height: 500, dpr: 1, seed: 1 });
  // ten CSS px to the millimetre
  assert.ok(Math.abs(mark.strokes[0].min - nibWidth * atZero * 10) < .05);
  assert.ok(Math.abs(mark.strokes[0].width - nibWidth * atOne * 10) < .2);

  // a rollerball barely changes with pressure
  const ball = settings({ nibWidth: .5 });
  const narrow = findPenWidth(rollerball, ball, 0, { x: 1, y: 0 });
  const wide = findPenWidth(rollerball, ball, 1, { x: 1, y: 0 });

  assert.ok(Math.abs(narrow - .5 * .94) < 1e-9);
  assert.ok(Math.abs(wide - .5 * 1.06) < 1e-9);
  assert.ok(wide / narrow < 1.2);
});

test("a highlighter is a band as wide as its tip, in its own colour", () => {
  const highlighterSettings = settings({ nibWidth: 5, inkColor: "#f3f768" });
  const performance = performanceOf([[[0, 0, .5], [5, 0, .9], [10, 0, .3]]]);
  performance.highlightFrom = 0;
  const [stroke] = planPenStrokes(performance, highlighterSettings);

  assert.equal(stroke.kind, "band");
  assert.equal(stroke.ink, "#f3f768");

  const mark = markFromPenStroke(stroke, { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 800, height: 400, dpr: 1, seed: 1 });

  assert.equal(mark.kind, "band");
  // held at an angle, its corners make the line a little wider than the edge is long
  assert.ok(mark.strokes[0].width >= 5 * 8 && mark.strokes[0].width < 5.05 * 8);
  assert.equal(mark.strokes[0].min, mark.strokes[0].width);
});

test("ink and paper colours are the setting's, and a dark sheet is drawn as a covering ink", () => {
  const ink = "#1d429c", paper = "#f5f0e3", dark = "#1d2a44";
  const light = settings({ inkColor: ink, paperColor: paper });
  const [stroke] = planPenStrokes(performanceOf([ramp({ length: 9 })]), light);
  const mark = markFromPenStroke(stroke, { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 800, height: 400, dpr: 1, seed: 1 });

  assert.equal(mark.colour, ink);
  assert.equal(mark.surface, paper);
  assert.equal(mark.theme, "light");
  assert.equal(surfaceOf(light), paper);
  assert.equal(isDarkSurface(dark), true);

  const darkPaper = settings({ inkColor: "#f6f5f0", paperColor: dark });
  const [darkStroke] = planPenStrokes(performanceOf([ramp({ length: 9 })]), darkPaper);
  const darkMark = markFromPenStroke(darkStroke, { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 800, height: 400, dpr: 1, seed: 1 });

  assert.equal(darkMark.theme, "dark");
  assert.equal(surfaceOf({ ...light, surface: "web" }), "#ffffff");
  assert.equal(highlighter.id, "highlighter");
});

test("each pen-down run is a stroke, with the time its own pen landed", () => {
  const performance = performanceOf([[[0, 0, .5], [1, 0, .5], [2, 0, .5]], [[10, 5, .5], [11, 5, .5]]]);
  const strokes = planPenStrokes(performance, settings());

  assert.equal(strokes.length, 2);
  assert.ok(strokes[0].start < strokes[1].start);
  // the second stroke starts when the second run's first touching sample does
  let runs = 0, secondIndex = 0;

  for (let index = 0; index < performance.height.length; index += 1) {
    if (performance.height[index] === 0 && (index === 0 || performance.height[index - 1] !== 0)) {
      runs += 1;

      if (runs === 2) {
        secondIndex = index;
      }
    }
  }

  assert.equal(strokes[1].start, secondIndex / SAMPLES_PER_SECOND);
  assert.equal(strokes[0].points[0].t, 0);
  assert.equal(strokes[1].points[0].t, 0);
  assert.ok(strokes[0].duration > 0);
});

test("a stroke is revealed only once its pen gets there, and points before it are not", () => {
  const performance = performanceOf([[[0, 0, .5], [1, 0, .5], [2, 0, .5]], [[10, 5, .5], [11, 5, .5], [12, 5, .5]]]);
  const strokes = planPenStrokes(performance, settings());
  const before = strokes[1].start - 1 / SAMPLES_PER_SECOND;

  assert.deepEqual(strokesReached(strokes, before).map((s) => s.index), [0]);
  assert.deepEqual(strokesReached(strokes, strokes[1].start).map((s) => s.index), [0, 1]);

  // the second stroke's centreline has nothing at all before the pen lands
  assert.deepEqual(drawnSoFar(strokes[1].points, -1e-6), []);
  assert.ok(drawnSoFar(strokes[1].points, 0).every((p) => p.t === 0));
  assert.equal(drawnSoFar(strokes[1].points, 1.5 / SAMPLES_PER_SECOND).length, 3);
});

test("a measured nib width travels with the centreline, so a stub or flex nib keeps the width it had", () => {
  const line = fillIn([{ x: 0, y: 0, t: 0, v: 0, p: .5, w: 3 }, { x: 10, y: 0, t: .1, v: 0, p: .5, w: 5 }], 1);

  assert.ok(line.length > 2);
  assert.ok(line.every((p) => p.w >= 3 && p.w <= 5));
  assert.ok(Math.abs(line[0].w - 3) < 1e-9 && Math.abs(line.at(-1).w - 5) < 1e-9);
});

test("the recorder keeps one stroke while the pen moves, and starts another after it lifts or another pen takes over", () => {
  const recorder = createPenRecorder();
  const pen = settings();

  recorder.penDown({ x: 0, y: 0 }, { x: 1, y: 0 }, .01, .5, pen, fountainPen);
  recorder.penDown({ x: 1, y: 0 }, { x: 2, y: 0 }, .01, .5, pen, fountainPen);
  recorder.advance(.02);
  recorder.finish();

  assert.equal(recorder.strokes.length, 1);
  assert.equal(recorder.strokes[0].points.length, 3);
  assert.equal(recorder.strokes[0].start, 0);
  assert.ok(Math.abs(recorder.strokes[0].duration - .02) < 1e-9);

  recorder.advance(.1);
  recorder.penDown({ x: 10, y: 5 }, { x: 11, y: 5 }, .01, .5, pen, fountainPen);
  recorder.advance(.01);
  recorder.finish();

  assert.equal(recorder.strokes.length, 2);
  assert.ok(Math.abs(recorder.strokes[1].start - .12) < 1e-9);

  recorder.penDown({ x: 11, y: 5 }, { x: 12, y: 5 }, .01, .5, { ...pen, inkColor: "#ff0000" }, fountainPen);
  recorder.advance(.01);
  recorder.finish();

  assert.equal(recorder.strokes.length, 3);
  assert.equal(recorder.strokes[2].ink, "#ff0000");
});

test("a stroke is part of the sheet while it is still under the pen, and a long frame does not lift it", () => {
  const recorder = createPenRecorder();
  const pen = settings();

  recorder.penDown({ x: 0, y: 0 }, { x: 1, y: 0 }, .01, .5, pen, fountainPen);
  assert.ok(recorder.current, "the open stroke is available before the pen lifts");
  assert.equal(recorder.strokes.length, 0, "and is not counted as a finished stroke yet");

  // a slow frame while the pen is still writing must not look like a lifted pen
  recorder.advance(.2);
  assert.ok(recorder.current, "the stroke stays open after a long frame");

  recorder.penDown({ x: 1, y: 0 }, { x: 2, y: 0 }, .01, .5, pen, fountainPen);
  assert.equal(recorder.current.points.length, 3);

  // a frame with no penDown is the pen resting or gone: it finishes
  recorder.advance(.06);
  assert.ok(recorder.current, "the frame that carried the pen still counts as writing");
  recorder.advance(.06);
  assert.equal(recorder.current, null);
  assert.equal(recorder.strokes.length, 1);
  assert.equal(recorder.strokes[0].points.length, 3);

  const canvas = { width: 1, height: 1, getContext: () => ({}) };
  const scene = new SvgScene(canvas, () => {});

  scene.penDown({ x: 0, y: 0 }, { x: 1, y: 0 }, .01, .5, pen, fountainPen);
  assert.equal(scene.strokes.length, 1, "the scene draws the live stroke, not only finished ones");
});

test("a line drawn after the sheet's clock was set to a time starts then, not before it", () => {
  const scene = new SvgScene({ width: 1, height: 1, getContext: () => ({}) }, () => {});
  const pen = settings();

  // as when a drawing is opened, or all that is left of a replay is drawn at once
  scene.seek(30);
  scene.penDown({ x: 0, y: 0 }, { x: 1, y: 0 }, .01, .5, pen, fountainPen);

  assert.equal(scene.strokes[0].start, 30, "or it counts as dry while the pen is still on it, and is kept as a dot");
});

test("light ink's picture is made from the mark, deterministically, with no missing numbers", () => {
  const performance = performanceOf([ramp({ length: 25 })]);
  const [stroke] = planPenStrokes(performance, settings());
  const mark = markFromPenStroke(stroke, { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 800, height: 400, dpr: 2, seed: 7 });
  const picture = markPicture(mark);

  assert.match(picture.svg, /^<svg xmlns=/);
  assert.ok(picture.svg.includes("stroke-width="));
  assert.ok(!picture.svg.includes("NaN"));
  assert.ok(picture.lines.length === 1 && picture.lines[0].length > 0);
  assert.equal(picture.svg, markPicture(mark).svg);
  assert.notEqual(picture.svg, markPicture({ ...mark, seed: mark.seed + 1 }).svg);
});

test("every picture has the grain, fibre edge, halo and rim from the start, while the pen is still writing", () => {
  const performance = performanceOf([ramp({ length: 25 })]);
  const [stroke] = planPenStrokes(performance, settings());
  const mark = markFromPenStroke(stroke, { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 800, height: 400, dpr: 2, seed: 7 });
  const svg = markPicture(mark).svg;

  assert.ok(mark.fast === undefined, "a mark has no quick form to ask for");
  assert.ok(svg.includes("feTurbulence"), "the fibre noise and grain are in every picture");
  assert.ok(svg.includes('filter="url(#edge)"'), "the fibre edge is in every picture");
  assert.ok(svg.includes('filter="url(#halo)"') && svg.includes('filter="url(#rim)"'), "the halo and rim are in every picture");
});

test("colour conversion is the usual sRGB one", () => {
  assert.deepEqual(rgbOf("#ff8000"), [1, 128 / 255, 0]);
  assert.deepEqual(rgbOf("#f80"), [1, 136 / 255, 0]);
  assert.deepEqual(rgbOf("rgb(0, 128, 255)"), [0, 128 / 255, 1]);
  assert.ok(Math.abs(toSrgb(toLin(.35)) - .35) < 1e-12);
});

test("the playground has a renderer setting next to the others, defaulting to automatic", () => {
  assert.equal(DEFAULT_SETTINGS.renderer, "auto");

  const control = CONTROL_GROUPS.flatMap((group) => group.controls).find(({ key }) => key === "renderer");
  const values = control.options.map(([value]) => value);

  assert.deepEqual(values, ["auto", "webgpu", "webgl", "svg"]);
  assert.ok(values.includes(DEFAULT_SETTINGS.renderer));
});

test("the SVG scene puts a stroke on the canvas only once its pen has landed", async () => {
  const oldDocument = globalThis.document, oldImage = globalThis.Image;
  const draws = [];

  class Context {
    constructor() { this.drawn = []; }
    setTransform() {} clearRect() {} fillRect() {} save() {} restore() {}
    drawImage(image) { this.drawn.push(image); }
    getImageData(x, y, width, height) { return { data: new Uint8ClampedArray(Math.max(1, width * height * 4)) }; }
    putImageData() {} beginPath() {} moveTo() {} lineTo() {} stroke() {}
  }
  class FakeCanvas {
    constructor() {
      this.width = 1;
      this.height = 1;
      this.context = new Context();
    }
    getContext() { return this.context; }
    get drawn() { return this.context.drawn; }
  }

  globalThis.document = { createElement: () => new FakeCanvas() };
  globalThis.Image = class { set src(value) { this.source = value; } decode() { return Promise.resolve(); } };

  try {
    const canvas = new FakeCanvas();
    canvas.width = 400;
    canvas.height = 200;

    const performance = performanceOf([[[0, 0, .5], [1, 0, .5], [2, 0, .5]], [[10, 5, .5], [11, 5, .5], [12, 5, .5]]]);
    const strokes = planPenStrokes(performance, settings());
    const scene = new SvgScene(canvas, () => {});
    const environment = { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 400, height: 200, dpr: 2, settings: settings(), seed: 7 };

    scene.setPlanned(performance, settings());
    scene.advance(strokes[1].start - 1 / SAMPLES_PER_SECOND);
    scene.draw(environment);
    await new Promise((resolve) => setTimeout(resolve, 0));

    canvas.drawn.length = 0;
    scene.draw(environment);
    assert.equal(canvas.drawn.length, 1, "the first stroke is there, the second not yet");

    scene.advance(strokes[1].start - scene.time + 1 / SAMPLES_PER_SECOND);
    scene.draw(environment);
    await new Promise((resolve) => setTimeout(resolve, 0));
    canvas.drawn.length = 0;
    scene.draw(environment);
    assert.ok(canvas.drawn.length >= 2, "both strokes are there once the pen reaches the second");
  } finally {
    globalThis.document = oldDocument;
    globalThis.Image = oldImage;
  }
});

/** Fake canvases that count their own allocation and the pixel reads a frame makes. */
async function withFakeCanvases(run, { decode = () => Promise.resolve() } = {}) {
  const oldDocument = globalThis.document, oldImage = globalThis.Image;
  const canvases = [], images = [];

  class Context {
    constructor(canvas) {
      this.canvas = canvas;
      this.drawn = [];
      this.reads = 0;
      this.writes = 0;
      this.readsAt = [];
    }
    setTransform() {} clearRect() {} fillRect() {} save() {} restore() {}
    drawImage(image, x = 0, y = 0, width, height) { this.drawn.push({ image, x, y, width, height }); }
    getImageData(x, y, width, height) {
      this.reads += 1;
      this.readsAt.push([x, y, width, height]);

      return { data: new Uint8ClampedArray(Math.max(1, Math.ceil(width) * Math.ceil(height) * 4)) };
    }
    putImageData() { this.writes += 1; }
    beginPath() {} moveTo() {} lineTo() {} stroke() {}
  }
  class Canvas {
    constructor() {
      this.width = 1;
      this.height = 1;
      this.context = new Context(this);
      canvases.push(this);
    }
    getContext() { return this.context; }
  }

  globalThis.document = { createElement: () => new Canvas() };
  globalThis.Image = class {
    constructor() { images.push(this); }
    set src(value) { this.source = value; }
    decode() { return decode(); }
  };

  try {
    return await run({ canvases, images });
  } finally {
    globalThis.document = oldDocument;
    globalThis.Image = oldImage;
  }
}

/** The mark and the environment used by the light-ink tests below. */
function loneMark({ dpr = 2 } = {}) {
  const performance = performanceOf([ramp({ length: 25 })]);
  const [stroke] = planPenStrokes(performance, settings());
  const mark = markFromPenStroke(stroke, { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 800, height: 400, dpr, seed: 7 });

  return { stroke, mark };
}

test("the wet ink multiplies the frame's colour without reading the whole frame", async () => {
  await withFakeCanvases(async ({ canvases }) => {
    const { mark } = loneMark();
    const ink = inkLite();
    const scratch = canvases.at(-1) ?? document.createElement("canvas");

    scratch.width = Math.ceil(mark.width * mark.dpr);
    scratch.height = Math.ceil(mark.height * mark.dpr);

    // halfway through the stroke, so its newest ink is still wet
    const frame = { t: mark.duration / 2, final: false, canvas: scratch, context: scratch.context, signal: new AbortController().signal };
    const picture = await ink.frame(mark, frame);

    assert.equal(picture, scratch);
    assert.equal(scratch.context.reads, 1, "the frame is read once for the multiply");
    assert.equal(scratch.context.writes, 1, "the multiplied frame is written back");

    const [x, y, width, height] = scratch.context.readsAt[0];

    assert.ok(x >= 0 && y >= 0 && width > 0 && height > 0);
    assert.ok(width * height < scratch.width * scratch.height, "only the wet ink's rectangle is read, not the whole mark");
  });
});

test("a mark's reveal canvases are kept and reused between frames", async () => {
  await withFakeCanvases(async ({ canvases }) => {
    const { mark } = loneMark();
    const ink = inkLite();
    const scratch = canvases.at(-1) ?? document.createElement("canvas");

    scratch.width = Math.ceil(mark.width * mark.dpr);
    scratch.height = Math.ceil(mark.height * mark.dpr);

    const frame = (t) => ({ t, final: false, canvas: scratch, context: scratch.context, signal: new AbortController().signal });

    await ink.frame(mark, frame(mark.duration * .3));
    const afterFirst = canvases.length;

    await ink.frame(mark, frame(mark.duration * .6));
    await ink.frame(mark, frame(mark.duration * .8));

    assert.equal(canvases.length, afterFirst, "no canvas is allocated after the first reveal");
  });
});

test("pictures are built one at a time when many strokes are already reached", async () => {
  const never = () => new Promise(() => {});

  await withFakeCanvases(async ({ images }) => {
    const performance = performanceOf([ramp({ length: 9 }), ramp({ length: 9 }), ramp({ length: 9 })]);
    const strokes = planPenStrokes(performance, settings());
    const canvas = document.createElement("canvas");

    canvas.width = 400;
    canvas.height = 200;

    const scene = new SvgScene(canvas, () => {});
    const environment = { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 400, height: 200, dpr: 2, settings: settings(), seed: 7 };

    scene.setPlanned(performance, settings());
    // the pen has landed on every run, but none has finished and dried
    scene.advance(Math.max(...strokes.map((stroke) => stroke.start)));

    scene.draw(environment);
    await new Promise((resolve) => setTimeout(resolve, 0));
    scene.draw(environment);
    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.equal(images.length, 1, "one picture at a time, not all strokes at once");
    assert.ok(images.length < scene.strokes.length);
  }, { decode: never });
});

test("panning a baked stroke moves the settled layer without making another picture", async () => {
  await withFakeCanvases(async ({ images }) => {
    const performance = performanceOf([ramp({ length: 25 })]);
    const [stroke] = planPenStrokes(performance, settings());
    const mark = markFromPenStroke(stroke, { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 800, height: 400, dpr: 2, seed: 7 });
    const canvas = document.createElement("canvas");

    canvas.width = 1600;
    canvas.height = 800;

    const redraws = [];
    const scene = new SvgScene(canvas, () => redraws.push(true));
    const page = { width: 100, height: 50 };
    const first = { page, view: { x: 0, y: 0, zoom: 1 }, width: 800, height: 400, dpr: 2, settings: settings(), seed: 7 };

    scene.setPlanned(performance, settings());
    scene.advance(stroke.start + mark.duration + SETTLE.seconds + .01);
    scene.draw(first);

    for (let turn = 0; turn < 100 && !scene.baked.has(scene.strokes[0]); turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      scene.draw(first);
    }

    const made = images.length, drawn = scene.strokes[0];

    assert.ok(scene.baked.has(drawn), "the stroke is baked before the pan");

    const before = canvas.context.drawn.length, pixelsPerMillimetre = 8;

    scene.draw({ ...first, view: { x: 10, y: 5, zoom: 1 } });

    assert.equal(images.length, made, "the same picture is reused");
    assert.equal(canvas.context.drawn.at(-1).image, scene.settled, "the settled layer is drawn");
    assert.equal(canvas.context.drawn.at(-1).x, -10 * pixelsPerMillimetre * first.dpr, "moved left by the pan in device pixels");
    assert.ok(canvas.context.drawn.length > before);
  });
});


test("a zoom shows the last finished frame as one stand-in, then rebuilds after the view settles", async () => {
  await withFakeCanvases(async ({ images }) => {
    const performance = performanceOf([ramp({ length: 25 })]);
    const [stroke] = planPenStrokes(performance, settings());
    const canvas = document.createElement("canvas");

    canvas.width = 800;
    canvas.height = 400;

    const scene = new SvgScene(canvas, () => {});
    const page = { width: 100, height: 50 };
    const first = { page, view: { x: 0, y: 0, zoom: 1 }, width: 400, height: 200, dpr: 2, settings: settings(), seed: 7 };

    scene.setPlanned(performance, settings());
    scene.advance(stroke.start + stroke.duration + SETTLE.seconds + .01);
    scene.draw(first);

    const ready = () => scene.strokes.every((s) => scene.ready.has(scene.marks.get(s)?.mark));

    for (let turn = 0; turn < 100 && !ready(); turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      scene.draw(first);
    }

    assert.ok(scene.settled, "the first view has a finished frame");

    const made = images.length, drawn = canvas.context.drawn.length;

    scene.draw({ ...first, view: { x: 0, y: 0, zoom: 2 } });
    assert.equal(images.length, made, "a moving zoom does not start new pictures");
    assert.equal(canvas.context.drawn.length, drawn + 1, "one stand-in picture is drawn");
    assert.equal(canvas.context.drawn.at(-1).image, scene.standIn.canvas);

    // While the view keeps changing, the same stand-in is used, not a rebuilt mark for every frame.
    scene.draw({ ...first, view: { x: 0, y: 0, zoom: 2.2 } });
    assert.equal(images.length, made);
    assert.equal(canvas.context.drawn.at(-1).image, scene.standIn.canvas);

    // Once it has been still, the stand-in is dropped and the sharp pictures are built for the new zoom.
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(scene.standIn, null);
    assert.equal(scene.stableKey, scene.surfaceKey);

    scene.draw({ ...first, view: { x: 0, y: 0, zoom: 2.2 } });
    assert.notEqual(canvas.context.drawn.at(-1).image, null);
    assert.ok(scene.rebuildQueue.length > 0 || images.length > made, "the new view starts rebuilding");
  });
});

test("a zoom's old picture is scaled until its rebuilt mark is ready, and is never baked early", async () => {
  let stopDecoding = false;

  await withFakeCanvases(async () => {
    const performance = performanceOf([ramp({ length: 25 })]);
    const canvas = document.createElement("canvas");

    canvas.width = 800;
    canvas.height = 400;

    const scene = new SvgScene(canvas, () => {});
    const page = { width: 100, height: 50 };
    const first = { page, view: { x: 0, y: 0, zoom: 1 }, width: 400, height: 200, dpr: 2, settings: settings(), seed: 7 };

    scene.setPlanned(performance, settings());
    const stroke = scene.strokes[0];

    scene.advance(stroke.start + stroke.duration + SETTLE.seconds + .01);
    scene.draw(first);

    for (let turn = 0; turn < 100 && !scene.baked.has(stroke); turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      scene.draw(first);
    }

    assert.ok(scene.baked.has(stroke), "the first view has baked the stroke");
    const old = scene.marks.get(stroke), oldWidth = old.mark.width * old.mark.dpr;

    stopDecoding = true;
    scene.draw({ ...first, view: { x: 0, y: 0, zoom: 2 } });
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(scene.standIn, null, "the moving zoom has settled");

    canvas.context.drawn.length = 0;
    scene.draw({ ...first, view: { x: 0, y: 0, zoom: 2 } });

    assert.equal(scene.baked.has(stroke), false, "the old picture is not baked at the new scale");
    const placed = canvas.context.drawn.at(-1);
    assert.ok(Math.abs(placed.width - oldWidth * 2) < 2, "the old picture is drawn at twice its size, not its old size");
    assert.ok(Math.abs(placed.height - old.mark.height * old.mark.dpr * 2) < 2);

    // Even once a task has started the rebuilt mark, its old fallback stays scaled and unbaked.
    await new Promise((resolve) => setTimeout(resolve, 0));
    canvas.context.drawn.length = 0;
    scene.draw({ ...first, view: { x: 0, y: 0, zoom: 2 } });

    assert.equal(scene.baked.has(stroke), false);
    assert.ok(Math.abs(canvas.context.drawn.at(-1).width - oldWidth * 2) < 2);
  }, { decode: () => (stopDecoding ? new Promise(() => {}) : Promise.resolve()) });
});

test("a zoom's stand-in still shows a stroke that is being written or is still wet", async () => {
  await withFakeCanvases(async () => {
    const performance = performanceOf([ramp({ length: 25 })]);
    const canvas = document.createElement("canvas");

    canvas.width = 800;
    canvas.height = 400;

    const scene = new SvgScene(canvas, () => {});
    const page = { width: 100, height: 50 };
    const first = { page, view: { x: 0, y: 0, zoom: 1 }, width: 400, height: 200, dpr: 2, settings: settings(), seed: 7 };

    scene.setPlanned(performance, settings());
    const stroke = scene.strokes[0];

    // midway through the stroke, so its ink is wet and it has not finished
    scene.advance(stroke.start + stroke.duration * .5);
    scene.draw(first);

    for (let turn = 0; turn < 100 && !scene.ready.has(scene.marks.get(stroke)?.mark); turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      scene.draw(first);
    }

    assert.ok(scene.ready.has(scene.marks.get(stroke)?.mark), "its picture is ready");
    scene.draw(first);
    canvas.context.drawn.length = 0;

    scene.draw({ ...first, view: { x: 0, y: 0, zoom: 2 } });

    assert.ok(scene.standIn, "the moving zoom has a stand-in");
    assert.ok(canvas.context.drawn.length >= 2, "the stand-in and the wet stroke are both drawn");
    assert.equal(canvas.context.drawn[0].image, scene.standIn.canvas);
    assert.notEqual(canvas.context.drawn.at(-1).image, scene.standIn.canvas, "the wet stroke is over it, not frozen inside it");
  });
});

test("a dry stroke that the settled canvas would clip is drawn in the frame instead", async () => {
  await withFakeCanvases(async () => {
    const performance = performanceOf([ramp({ length: 25 })]);
    const [stroke] = planPenStrokes(performance, settings());
    const canvas = document.createElement("canvas");

    canvas.width = 800;
    canvas.height = 400;

    const scene = new SvgScene(canvas, () => {});
    // the stroke sits partly beyond the left edge of this view
    const environment = { page: { width: 100, height: 50 }, view: { x: 52, y: 0, zoom: 1 }, width: 400, height: 200, dpr: 2, settings: settings(), seed: 7 };

    scene.setPlanned(performance, settings());
    scene.advance(stroke.start + stroke.duration + SETTLE.seconds + .01);
    scene.draw(environment);

    for (let turn = 0; turn < 100 && !scene.ready.has(scene.marks.get(stroke)?.mark); turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    canvas.context.drawn.length = 0;
    scene.draw(environment);

    assert.equal(scene.baked.has(stroke), false, "it is not baked into a layer that would clip it");
    assert.ok(canvas.context.drawn.length > 0, "it is still drawn on the frame");
    assert.notEqual(canvas.context.drawn.at(-1).image, scene.settled);
  });
});

test("finished, dry strokes are baked once and later frames draw only the settled layer", async () => {
  await withFakeCanvases(async () => {
    const performance = performanceOf([ramp({ length: 9 }), ramp({ length: 9 })]);
    const canvas = document.createElement("canvas");

    canvas.width = 800;
    canvas.height = 400;

    const scene = new SvgScene(canvas, () => {});
    const environment = { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 400, height: 200, dpr: 2, settings: settings(), seed: 7 };

    scene.setPlanned(performance, settings());

    const last = scene.strokes.at(-1);

    scene.advance(last.start + last.duration + SETTLE.seconds + .01);

    for (let frame = 0; frame < 12; frame += 1) {
      scene.draw(environment);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    assert.ok(scene.settled, "the settled layer exists");
    assert.ok(scene.strokes.every((stroke) => scene.baked.has(stroke)), "every finished stroke is baked");

    const drawn = canvas.context.drawn.length;

    scene.draw(environment);

    assert.equal(canvas.context.drawn.length - drawn, 1, "one draw of the settled layer");
    assert.equal(canvas.context.drawn.at(-1).image, scene.settled);
  });
});

test("pending stroke pictures keep building when frames stop, and every reached stroke ends up drawn", async () => {
  await withFakeCanvases(async () => {
    const performance = performanceOf([ramp({ length: 9 }), ramp({ length: 9 }), ramp({ length: 9 }), ramp({ length: 9 })]);
    const strokes = planPenStrokes(performance, settings());
    const canvas = document.createElement("canvas");

    canvas.width = 800;
    canvas.height = 400;

    const redraws = [];
    const scene = new SvgScene(canvas, () => redraws.push(scene.time));
    const environment = { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 400, height: 200, dpr: 2, settings: settings(), seed: 7 };

    scene.setPlanned(performance, settings());

    const last = strokes.at(-1);

    // Every stroke has been reached and is dry, but only one frame is drawn: no more frames follow.
    scene.advance(last.start + last.duration + SETTLE.seconds + .01);
    scene.draw(environment);

    const ready = () => scene.strokes.every((stroke) => scene.ready.has(scene.marks.get(stroke)?.mark));

    for (let turn = 0; turn < 100 && !ready(); turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    assert.ok(ready(), "the build task keeps starting the next pending picture without another frame");
    assert.ok(redraws.length >= strokes.length, "each finished picture asks for a redraw");

    // The redraw that those requests asked for: with every picture ready, all strokes are baked at once.
    scene.draw(environment);

    assert.ok(scene.settled, "the settled layer exists");
    assert.ok(scene.strokes.every((stroke) => scene.baked.has(stroke)), "every reached, dry stroke is in the settled layer");
    assert.equal(canvas.context.drawn.at(-1).image, scene.settled, "the frame draws the settled layer");

    // Let any task scheduled after the last build settle before the fake page goes away.
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

test("a live stroke's older picture can finish after a newer mark replaces it, and is still handed to the worker", async () => {
  const oldDocument = globalThis.document, oldImage = globalThis.Image, oldBitmap = globalThis.createImageBitmap;
  const sent = [];

  globalThis.Image = class { set src(value) { this.source = value; } decode() { return Promise.resolve(); } };
  globalThis.createImageBitmap = async (image) => ({ image, close() {} });

  try {
    const canvas = { width: 1, height: 1, getContext: () => ({}) };
    const scene = new SvgScene(canvas, () => {});
    const points = [{ x: 2, y: 2, t: 0, v: 10, p: .5, w: 2 }, { x: 20, y: 4, t: .05, v: 10, p: .5, w: 2 }];
    const mark = { kind: "stroke", colour: "#203060", surface: "#fafaf7", strokes: [{ points, start: 0, duration: .05, width: 2, min: 2 }], duration: .05, width: 24, height: 6, dpr: 1, theme: "light", seed: 1 };
    const newer = { ...mark, seed: 2 };
    const stroke = { start: 0, duration: .05, points, kind: "stroke" };
    const oldEntry = { mark, picture: 3, key: scene.surfaceKey, fallback: null };

    // a newer version has replaced the mark by the time the older build finishes
    scene.marks.set(stroke, { mark: newer, picture: 4, key: scene.surfaceKey, fallback: oldEntry });
    scene.compositor = { pictures(message) { sent.push(message); } };

    assert.equal(await scene.buildInWorker(stroke, mark, oldEntry, scene.generation), true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].picture, 3, "the captured entry's picture number, not the newest entry's");
    assert.equal(sent[0].mark, mark);

    // a new view or sheet throws the old work away
    scene.generation += 1;
    assert.equal(await scene.buildInWorker(stroke, mark, oldEntry, scene.generation - 1), false);
    assert.equal(sent.length, 1);
  } finally {
    globalThis.document = oldDocument;
    globalThis.Image = oldImage;
    globalThis.createImageBitmap = oldBitmap;
  }
});

test("light ink answers as a canvas or as SVG, and refuses any other output", () => {
  assert.equal(inkLite().output, "canvas");
  assert.equal(inkLite({ output: "svg" }).output, "svg");
  assert.throws(() => inkLite({ output: "webgl" }), TypeError);
  assert.throws(() => inkLite({ images: "file" }), TypeError);
});

test("under forced colours light ink's SVG frame is a plain line in the mark's colour, a band a thin line under its box", () => {
  const stroke = { points: [{ x: 2, y: 3, t: 0 }, { x: 20, y: 9, t: .1 }], start: 0, duration: .1, width: 2, min: 1, box: { x: 0, y: 0, width: 24, height: 12 } };
  const mark = (kind) => ({ kind, colour: "CanvasText", surface: "Canvas", strokes: [stroke], duration: .1, width: 24, height: 12, dpr: 1, theme: "light", seed: 1, forcedColors: true });
  const frame = { t: .05, final: false };
  const pen = inkLite({ output: "svg" }).frame(mark("stroke"), frame);
  const band = inkLite({ output: "svg" }).frame(mark("band"), frame);

  assert.match(pen, /^<svg [^>]*viewBox="0 0 24 12"/);
  assert.match(pen, /stroke="CanvasText"/);
  assert.match(pen, /<path d="M2 3L20 9"/);
  assert.match(band, /<path d="M2 11L20 11" stroke-width="1.5"/);
});

test("light ink sends a worker only what a mark's picture is made from", async () => {
  const sent = [];
  const saved = globalThis.Worker;

  globalThis.Worker = class {
    postMessage(message) {
      structuredClone(message);
      sent.push(message);
      queueMicrotask(() => this.onmessage({ data: { id: message.id, picture: { svg: "", lines: [], strokeSvgs: [] } } }));
    }
  };

  try {
    const { markPictureInWorker } = await import("../src/renderer/svg/lite.js");
    const stroke = { points: [{ x: 0, y: 0, t: 0, v: 0, p: .5 }], start: 0, duration: .1, width: 2, min: 1, box: { x: 0, y: 0, width: 4, height: 4 }, owner: () => {} };

    await markPictureInWorker({ kind: "stroke", colour: "#000", surface: "#fff", strokes: [stroke], duration: .1, width: 4, height: 4, dpr: 1, theme: "light", seed: 1, element: { cannot: () => {} } });
    assert.equal(sent.length, 1);
    assert.equal("element" in sent[0].mark, false);
    assert.equal("owner" in sent[0].mark.strokes[0], false);
  } finally {
    globalThis.Worker = saved;
  }
});

test("light ink makes pictures on the main thread when its worker fails to load, and does not try it again", async () => {
  let made = 0;
  const saved = globalThis.Worker;

  globalThis.Worker = class {
    constructor() {
      made += 1;
    }

    postMessage() {
      queueMicrotask(() => this.onerror({ message: "404" }));
    }
  };

  try {
    const { markPictureInWorker } = await import(`../src/renderer/svg/lite.js?fresh=${Date.now()}`);
    const points = [{ x: 4, y: 4, t: 0, v: 20, p: .5 }, { x: 20, y: 6, t: .05, v: 20, p: .5 }, { x: 36, y: 4, t: .1, v: 20, p: .5 }];
    const mark = { kind: "stroke", colour: "#203060", surface: "#fafaf7", strokes: [{ points, start: 0, duration: .1, width: 2, min: 1 }], duration: .1, width: 40, height: 10, dpr: 1, theme: "light", seed: 1 };
    const first = await markPictureInWorker(mark);
    const second = await markPictureInWorker(mark);

    assert.match(first.svg, /^<svg/);
    assert.equal(second.svg, first.svg);
    assert.equal(made, 1);
  } finally {
    globalThis.Worker = saved;
  }
});

function findExtent(path) {
  const numbers = path.match(/-?[\d.]+/g).map(Number);
  const xs = numbers.filter((_, index) => index % 2 === 0), ys = numbers.filter((_, index) => index % 2 === 1);

  return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
}

test("a swept nib covers its footprint all along the line, and no more", () => {
  const tip = { across: 10, along: 2, angle: 0, corners: 1 };
  const line = Array.from({ length: 200 }, (_, index) => ({ x: index * .5, y: 0, tip }));
  const scales = line.map(() => 1);
  const path = sweepNib(line, 0, line.length - 1, { scales });

  findExtent(path).forEach((edge, index) => assert.ok(Math.abs(edge - [-10, 109.5, -2, 2][index]) < .05));
  assert.ok(path.match(/M/g).length < 6, "a straight line takes few shapes");

  // turned to lie across the line, it is as wide as its edge is long
  const upright = line.map((point) => ({ ...point, tip: { ...tip, angle: Math.PI / 2 } }));

  findExtent(sweepNib(upright, 0, 199, { scales })).forEach((edge, index) => assert.ok(Math.abs(edge - [-2, 101.5, -10, 10][index]) < .05));
  findExtent(sweepNib(line, 0, 0, { scales, grow: 1 })).forEach((edge, index) => assert.ok(Math.abs(edge - [-11, 11, -3, 3][index]) < .05));
});

test("tip thickness and corners reach the picture, and a round pen is drawn as before", () => {
  const markOf = (values) => {
    const all = settings({ nibWidth: 4, tipThickness: 1, corners: 0, stub: 0, ...values });
    const [stroke] = planPenStrokes(performanceOf([[[0, 0, .5], [5, 0, .5], [10, 0, .5]]]), all);

    return markFromPenStroke(stroke, { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 800, height: 400, dpr: 1, seed: 1 });
  };

  for (const pen of ["fountain-pen", "rollerball", "gel", "felt-tip"]) {
    const round = markOf({ pen });

    assert.ok(round.strokes[0].points.every((point) => point.tip === undefined), `${pen} keeps its round line`);
    assert.equal(round.strokes[0].reach, undefined);
    assert.notEqual(markSvg(markOf({ pen, corners: .8 })), markSvg(round));
  }

  assert.notEqual(markSvg(markOf({ pen: "felt-tip", tipThickness: .3 })), markSvg(markOf({ pen: "felt-tip", tipThickness: .6 })));

  const highlighters = [markOf({ pen: "highlighter" }), markOf({ pen: "highlighter", tipThickness: .22 }), markOf({ pen: "highlighter", corners: 1 })].map(markSvg);

  assert.equal(new Set(highlighters).size, 3);
  // an attribute given twice would leave the browser with no picture at all
  [...highlighters, markSvg(markOf({ pen: "felt-tip" })), markSvg(markOf({ pen: "felt-tip", corners: 1 }))].forEach((svg) => {
    assert.ok(!svg.includes("NaN") && !/<\w+(?=[^>]*\s(\w+)="[^>]*\s\1=")/.test(svg.replace(/\w+-\w+/g, "")));
  });
});

test("the end that is still moving has the shape of the nib", () => {
  const all = settings({ pen: "highlighter", nibWidth: 5, highlightWidth: 5, tipThickness: .22, nibAngle: 0, corners: 0, stub: 0 });
  const [stroke] = planPenStrokes(performanceOf([ramp({ length: 61, across: .5 })]), all);
  const mark = markFromPenStroke(stroke, { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 800, height: 400, dpr: 1, seed: 1 });
  const entry = { lines: markPicture(mark).lines };
  const { points } = mark.strokes[0];
  const reachAt = (local) => {
    const { settled, newest } = sweptMask(entry, mark, 0, local);

    return findExtent(settled + newest);
  };

  // forwards, and back again as when a replay is moved
  for (const share of [.2, .5, .9, .3]) {
    const local = share * mark.duration, pen = drawnSoFar(points, local).at(-1).x;
    const [, ahead, top, bottom] = reachAt(local);

    assert.ok(Math.abs(ahead - pen - 5 * .22 * 4 - 1) < .3, "only half the tip's thickness and a pixel ahead of the pen");
    assert.ok(Math.abs(bottom - top - 5 * 8 - 2) < .1, "and as wide as its edge is long");
  }

  assert.equal(sweptMask(entry, mark, 0, -1), null);
  assert.equal(sweptMask({ lines: [] }, { dpr: 1, strokes: [{ points, width: 3 }] }, 0, 1), null, "a round pen's mask is a line");
});

test("a sweep that grows covers the same as one made at once", () => {
  const tip = { across: 8, along: 2, angle: .4, corners: 0 };
  const line = Array.from({ length: 130 }, (_, index) => ({ x: index, y: 12 * Math.sin(index / 15), tip }));
  const growing = new GrowingSweep({ grow: 1 });

  for (const length of [1, 2, 30, 130, 60]) {
    const part = line.slice(0, length), { settled, newest } = growing.reach(part);
    const whole = findExtent(sweepNib(part, 0, length - 1, { scales: part.map(() => 1), grow: 1 }));

    findExtent(settled + newest).forEach((edge, index) => assert.ok(Math.abs(edge - whole[index]) < .15));
  }
});

test("a pen that rests halfway keeps its line's direction and width", () => {
  const flat = settings({ pen: "felt-tip", nibWidth: 3, tipThickness: .2, nibAngle: 0, corners: 0, stub: 0 });
  // straight up, along the edge of the nib, with a rest halfway
  const rests = [...Array.from({ length: 20 }, (_, index) => [0, index * .2, .5]), ...Array.from({ length: 10 }, () => [0, 3.8, .5]), ...Array.from({ length: 20 }, (_, index) => [0, 4 + index * .2, .5])];
  const [planned] = planPenStrokes(performanceOf([rests]), flat);
  const recorder = createPenRecorder();

  rests.slice(1).forEach(([x, y, pressure], index) => {
    recorder.penDown({ x: rests[index][0], y: rests[index][1] }, { x, y }, .01, pressure, flat, PENS["felt-tip"]);
    recorder.advance(.01);
  });
  recorder.finish();

  for (const { points } of [planned, recorder.strokes[0]]) {
    const widths = points.map((point) => point.w);

    assert.ok(Math.max(...widths) - Math.min(...widths) < 1e-6, "no width of its own where it rests");
  }

  const line = steadyLine(fillIn(rests.map(([x, y], index) => ({ x: x * 8, y: y * 8, t: index * .01, v: 10, p: .5 })), .6), 1.8);

  assert.ok(line.every(({ nx, ny }) => Math.abs(Math.abs(nx) - 1) < 1e-6 && Math.abs(ny) < 1e-6), "streaks stay at their distance from the middle");
});

test("with one mask for every stroke, each frame clears it before drawing, also when time goes back", () => {
  const before = globalThis.document;
  const calls = [];

  // canvases that only record what is drawn on them
  const recording = (name) => new Proxy({ transform: [1, 0, 0, 1, 0, 0] }, {
    get: (state, key) => key in state ? state[key] : (...args) => {
      if (key === "setTransform") {
        state.transform = args;
      }

      calls.push({ name, key, args, transform: state.transform });
    },
    set: (state, key, value) => (state[key] = value, true),
  });
  const fakeCanvas = (name) => {
    const context = recording(name);

    return { width: 0, height: 0, getContext: () => context };
  };

  globalThis.document = { createElement: () => fakeCanvas("mask") };

  try {
    const points = [{ x: 2, y: 5, t: 0 }, { x: 20, y: 8, t: .5 }, { x: 40, y: 5, t: 1 }];
    const mark = { duration: 1, dpr: 2, strokes: [{ start: 0, width: 4, points }] };
    const canvas = Object.assign(fakeCanvas("frame"), { width: 100, height: 20 });
    const entry = { strokes: [], lines: [points] };

    // going back to 0.4 is the mark revealed a second time from the same entry
    for (const t of [.3, .6, .4]) {
      calls.length = 0;
      reveal(mark, { t, canvas, context: canvas.getContext() }, {}, entry);

      const mask = calls.filter((call) => call.name === "mask");
      const firstStroke = mask.findIndex((call) => call.key === "stroke");
      const cleared = mask.slice(0, firstStroke).find((call) => call.key === "clearRect");

      assert.ok(firstStroke >= 0, `the mask is drawn at ${t}`);
      assert.deepEqual(cleared?.args, [0, 0, 100, 20], `the whole mask is cleared at ${t}`);
      assert.deepEqual(cleared.transform, [1, 0, 0, 1, 0, 0]);
    }
  } finally {
    globalThis.document = before;
  }
});

test("a wide highlighter band without a felt tip keeps its shading along the line", () => {
  // how far the slices' colours range in the middle of a straight band, away from its pooled ends
  const range = (width) => {
    const points = [];

    for (let x = 0; x <= 1600; x += 4) {
      const v = 500 - 400 * Math.cos(Math.PI * x / 200);

      points.push({ x, y: width, p: .5, v, t: x / 500, s: x });
    }

    const stroke = { points, start: 0, duration: 3.2, width, min: width };
    const mark = { kind: "band", colour: "#ffe14d", surface: "#ffffff", theme: "light", strokes: [stroke], width: 1600, height: width * 2, dpr: 1, seed: 7, duration: 3.2 };
    const slices = [...markPicture(mark).svg.matchAll(/<path fill="(#[0-9a-f]{6})" d="M(-?[\d.]+) /g)];
    const colours = slices.filter(([, , x]) => x > 400 && x < 1200).map(([, colour]) => rgbOf(colour));

    assert.ok(colours.length > 1, `slices are found at ${width} px`);

    return Math.max(...[0, 1, 2].map((c) => Math.max(...colours.map((rgb) => rgb[c])) - Math.min(...colours.map((rgb) => rgb[c]))));
  };
  const narrow = range(20);

  for (const width of [72, 108]) {
    assert.ok(range(width) > narrow * .6, `${width} px: ${range(width)} against ${narrow} at 20 px`);
  }
});

/** Light ink's SVG frame, its markup and the styles set on it, with a page that only keeps what it is given. */
async function svgMarkupOf(mark, t) {
  const styles = [];
  // one stand-in for each element the markup gives the attribute asked for
  const element = () => ({ innerHTML: "", setAttribute() {}, append() {}, querySelectorAll(selector) {
    return (this.innerHTML.match(new RegExp(` ${selector.slice(1, -1)}=`, "g")) ?? []).map(() => { const style = {}; styles.push(style); return { style }; });
  } });
  const oldDocument = globalThis.document, oldImage = globalThis.Image, frames = [];

  globalThis.document = { createElementNS: (_, name) => { const made = element(); if (name === "g") { frames.push(made); } return made; } };
  globalThis.Image = class { decode() { return Promise.resolve(); } };

  try {
    await inkLite({ output: "svg" }).frame(mark, { t, final: false });

    return { markup: frames[0].innerHTML, styles };
  } finally {
    globalThis.document = oldDocument;
    globalThis.Image = oldImage;
  }
}

test("in light ink's SVG a pixel that runs of several wetnesses share is wet with their mix, and no pixel is left out", async () => {
  // slow, then quicker and quicker: several wetnesses along one line
  let t = 0, x = 4;
  const points = Array.from({ length: 60 }, (_, i) => {
    const v = 8 + i * i * .6;

    x += 1;
    t += 1 / v;

    return { x, y: 10, t, v, p: .7 };
  });
  const mark = { kind: "stroke", colour: "#203060", surface: "#ffffff", strokes: [{ points, start: 0, duration: t, width: 4, min: 2 }], duration: t, width: 70, height: 20, dpr: 2, theme: "light", seed: 1 };
  const { markup, styles } = await svgMarkupOf(mark, t);

  // one picture of the wet runs, each in one grey: later runs cover earlier ones, and a shared pixel is their mix
  const wet = /<g id="ink-\d+-wet"[^>]*>(.*?)<\/g>/.exec(markup)[1];
  const greys = [...new Set([...wet.matchAll(/stroke="#([0-9a-f]{2})/g)].map((m) => parseInt(m[1], 16) / 255))].sort();
  const tables = [...markup.matchAll(/<feFuncR type="table" tableValues="([^"]*)"/g)].map((m) => m[1].split(" ").map(Number));
  // what each copy takes of a pixel of one grey, as feFuncR reads a table
  const shares = (grey) => tables.map((table) => {
    const at = grey * (table.length - 1), k = Math.min(Math.floor(at), table.length - 2);

    return table[k] + (table[k + 1] - table[k]) * (at - k);
  });

  assert.ok(greys.length >= 3, "the line has several wetnesses");
  assert.equal(tables.length, greys.length + 1, "a copy for dry and one for each wetness");
  // set as properties: a strict CSP refuses a style attribute
  assert.doesNotMatch(markup, /\sstyle=/);
  assert.equal(styles.filter((style) => style.mixBlendMode === "plus-lighter").length, tables.length, "the copies are added up");
  assert.equal(styles.filter((style) => style.isolation === "isolate").length, 1, "among themselves");

  for (let byte = 0; byte <= 255; byte += 1) {
    const taken = shares(byte / 255);

    assert.ok(Math.abs(taken.reduce((a, b) => a + b) - 1) < 1e-9, `all of a pixel of grey ${byte} is taken, once`);
  }

  // a pixel no run touches is black, and only the dry copy takes it; a run's own grey goes only to its own copy
  assert.deepEqual(shares(0), tables.map((_, j) => (j ? 0 : 1)));
  greys.forEach((grey, j) => assert.ok(shares(grey)[j + 1] > .9, "a wetness's grey is its own copy's"));
  // a pixel barely touched rounds to a grey of white or about a half, and stays wet
  assert.equal(shares(1)[0], 0);
  assert.equal(shares(.5)[0], 0);
});
