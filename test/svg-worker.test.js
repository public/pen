import test from "node:test";
import assert from "node:assert/strict";

import { DEFAULT_PARAMETERS } from "../src/presets/default-parameters.js";
import { SETTLE } from "../src/renderer/svg/ink-drying.js";
import { PENS } from "../src/simulation/pens.js";
import { drawPaths, markFlatPicture } from "../src/renderer/svg/flat-picture.js";
import { markParts, markPicture } from "../src/renderer/svg/lite-svg.js";
import { SvgScene } from "../src/renderer/svg/svg-scene.js";
import { SvgCompositor } from "../src/renderer/svg/svg-compositor.js";
import { SvgCompositorClient, supportsCompositor } from "../src/renderer/svg/svg-compositor-client.js";

/* The compositor's message protocol and the choice of the page's own path, without a browser. The drawing
   operations are checked against fake canvases; the actual pixels are compared in the browser (see report7). */

class Context {
  constructor(canvas) {
    this.canvas = canvas;
    this.drawn = [];
    this.fills = [];
    this.globalCompositeOperation = "source-over";
  }
  setTransform() {}
  clearRect() { this.cleared = (this.cleared ?? 0) + 1; }
  fillRect(x, y, width, height) { this.fills.push([x, y, width, height]); }
  save() {} restore() {}
  drawImage(image, ...args) { this.drawn.push({ image, args, operation: this.globalCompositeOperation }); }
  getImageData(x, y, width, height) { return { data: new Uint8ClampedArray(Math.max(1, Math.ceil(width) * Math.ceil(height) * 4)) }; }
  putImageData() {}
  beginPath() {} moveTo() {} lineTo() {} stroke() {}
}

class Canvas {
  constructor(width = 1, height = 1) {
    this.width = width;
    this.height = height;
    this.context = new Context(this);
  }
  getContext() { return this.context; }
}

test("the compositor is used only when the canvas can be transferred and the browser has the worker pieces", () => {
  const canvas = { transferControlToOffscreen() {} };
  const env = { Worker: class {}, OffscreenCanvas: class {}, createImageBitmap() {} };

  assert.equal(supportsCompositor(canvas, env), true);
  assert.equal(supportsCompositor({}, env), false);
  assert.equal(supportsCompositor(canvas, { ...env, Worker: undefined }), false);
  assert.equal(supportsCompositor(canvas, { ...env, OffscreenCanvas: undefined }), false);
  assert.equal(supportsCompositor(canvas, { ...env, createImageBitmap: undefined }), false);
});

test("the client transfers the canvas once, pictures once, and only the newest frame waits for the worker", () => {
  const posted = [];
  const worker = {
    postMessage(message, transfer) { posted.push({ message, transfer }); },
    onmessage: null,
    onerror: null,
  };
  let transferred = 0;
  const canvas = { transferControlToOffscreen() { transferred += 1; return { kind: "offscreen" }; } };
  const client = new SvgCompositorClient(canvas, { createWorker: () => worker });

  assert.equal(transferred, 1);
  assert.deepEqual(posted[0].message, { type: "init", canvas: { kind: "offscreen" } });
  assert.deepEqual(posted[0].transfer, [{ kind: "offscreen" }]);

  const whole = { kind: "whole" }, one = { kind: "one" };
  client.pictures({ id: 3, picture: 9, mark: { duration: 1 }, lines: [[]], transmittance: null, whole, strokes: [one] });
  assert.equal(posted[1].message.type, "pictures");
  assert.equal(posted[1].message.id, 3);
  assert.equal(posted[1].message.picture, 9);
  assert.deepEqual(posted[1].transfer, [whole, one]);

  client.frame({ key: "a", time: 1 });
  assert.equal(posted[2].message.type, "frame");
  assert.equal(posted[2].message.seq, 1);

  // the worker is still drawing the first one
  client.frame({ key: "a", time: 2, bakes: ["early"] });
  client.frame({ key: "a", time: 3, bakes: ["late"] });
  assert.equal(posted.length, 3);

  worker.onmessage({ data: { type: "drawn", seq: 1 } });
  assert.equal(client.drawn, 1);
  assert.equal(posted.length, 4);
  assert.equal(posted[3].message.time, 3, "a frame that is out of date is never drawn");
  assert.deepEqual(posted[3].message.bakes, ["early", "late"], "but what it settled is");
  assert.ok(!posted[3].message.changed);

  // to another view and back, before the worker saw either
  client.frame({ key: "b", time: 4, bakes: ["lost"] });
  client.frame({ key: "a", time: 5, bakes: ["again"] });
  worker.onmessage({ data: { type: "error" } });
  assert.deepEqual([posted[4].message.time, posted[4].message.changed, posted[4].message.bakes], [5, true, ["again"]], "a failed frame does not stop the next");

  // the frame that waits needs the picture that a new one replaces
  client.frame({ key: "a", time: 6 });
  client.pictures({ id: 3, picture: 10, mark: { duration: 1 }, lines: [[]], transmittance: null, whole, strokes: [] });
  assert.deepEqual(posted.slice(5).map(({ message }) => message.type), ["frame", "pictures"]);
});

