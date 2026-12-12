import test from "node:test";
import assert from "node:assert/strict";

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

test("the client transfers the canvas once, pictures once, and can wait for a frame's acknowledgement", () => {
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
  assert.equal(posted[2].message.ack, false);

  client.ack = true;
  client.frame({ key: "a", time: 2 });
  assert.equal(posted[3].message.seq, 2);
  assert.equal(posted[3].message.ack, true);

  worker.onmessage({ data: { type: "drawn", seq: 2 } });
  assert.equal(client.drawn, 2);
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
