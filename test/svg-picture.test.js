import test from "node:test";
import assert from "node:assert/strict";

import { DEFAULT_PARAMETERS } from "../src/presets/default-parameters.js";
import { planPenStrokes } from "../src/renderer/svg/pen-mark.js";
import { drawPicture, pictureBlob, pictureMarks } from "../src/playground/svg-picture.js";

/* The SVG renderer's picture, without a browser: the marks are made for the picture's own pixels, and the
   paper is the sheet's or absent. What a browser alone can confirm is that light ink's SVG filters decode and
   look right at the size asked for. */

function fakePerformance() {
  const count = 60;

  return {
    x: Float32Array.from({ length: count }, (_, index) => index / 10),
    y: Float32Array.from({ length: count }, (_, index) => Math.sin(index / 10)),
    height: Float32Array.from({ length: count }, (_, index) => (index < 5 || index > 45 ? 10 : 0)),
    pressure: Float32Array.from({ length: count }, () => 0.5),
    turn: Float32Array.from({ length: count }, () => 0),
    tools: [],
    duration: count / 500,
  };
}

const page = { width: 132, height: 95 };
const strokes = planPenStrokes(fakePerformance(), DEFAULT_PARAMETERS);

/** A canvas and a context that remember what was drawn on them. */
function fakeCanvas() {
  const calls = [];
  const context = {
    calls,
    fillStyle: "",
    globalCompositeOperation: "source-over",
    fillRect(...args) {
      calls.push({ what: "paper", colour: this.fillStyle, args });
    },
    drawImage(picture, x, y) {
      calls.push({ what: "ink", picture, x, y, blend: this.globalCompositeOperation });
    },
  };
  const canvas = { width: 0, height: 0, calls, getContext: () => context };

  return canvas;
}

/** Light ink's picture of a mark, as a recognisable rectangle of its own, and the frames it was asked for. */
function fakeInk(frames = []) {
  return {
    frame(mark, frame) {
      frames.push(frame);

      return { width: Math.ceil(mark.width), height: Math.ceil(mark.height), mark };
    },
  };
}

test("a picture's marks are made at the picture's own pixels, not the screen's", () => {
  const small = pictureMarks(strokes, { page, view: { x: 0, y: 0, zoom: 1 }, width: 400, height: 300 });
  const large = pictureMarks(strokes, { page, view: { x: 0, y: 0, zoom: 1 }, width: 1600, height: 1200 });

  assert.equal(small.length, 1);
  assert.equal(large.length, 1);
  // One picture pixel per CSS pixel, and the line four times as wide in a picture four times as wide.
  assert.equal(large[0].mark.dpr, 1);
  assert.ok(large[0].mark.strokes[0].width > small[0].mark.strokes[0].width * 3.9);
  assert.ok(large[0].mark.strokes[0].width < small[0].mark.strokes[0].width * 4.1);
});

/** A page of its own for each canvas asked for: the picture first, then any a reveal needs. */
function canvasFactory() {
  const made = [];

  return { made, makeCanvas: () => {
    const canvas = fakeCanvas();

    made.push(canvas);

    return canvas;
  } };
}

test("the picture is the sheet's paper and its ink, at the size asked for", async () => {
  const { made, makeCanvas } = canvasFactory();
  const canvas = await drawPicture(strokes, { page, view: { x: 0, y: 0, zoom: 1 }, width: 640, height: 480, settings: { ...DEFAULT_PARAMETERS, surface: "paper" } }, { ink: fakeInk(), makeCanvas });

  assert.equal(made[0], canvas, "the picture is the first canvas made");
  assert.equal(canvas.width, 640);
  assert.equal(canvas.height, 480);

  const [paper, ...ink] = canvas.calls;

  assert.equal(paper.what, "paper");
  assert.deepEqual(paper.args, [0, 0, 640, 480]);
  assert.equal(paper.colour, DEFAULT_PARAMETERS.paperColor);
  assert.equal(ink.length, 1, "one stroke, one picture");
  assert.equal(ink[0].what, "ink");
  assert.equal(ink[0].blend, "source-over");
});

test("a transparent picture leaves the paper out and keeps the ink", async () => {
  const { makeCanvas } = canvasFactory();
  const canvas = await drawPicture(strokes, { page, view: { x: 0, y: 0, zoom: 1 }, width: 320, height: 240, settings: DEFAULT_PARAMETERS, transparent: true }, { ink: fakeInk(), makeCanvas });

  assert.equal(canvas.calls.filter((call) => call.what === "paper").length, 0);
  assert.equal(canvas.calls.filter((call) => call.what === "ink").length, 1);
});

test("a picture taken while the pen writes draws only as far as it has got", async () => {
  const { makeCanvas } = canvasFactory();
  const frames = [];
  const at = { page, view: { x: 0, y: 0, zoom: 1 }, width: 320, height: 240, settings: DEFAULT_PARAMETERS };

  // The stroke starts where the pen first touches the paper, a little into the run.
  assert.ok(strokes[0].start > 0);

  const before = await drawPicture(strokes, { ...at, time: strokes[0].start / 2 }, { ink: fakeInk(frames), makeCanvas });

  assert.equal(before.calls.filter((call) => call.what === "ink").length, 0);
  assert.equal(frames.length, 0, "no picture is made for a stroke the pen has not reached");

  const midway = strokes[0].start + strokes[0].duration / 2;
  const during = await drawPicture(strokes, { ...at, time: midway }, { ink: fakeInk(frames), makeCanvas });

  assert.equal(during.calls.filter((call) => call.what === "ink").length, 1);
  assert.equal(frames.length, 1);
  assert.equal(frames[0].final, false, "the stroke is not finished yet");
  assert.ok(frames[0].t < strokes[0].duration);

  const after = await drawPicture(strokes, { ...at, time: strokes[0].start + strokes[0].duration + 10 }, { ink: fakeInk(frames), makeCanvas });

  assert.equal(after.calls.filter((call) => call.what === "ink").length, 1);
  assert.equal(frames.at(-1).final, true, "dry ink is its whole picture");
});

test("a picture canvas becomes a PNG blob, and says so when it cannot", async () => {
  const made = {};

  const good = { toBlob: (use) => use(made) };

  assert.equal(await pictureBlob(good), made);

  const bad = { toBlob: (use) => use(null) };

  await assert.rejects(() => pictureBlob(bad), /could not be made/);
});