test("the worker composes bakes, the settled layer, and one stroke picture from the frame inputs", () => {
  const canvases = [];
  const make = (width, height) => { const canvas = new Canvas(width, height); canvases.push(canvas); return canvas; };
  const visible = new Canvas(400, 200);
  const compositor = new SvgCompositor(visible, { canvasFactory: make });
  const whole = { kind: "whole" };
  const mark = { dpr: 2, duration: 1, width: 50, height: 25, theme: "light", strokes: [] };
  const page = { width: 100, height: 50 };
  const view = { x: 0, y: 0, zoom: 1 };
  const settings = { surface: "paper", paperColor: "#f5f0e3" };

  compositor.handle({ type: "pictures", id: 1, picture: 7, mark, lines: [[]], transmittance: null, whole, strokes: [] });
  compositor.handle({
    type: "frame", key: "one", time: 2, page, view, width: 400, height: 200, dpr: 1, settings,
    standIn: false,
    bakes: [{ id: 1, picture: 7, origin: { x: 10, y: 20 }, moved: { x: 0, y: 0 }, kind: "stroke" }],
    items: [],
  });

  const settled = canvases.at(-1);

  assert.equal(settled.width, 400);
  assert.equal(settled.height, 200);
  assert.deepEqual(settled.context.fills, [[0, 0, 400, 200]], "the settled layer is paper all across");
  assert.deepEqual(settled.context.drawn.at(-1).image, whole);
  assert.deepEqual(settled.context.drawn.at(-1).args.slice(0, 2), [20, 40], "the picture's origin is in device pixels");
  assert.equal(visible.context.drawn.at(-1).image, settled, "the frame blits the settled layer");

  // A second frame draws the reachable stroke from its whole picture, because its pen has finished.
  compositor.handle({
    type: "frame", key: "one", time: 2, page, view, width: 400, height: 200, dpr: 1, settings,
    standIn: false,
    bakes: [],
    items: [{ id: 2, picture: 8, start: 0, duration: 1, kind: "stroke", origin: { x: 3, y: 4 } }],
  });
  assert.equal(compositor.entry(2, 8), undefined, "a missing picture is skipped");

  compositor.handle({ type: "pictures", id: 2, picture: 8, mark, lines: [[]], transmittance: null, whole: { kind: "other" }, strokes: [] });
  compositor.handle({
    type: "frame", key: "one", time: 2, page, view, width: 400, height: 200, dpr: 1, settings,
    standIn: false,
    bakes: [],
    items: [{ id: 2, picture: 8, start: 0, duration: 1, kind: "stroke", origin: { x: 3, y: 4 } }],
  });

  assert.deepEqual(visible.context.drawn.at(-1).args.slice(0, 2), [6, 8], "the stroke picture is placed at its origin");
});

test("a new view keeps the worker's last frame as a stand-in and drops the settled layer", () => {
  const canvases = [];
  const make = (width, height) => { const canvas = new Canvas(width, height); canvases.push(canvas); return canvas; };
  const visible = new Canvas(400, 200);
  const compositor = new SvgCompositor(visible, { canvasFactory: make });
  const page = { width: 100, height: 50 };
  const settings = { surface: "paper", paperColor: "#f5f0e3" };
  const frame = (key, zoom, standIn = false, view = { x: 0, y: 0, zoom }) => ({
    type: "frame", key, time: 2, page, view, width: 400, height: 200, dpr: 1, settings, standIn, bakes: [], items: [],
  });

  compositor.handle(frame("one", 1));
  assert.equal(compositor.settled, null);

  compositor.handle(frame("two", 2, true));

  assert.ok(compositor.standIn, "the previous frame is kept");
  assert.equal(compositor.key, "two");
  assert.equal(compositor.settled, null, "the old settled layer is not reused at another scale");
  assert.equal(visible.context.drawn.at(-1).image, compositor.standIn.canvas);

  compositor.handle({ type: "reset" });
  assert.equal(compositor.entries.size, 0);
  assert.equal(compositor.standIn, null);
  assert.equal(compositor.key, null);
});

test("a canvas without transferControlToOffscreen keeps the page's own drawing path", () => {
  const context = new Context();
  const canvas = { width: 100, height: 50, getContext: () => context };
  const scene = new SvgScene(canvas, () => {});
  const page = { width: 100, height: 50 };

  assert.equal(scene.compositor, null);
  assert.equal(scene.context, context);

  scene.draw({ page, view: { x: 0, y: 0, zoom: 1 }, width: 100, height: 50, dpr: 1, settings: { surface: "paper", paperColor: "#f5f0e3" }, seed: 1 });

  assert.equal(scene.compositor, null, "the fallback never hands the canvas over");
  assert.ok(context.fills.length > 0, "the page draws its own paper");
  assert.equal(context.cleared, 1);
});

test("a panned settled layer moves in device pixels, and an old picture is placed at its scaled target", () => {
  const canvases = [];
  const make = (width, height) => { const canvas = new Canvas(width, height); canvases.push(canvas); return canvas; };
  const visible = new Canvas(800, 400);
  const compositor = new SvgCompositor(visible, { canvasFactory: make });
  const whole = { kind: "whole" };
  const mark = { dpr: 2, duration: 1, width: 50, height: 25, theme: "light", strokes: [] };
  const page = { width: 100, height: 50 };
  const view = { x: 0, y: 0, zoom: 1 };
  const settings = { surface: "paper", paperColor: "#f5f0e3" };
  const frame = (extra) => ({
    type: "frame", key: "one", time: 2, page, view, width: 400, height: 200, dpr: 2, settings,
    standIn: false, bakes: [], items: [], ...extra,
  });

  compositor.handle({ type: "pictures", id: 1, picture: 7, mark, lines: [[]], transmittance: null, whole, strokes: [] });
  compositor.handle(frame({ bakes: [{ id: 1, picture: 7, origin: { x: 10, y: 20 }, moved: { x: 0, y: 0 }, kind: "stroke" }] }));

  assert.deepEqual(visible.context.drawn.at(-1).args.slice(0, 2), [0, 0]);
  const settled = canvases.at(-1);

  // 10 mm at 4 CSS px/mm and 2 device px per CSS px is 80 device pixels
  compositor.handle({ ...frame({}), view: { x: 10, y: 0, zoom: 1 } });
  assert.equal(visible.context.drawn.at(-1).image, settled);
  assert.deepEqual(visible.context.drawn.at(-1).args.slice(0, 2), [-80, 0]);

  compositor.handle({ type: "pictures", id: 2, picture: 8, mark, lines: [[]], transmittance: null, whole: { kind: "old" }, strokes: [] });
  compositor.handle(frame({
    items: [{ id: 2, picture: 8, start: 0, duration: 1, kind: "stroke", origin: { x: 3, y: 4 }, target: { x: 10, y: 20, width: 30, height: 40 } }],
  }));

  assert.deepEqual(visible.context.drawn.at(-1).args, [10, 20, 30, 40], "the target rectangle wins over the old origin");
});

test("a zoom's worker stand-in draws the strokes still being written over the old frame", () => {
  const canvases = [];
  const make = (width, height) => { const canvas = new Canvas(width, height); canvases.push(canvas); return canvas; };
  const visible = new Canvas(800, 400);
  const compositor = new SvgCompositor(visible, { canvasFactory: make });
  const page = { width: 100, height: 50 };
  const view = { x: 0, y: 0, zoom: 1 };
  const settings = { surface: "paper", paperColor: "#f5f0e3" };
  const mark = { dpr: 2, duration: .5, width: 50, height: 25, theme: "light", strokes: [] };
  const frame = (extra) => ({
    type: "frame", key: "one", time: 1, page, view, width: 400, height: 200, dpr: 2, settings,
    standIn: false, bakes: [], items: [], ...extra,
  });

  compositor.handle({ type: "pictures", id: 1, picture: 7, mark, lines: [[]], transmittance: null, whole: { kind: "whole" }, strokes: [] });
  compositor.handle(frame({}));
  const oldFrame = compositor.standIn;
  assert.equal(oldFrame, null);

  // change the view: the worker keeps the last frame as a stand-in
  compositor.handle(frame({ key: "two", view: { x: 0, y: 0, zoom: 2 }, standIn: true }));

  assert.ok(compositor.standIn, "the old finished frame is kept");
  const drawn = visible.context.drawn.length;
  const target = { x: 10, y: 20, width: 30, height: 40 };

  compositor.handle(frame({
    key: "two", view: { x: 0, y: 0, zoom: 2 }, standIn: true,
    items: [{ id: 1, picture: 7, start: 0, duration: .5, kind: "stroke", origin: { x: 3, y: 4 }, target }],
  }));

  assert.ok(visible.context.drawn.length > drawn, "the wet stroke is drawn too");
  assert.deepEqual(visible.context.drawn.at(-1).args, [10, 20, 30, 40], "at its scaled target over the stand-in");
});

test("a line that is still being drawn is prepared once per picture, and has plain ink up to the pen", () => {
  const scene = new SvgScene({ width: 800, height: 400, getContext: () => new Context() }, () => {});
  const environment = { page: { width: 100, height: 50 }, view: { x: 0, y: 0, zoom: 1 }, width: 800, height: 400, dpr: 1, seed: 1 };
  const draw = (count) => {
    for (let index = 0; index < count; index += 1) {
      const x = scene.time * 100;

      scene.advance(.004);
      scene.penDown({ x, y: 0 }, { x: scene.time * 100, y: 0 }, .004, .5, DEFAULT_PARAMETERS, PENS["fountain-pen"]);
    }

    return scene.recorder.current;
  };
  const penAt = (stroke) => 400 + stroke.points.at(-1).x * 8;

  scene.compositor = { pictures() {} };
  // no picture gets made here, so the first one stays on its way
  scene.startBuild = () => {};

  const stroke = draw(20), first = scene.markFor(stroke, environment);
  const before = scene.itemFor(stroke, first, environment);

  assert.equal(before.picture, null);
  assert.ok(Math.abs(before.tail.points.at(-1).x - penAt(stroke)) < 1e-6, "there is ink before there is a picture");
  assert.equal(before.tail.points.length, stroke.points.length);

  draw(20);
  assert.equal(scene.markFor(stroke, environment), first, "a newer mark would only be thrown away");

  // the picture arrives, and the line goes on
  scene.ready.add(first);
  stroke.warming = null;
  stroke.restUntil = Infinity;
  draw(20);
  assert.equal(scene.markFor(stroke, environment), first, "a rest between pictures");

  const { picture, tail } = scene.itemFor(stroke, first, environment);

  assert.ok(picture);
  assert.ok(tail.points.length > 40 && tail.points.length < 50, "only what the picture lacks, and a little overlap");
  assert.ok(Math.abs(tail.points.at(-1).x - penAt(stroke)) < 1e-6);

  // the pen lifts: no more rest, and no gap until the last picture is there
  scene.recorder.finish();
  scene.advance(SETTLE.seconds * 2);

  const last = scene.markFor(stroke, environment);

  assert.notEqual(last, first);
  assert.ok(scene.itemFor(stroke, last, environment).tail);
  scene.ready.add(last);
  assert.equal(scene.itemFor(stroke, last, environment).tail, undefined);
});

test("a long line's paths are drawn in the worker, so that its SVG stays short", async () => {
  const points = Array.from({ length: 900 }, (_, index) => ({ x: 200 + 190 * Math.sin(index / 9), y: 10 + index / 4, t: index / 250, v: 300 + index % 90, p: .5, w: 3 }));
  const markOf = (count) => ({ kind: "stroke", colour: "#203060", surface: "#fafaf7", strokes: [{ points: points.slice(0, count), start: 0, duration: 4, width: 3, min: 3 }], duration: 4, width: 400, height: 260, dpr: 1, theme: "light", seed: 1 });
  const saved = [globalThis.OffscreenCanvas, globalThis.Path2D, globalThis.FileReader];
  const drawn = { fills: 0, strokes: 0 };

  globalThis.Path2D = class {};
  globalThis.OffscreenCanvas = class {
    getContext() { return { setTransform() {}, fill() { drawn.fills += 1; }, stroke() { drawn.strokes += 1; } }; }
    async convertToBlob() { return "blob"; }
  };
  globalThis.FileReader = class { readAsDataURL() { this.result = "data:image/png;base64,AAAA"; queueMicrotask(() => this.onload()); } };

  try {
    const short = markOf(8), long = markOf(900);

    assert.equal((await markFlatPicture(short)).svg, markPicture(short).svg, "a short one is left as it is");

    const whole = markPicture(long), flat = await markFlatPicture(long), { cov, paint, channels } = markParts(long).parts;

    assert.ok(flat.svg.length < whole.svg.length / 10);
    assert.equal(flat.svg.match(/<image /g).length, 3, "one image for each layer it has");
    assert.equal(flat.svg.match(/<filter /g).length, whole.svg.match(/<filter /g).length);
    assert.deepEqual(flat.lines, whole.lines);
    assert.equal(drawn.strokes, (cov + paint + channels).match(/<path /g).length, "with every path in them");
    assert.equal(drawn.fills, 0);
  } finally {
    [globalThis.OffscreenCanvas, globalThis.Path2D, globalThis.FileReader] = saved;
  }
});

test("paths are drawn as the SVG says, and take from their group what they leave out", () => {
  const seen = [];
  const note = (what, colour) => function draw(path) { seen.push([what, this[colour], this.globalAlpha, what === "stroke" ? this.lineWidth : null, path]); };
  const context = { fill: note("fill", "fillStyle"), stroke: note("stroke", "strokeStyle") };

  drawPaths(context, '<path stroke="#123456" stroke-opacity=".5" stroke-width="2.5" d="M1 2"/><path fill="none" stroke-width="3" d="M3 4"/><path stroke="none" d="M5 6Z"/>', { fill: "#fff", stroke: "#eee" }, (d) => d);
  assert.deepEqual(seen, [["fill", "#fff", 1, null, "M1 2"], ["stroke", "#123456", .5, 2.5, "M1 2"], ["stroke", "#eee", 1, 3, "M3 4"], ["fill", "#fff", 1, null, "M5 6Z"]]);
});

test("from close by, only what is seen of a stroke gets a picture, and the last one of all of it is kept", async () => {
  const { SvgScene } = await import("../src/renderer/svg/svg-scene.js");
  const { coversView, markFromPenStroke } = await import("../src/renderer/svg/pen-mark.js");
  const scene = Object.create(SvgScene.prototype);
  const points = Array.from({ length: 50 }, (_, index) => ({ x: index - 25, y: 0, t: index / 50, v: 50, p: .5, w: .5 }));
  const stroke = { kind: "stroke", colour: "#203060", points, start: 0, duration: 1, seed: 1 };
  const at = (zoom, x = 0) => ({ page: { width: 100, height: 50 }, view: { x, y: 0, zoom }, width: 800, height: 400, dpr: 1, seed: 1, surface: "#fafaf7", theme: "light", settings: {} });
  const entryAt = (picture, environment, fallback) => ({ picture, mark: markFromPenStroke(stroke, environment), view: environment.view, pixelsPerMillimetre: 8 * environment.view.zoom, width: 800, height: 400, fallback });

  scene.ready = new WeakSet();

  const far = entryAt(1, at(1), null), near = entryAt(2, at(16), far);

  assert.equal(far.mark.whole, undefined);
  assert.ok(near.mark.width <= 800 * 1.4 + 1, "not sixteen times as wide");
  assert.ok(coversView(near.mark, at(16)));

  scene.ready.add(far.mark);
  scene.dropOlder(far);
  assert.equal(scene.standInFor(near, at(16)), far, "until its own is ready");
  scene.ready.add(near.mark);
  scene.dropOlder(near);
  assert.equal(near.fallback, far);
  assert.equal(scene.standInFor(near, at(16)), near);
  assert.equal(scene.standInFor(near, at(4)), far, "zooming out shows more than the newest has");

  // the view moves to another part of the stroke
  assert.equal(scene.standInFor(near, at(16, 15)), far);
  assert.ok(scene.onScreen(near, at(16, 15)), "it is there, though its picture is not");
  assert.ok(!scene.onScreen(near, at(16, 45)));

  const next = entryAt(3, at(16, 15), near);

  scene.ready.add(next.mark);
  scene.dropOlder(next);
  assert.equal(next.fallback, far, "one of the whole stroke, and not every part of it there has been");
});

test("the worker keeps the picture that the page keeps, and drops one that comes too late", () => {
  const compositor = new SvgCompositor({ width: 10, height: 10, getContext: () => ({}) }, { canvasFactory: () => ({}) });
  const add = (picture, keep) => compositor.pictures({ id: 7, picture, mark: {}, lines: [], whole: {}, strokes: [], keep });
  const held = () => [...compositor.entries.keys()].join(" ");

  add(1);
  add(2, 1);
  assert.equal(held(), "7:1 7:2");
  add(4, 1);
  add(3, 1);
  assert.equal(held(), "7:1 7:4");
  add(5);
  assert.equal(held(), "7:5");
});

/** Light ink with a stand-in worker that answers when told to, and a page that only counts what it decodes. */
async function withPictureWorker(run) {
  const saved = [globalThis.Worker, globalThis.Image, globalThis.document];
  const page = { posted: [], answered: 0, decoded: 0 };

  globalThis.Worker = class {
    constructor() { page.worker = this; }
    postMessage(message) { page.posted.push(message); }
    terminate() {}
  };
  globalThis.Image = class { decode() { page.decoded += 1; return Promise.resolve(); } };
  globalThis.document = { createElement: () => new Canvas() };
  page.answer = () => {
    while (page.answered < page.posted.length) {
      const { id } = page.posted[page.answered++];

      page.worker.onmessage({ data: { id, picture: { svg: "<svg/>", lines: [], strokeSvgs: [] } } });
    }
  };

  try {
    // a module of its own: its worker is this test's
    const { inkLite, markPictureInWorker } = await import(`../src/renderer/svg/lite.js?worker=${Math.random()}`);

    await run(page, inkLite(), markPictureInWorker);
  } finally {
    [globalThis.Worker, globalThis.Image, globalThis.document] = saved;
  }
}

const lightMark = (seed) => {
  const points = [{ x: 4, y: 4, t: 0, v: 20, p: .5 }, { x: 36, y: 4, t: .1, v: 20, p: .5 }];

  return { kind: "stroke", colour: "#203060", surface: "#fafaf7", strokes: [{ points, start: 0, duration: .1, width: 2, min: 1 }], duration: .1, width: 40, height: 10, dpr: 1, theme: "light", seed };
};
const ask = (ink, mark) => ink.frame(mark, { t: .1, final: true });
const asked = (page) => page.posted.map(({ mark }) => mark.seed);

test("light ink does not make the pictures of marks released while they waited for its worker", async () => {
  await withPictureWorker(async (page, ink) => {
    const first = Array.from({ length: 60 }, (_, index) => lightMark(index));
    const old = first.map((mark) => ask(ink, mark));

    first.forEach((mark) => ink.release(mark));

    const again = Array.from({ length: 60 }, (_, index) => ask(ink, lightMark(100 + index)));
    const already = asked(page).filter((seed) => seed < 100).length;

    assert.ok(already <= 2, "the worker has only a couple at a time");
    page.answer();

    assert.ok((await Promise.all(again)).every((canvas) => canvas instanceof Canvas), "every mark still there has its picture");
    assert.equal(page.posted.length, 60 + already);
    assert.equal(page.decoded, 60 + already, "nothing is decoded for a mark that was dropped");

    const answers = await Promise.all(old);

    assert.equal(answers.filter((answer) => answer === null).length, 60 - already);
  });
});

test("a mark released and asked for again has its picture from the new request", async () => {
  await withPictureWorker(async (page, ink) => {
    const marks = [lightMark(1), lightMark(2), lightMark(3)];
    const old = marks.map((mark) => ask(ink, mark));

    ink.release(marks[2]);

    const again = ask(ink, marks[2]);

    page.answer();
    assert.equal(await old[2], null);
    assert.ok(await again instanceof Canvas);
    assert.deepEqual(asked(page), [1, 2, 3]);
  });
});

test("the pictures' worker is given its jobs in the order they were asked for", async () => {
  await withPictureWorker(async (page, ink, markPictureInWorker) => {
    const made = Array.from({ length: 8 }, (_, index) => markPictureInWorker(lightMark(index)));

    page.answer();
    await Promise.all(made);
    assert.deepEqual(asked(page), [0, 1, 2, 3, 4, 5, 6, 7]);
  });
});

test("when the worker fails, every mark still there is made on the page, and no released one", async () => {
  await withPictureWorker(async (page, ink) => {
    let read = 0;
    const marks = Array.from({ length: 6 }, (_, index) => lightMark(index));
    const released = marks[4];
    const { strokes } = released;

    Object.defineProperty(released, "strokes", { get() { read += 1; return strokes; } });

    const frames = marks.map((mark) => ask(ink, mark));

    ink.release(released);
    page.worker.onerror({ message: "404" });

    const answers = await Promise.all(frames);

    assert.equal(answers[4], null);
    assert.equal(read, 0, "nothing was made of it");
    assert.ok(answers.filter((_, index) => index !== 4).every((canvas) => canvas instanceof Canvas));
  });
});

test("the worker's canvas takes the size of the view each frame is made for, which the page cannot give it any more", () => {
  const visible = new Canvas(2880, 1686);
  const compositor = new SvgCompositor(visible, { canvasFactory: (width, height) => new Canvas(width, height) });
  const settings = { surface: "paper", paperColor: "#f5f0e3" };
  const frame = (width, height) => ({
    type: "frame", key: `${width}x${height}`, time: 0, page: { width: 132, height: 222 }, view: { x: 0, y: 0, zoom: 1 },
    width, height, dpr: 2, settings, standIn: false, bakes: [], items: [],
  });

  compositor.handle(frame(390, 656));

  assert.deepEqual([visible.width, visible.height], [780, 1312]);
  assert.deepEqual(visible.context.fills.at(-1), [0, 0, 780, 1312], "the paper covers the new size");

  compositor.handle(frame(1440, 843));

  assert.deepEqual([visible.width, visible.height], [2880, 1686]);
});

test("whether a mark fits the settled layer goes by the size of the frame, not of the canvas the page handed over", () => {
  const scene = new SvgScene({ width: 2880, height: 1200, getContext: () => new Context() }, () => {});
  const low = { dpr: 2, origin: { x: 10, y: 620 }, width: 50, height: 25 };

  scene.environment = { width: 390, height: 656, dpr: 2 };

  assert.equal(scene.fitsSettled(low, { x: 0, y: 0 }), true, "in the taller frame it is on the sheet");
  assert.equal(scene.fitsSettled({ ...low, origin: { x: 500, y: 20 } }, { x: 0, y: 0 }), false, "right of the narrower one it is not");
});
