import test from "node:test";
import assert from "node:assert/strict";
import { nameNib } from "../src/simulation/felt-nib.js";
import { SheetRecording, replaySheet } from "../src/simulation/sheet-recording.js";
import { describeLine, findFootprint, findNibReach, outlineFootprint } from "../src/simulation/pen-contact.js";
import { PENS } from "../src/simulation/pens.js";
import { PEN_PRESETS } from "../src/presets/pen-presets.js";
import { updateOlderDrawing } from "../src/playground/older-highlighter.js";
import { describeInLink, readLink } from "../src/playground/settings-link.js";

import { namePens } from "../src/playground/named-pens.js";
import { createColourFinder, dressPen, plotFromLayers, preparePlot } from "../src/playground/plot-pens.js";
import { DEFAULT_SETTINGS } from "../src/playground/settings.js";
import { cutPerformance } from "../src/plotter/cut-performance.js";
import { checkPlot, measureLine, placePlot, shortenTravel } from "../src/plotter/plot.js";
import { estimatePlot, performPlot } from "../src/plotter/plotter-motion.js";
import { readColour, readSvgLines } from "../src/plotter/svg-lines.js";

const PAGE = { width: 132, height: 95 };
const near = (one, other, spare = 0.02) => Math.abs(one - other) <= spare;

function plotOf(lines, more = {}) {
  return checkPlot({ width: 100, height: 80, pens: [{ pen: "rollerball" }], lines: lines.map((points) => ({ xs: points.map(([x]) => x), ys: points.map(([, y]) => y), pen: 0 })), ...more });
}

const place = (plot) => placePlot(plot, { left: -50, right: 50, top: 40, bottom: -40 });

test("a plot is checked: numbers are limited, unknown pens replaced, and nothing broken gets through", () => {
  const plot = checkPlot({
    width: 1e9, height: "tall", pens: [{ pen: "laser", nibWidth: 900, inkColor: "url(x)", evil: 1 }],
    lines: [{ xs: [1, NaN, 5], ys: [2, 3, Infinity], pen: 77, speed: -4, pressure: 9, rests: [{ index: 0, seconds: 1e9 }] }, null, { xs: [], ys: [] }, "line"],
  });

  assert.deepEqual([plot.width, plot.height], [2000, 105]);
  assert.deepEqual(plot.pens, [{ pen: "fountain-pen", nibWidth: 12 }]);
  assert.equal(plot.lines.length, 1);
  assert.deepEqual(plot.lines[0], { xs: [1], ys: [2], rests: [{ index: 0, seconds: 30 }], corners: [], pen: 0, speed: 1, pressure: 1 });
});

test("lines end at the edge of the paper, and go on where they come back", () => {
  const { lines } = plotOf([[[10, 10], [120, 10], [120, 20], [10, 20]], [[-10, 40], [110, 40]], [[-10, -10], [-5, 90]]]);

  assert.equal(lines.length, 3);
  assert.deepEqual([lines[0].xs, lines[0].ys], [[10, 100], [10, 10]]);
  assert.deepEqual([lines[1].xs, lines[1].ys], [[100, 10], [20, 20]]);
  assert.deepEqual(lines[2].xs, [0, 100]);
});

test("travelling less keeps every line and the order of the pens", () => {
  const lines = Array.from({ length: 300 }, (_, index) => {
    const x = (index * 37) % 97;
    const y = (index * 53) % 71;

    return { xs: [x, x + 2], ys: [y, y + 3], pen: index % 2 };
  });
  const plot = checkPlot({ width: 100, height: 80, pens: [{}, { pen: "gel" }], lines });
  const shorter = shortenTravel(plot);
  const name = ({ xs, ys, pen }) => `${pen}:${[`${xs[0]},${ys[0]}`, `${xs.at(-1)},${ys.at(-1)}`].sort().join(" ")}`;

  assert.deepEqual(shorter.lines.map(name).sort(), plot.lines.map(name).sort());
  assert.deepEqual(shorter.lines.map(({ pen }) => pen), [...Array(150).fill(0), ...Array(150).fill(1)]);
  assert.ok(estimatePlot(shorter).travelled < estimatePlot(plot).travelled / 4);
});

test("turning a line round keeps its corners and rests in place", () => {
  const plot = checkPlot({ width: 100, height: 80, lines: [{ xs: [90, 50, 50, 2], ys: [70, 70, 5, 1], rests: [{ index: 0, seconds: 2 }] }] });
  const [line] = shortenTravel(plot).lines;

  assert.deepEqual(line.xs, [2, 50, 50, 90]);
  assert.deepEqual(line.corners, [1, 2]);
  assert.deepEqual(line.rests, [{ index: 3, seconds: 2 }]);
});

test("the pen follows the line exactly, at a steady speed, and as fast as it was told", () => {
  const placed = place(plotOf([[[10, 40], [90, 40]]]));
  const { x, y, height } = performPlot(placed, PAGE, { speed: 50 });
  const down = [...height.keys()].filter((index) => height[index] === 0);

  assert.ok(near(x[down[0]], -40) && near(x[down.at(-1)], 40), "from end to end");
  assert.ok(down.every((index) => near(y[index], 0)));

  const middle = down.slice(Math.floor(down.length / 3), Math.floor((down.length * 2) / 3));

  for (const index of middle) {
    assert.ok(near((x[index] - x[index - 1]) * 500, 50, 0.5), "steady");
  }

  assert.ok(near(down.length / 500, 80 / 50, 0.2));
});

test("it slows down for a corner, and passes through it", () => {
  const { x, y, height } = performPlot(place(plotOf([[[10, 10], [60, 10], [60, 60]]])), PAGE, { speed: 100 });
  let nearest = Infinity;
  let slowest = Infinity;

  for (let index = 1; index < x.length; index += 1) {
    if (height[index] === 0 && height[index - 1] === 0) {
      const distance = Math.hypot(x[index] - 10, y[index] - 30);

      nearest = Math.min(nearest, distance);

      if (distance < 0.1) {
        slowest = Math.min(slowest, Math.hypot(x[index] - x[index - 1], y[index] - y[index - 1]) * 500);
      }
    }
  }

  assert.ok(nearest < 0.05, `it came within ${nearest} mm of the corner`);
  assert.ok(slowest < 12, `it slowed down to ${slowest} mm/s`);
});

test("the time that is told beforehand is the time it takes, rests included", () => {
  const plot = checkPlot({ width: 100, height: 80, lines: [{ xs: [10, 90, 90], ys: [10, 10, 70], rests: [{ index: 2, seconds: 3 }] }, { xs: [5], ys: [5], rests: [{ index: 0, seconds: 1 }] }, { xs: [20, 21, 22, 23], ys: [20, 24, 20, 24], speed: 8 }] });
  const placed = place(plot);
  const { seconds } = estimatePlot(placed, 60);
  const { duration } = performPlot(placed, PAGE, { speed: 60 });

  assert.ok(duration > 4 && Math.abs(duration - seconds) < 1.5, `${seconds} s told, ${duration} s taken`);
});

test("a plot that would take more than an hour is refused", () => {
  const line = { xs: [5, 95], ys: [40, 40], speed: 1 };

  assert.throws(() => performPlot(place(checkPlot({ width: 100, height: 80, lines: Array(60).fill(line) })), PAGE), /more than an hour/);
});

test("a large paper is drawn smaller in the middle, with finer pens, and a small one at its own size", () => {
  const large = placePlot(checkPlot({ width: 200, height: 80, pens: [{ nibWidth: 0.6 }], lines: [{ xs: [0, 200], ys: [0, 80] }] }), { left: 0, right: 100, top: 50, bottom: -50 });

  assert.equal(large.scale, 0.5);
  assert.equal(large.pens[0].nibWidth, 0.3);
  assert.deepEqual([...large.lines[0].xs], [0, 100]);
  assert.deepEqual([...large.lines[0].ys], [20, -20]);
  assert.equal(place(plotOf([[[1, 1], [2, 2]]], { width: 20, height: 20 })).scale, 1);
});

test("a stopped plot keeps what was drawn, with the pen lifted", () => {
  const performance = namePens(performPlot(place(plotOf([[[10, 40], [90, 40]], [[10, 60], [90, 60]]])), PAGE, { speed: 50 }), DEFAULT_SETTINGS);
  const cut = cutPerformance(performance, 1);

  assert.equal(cut.x.length, 502);
  assert.deepEqual(cut.x.subarray(0, 501), performance.x.subarray(0, 501));
  assert.ok(cut.height.at(-1) > 0);
  assert.equal(cut.highlightFrom, cut.duration);
  assert.ok(cut.tools.every(({ from }) => from <= 1) && cut.tools.length > 0);
});

const lengthOf = ({ layers }) => layers.flatMap(({ lines }) => lines).reduce((sum, line) => sum + measureLine(line), 0);

test("an SVG is read at its real size", () => {
  const box = (attributes) => readSvgLines(`<svg xmlns="http://www.w3.org/2000/svg" ${attributes}><path d="M0 0H10" stroke="black"/></svg>`);
  const size = ({ width, height }) => [width, height].map((value) => Math.round(value * 10) / 10);

  assert.deepEqual(size(box('width="297mm" height="210mm" viewBox="0 0 297 210"')), [297, 210]);
  assert.deepEqual(size(box('width="11in" height="8.5in" viewBox="0 0 1100 850"')), [279.4, 215.9]);
  assert.deepEqual(size(box('width="96" height="192px"')), [25.4, 50.8]);
  assert.deepEqual(size(box('viewBox="0 0 96 48"')), [25.4, 12.7]);
  assert.deepEqual(size(box('width="100%" height="100%" viewBox="0 0 96 48"')), [25.4, 12.7]);
  assert.ok(near(lengthOf(box('width="11in" height="8.5in" viewBox="0 0 1100 850"')), 2.54));
});

test("every kind of shape gives its outline", () => {
  const shape = (body) => lengthOf(readSvgLines(`<svg width="100mm" height="100mm" viewBox="0 0 100 100" stroke="red" fill="none">${body}</svg>`));

  assert.ok(near(shape('<line x1="0" y1="0" x2="30" y2="40"/>'), 50));
  assert.ok(near(shape('<rect x="1" y="1" width="20" height="10"/>'), 60));
  assert.ok(near(shape('<rect x="1" y="1" width="20" height="10" rx="2"/>'), 44 + Math.PI * 4, 0.05));
  assert.ok(near(shape('<circle cx="50" cy="50" r="20"/>'), Math.PI * 40, 0.1));
  assert.ok(near(shape('<ellipse cx="50" cy="50" rx="20" ry="20"/>'), Math.PI * 40, 0.1));
  assert.ok(near(shape('<polyline points="0,0 10,0 10,10"/>'), 20));
  assert.ok(near(shape('<polygon points="0,0 10,0 10,10 0,10"/>'), 40));
  assert.ok(near(shape('<path d="M10 10h10v10h-10z m30 0l3,4"/>'), 45));
  assert.ok(near(shape('<path d="M10,10a5,5 0 0110,0"/>'), Math.PI * 5, 0.05), "flags without spaces");
  assert.ok(near(shape('<path d="M0 0C10 0 20 0 30 0S50 0 60 0"/>'), 60));
  assert.ok(near(shape('<path d="M0 0Q10 0 20 0T40 0"/>'), 40));
  assert.ok(near(shape('<path d="M0 0L10 0 oops L99 99"/>'), 10), "keeps what came before a mistake");
});

test("groups, transforms, use, symbols and nested pictures end up where they should", () => {
  const ends = (body) => {
    const [{ lines }] = readSvgLines(`<svg width="100mm" height="100mm" viewBox="0 0 100 100" stroke="red">${body}</svg>`).layers;

    return [lines[0].xs[0], lines[0].ys[0], lines[0].xs.at(-1), lines[0].ys.at(-1)].map((value) => Math.round(value * 100) / 100);
  };

  assert.deepEqual(ends('<g transform="translate(10 20)"><path d="M0 0H5" transform="scale(2)"/></g>'), [10, 20, 20, 20]);
  assert.deepEqual(ends('<path d="M0 0H5" transform="rotate(90 10 10)"/>'), [20, 0, 20, 5]);
  assert.deepEqual(ends('<path d="M0 0H5" transform="matrix(0,1,-1,0,30,0)"/>'), [30, 0, 30, 5]);
  assert.deepEqual(ends('<defs><path id="a" d="M0 0H5"/></defs><use href="#a" x="7" y="8"/>'), [7, 8, 12, 8]);
  assert.deepEqual(ends('<symbol id="s" viewBox="0 0 10 10"><path d="M0 0H10"/></symbol><use xlink:href="#s" width="20" height="20" x="5"/>'), [5, 0, 25, 0]);
  assert.deepEqual(ends('<svg x="10" y="10" width="20" height="20" viewBox="0 0 10 10"><path d="M0 0H10"/></svg>'), [10, 10, 30, 10]);
});

test("layers and colours become pens, and what a plotter leaves out is left out", () => {
  const { layers, skippedWords, skippedPictures } = readSvgLines(`<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]>
    <svg width="100mm" height="100mm" viewBox="0 0 100 100"><!-- <path d="M0 0H1"/> -->
      <style>.b { stroke: #00f; fill: none } #c { stroke: rgb(255, 128, 0) }</style>
      <rect width="100%" height="100%" fill="white"/>
      <g inkscape:groupmode="layer" inkscape:label="1 outline &amp; more" stroke="#f00" fill="none"><path d="M0 0H1"/><path class="b" d="M0 0H1"/><path d="M0 0H1"/></g>
      <g inkscape:groupmode="layer" inkscape:label="%notes" stroke="red"><path d="M0 0H1"/></g>
      <g inkscape:groupmode="layer" inkscape:label="2" stroke="red"><path id="c" d="M0 0H1"/><path d="M0 0H1" style="display:none"/><path d="M0 0H1" visibility="hidden"/><path d="M0 0H1" stroke="none" fill="none"/></g>
      <clipPath><path d="M0 0H1"/></clipPath><text>Hello</text><image href="x.png"/>
    </svg>`);

  assert.deepEqual(layers.map(({ name, color, lines }) => [name, color, lines.length]), [["1 outline & more", "#ff0000", 2], ["1 outline & more", "#0000ff", 1], ["2", "#ff8000", 1]]);
  assert.deepEqual([skippedWords, skippedPictures], [1, 1]);
});

test("a file that uses itself, or is no SVG at all, does no harm", () => {
  assert.throws(() => readSvgLines("hello"), /not an SVG/);
  assert.throws(() => readSvgLines(""), /not an SVG/);

  const { layers } = readSvgLines('<svg stroke="red"><g id="a"><use href="#a"/><path d="M0 0H1"/></g></svg>');

  assert.ok(layers[0].lines.length < 100);
});

test("colours are read, and the browser is asked for those with no name here", () => {
  assert.equal(readColour("#abc"), "#aabbcc");
  assert.equal(readColour("rgb(10%, 0, 300)"), "#1a00ff");
  assert.equal(readColour("none"), null);
  assert.equal(readColour("peru"), undefined);

  // Like a canvas, which leaves its colour alone if it does not know the new one.
  const context = { colour: "#000000", get fillStyle() { return this.colour; }, set fillStyle(value) { this.colour = { peru: "#cd853f", "#000000": "#000000", "#ffffff": "#ffffff" }[value] ?? this.colour; } };
  const find = createColourFinder(context);

  assert.equal(find("peru"), "#cd853f");
  assert.equal(find("not a colour"), undefined);
  assert.throws(() => preparePlot({ pens: [{ inkColor: "not a colour" }] }, find), /no colour called "not a colour"/);
});

test("the pens of a plot are complete and steady, and a layer can be left out", () => {
  const pen = dressPen({ pen: "highlighter", inkColor: "#00ff00", nibWidth: 3 });

  assert.deepEqual([pen.highlightColor, pen.highlightWidth, pen.pressureVariation, pen.skipping], ["#00ff00", 3, 0, 0]);

  const layers = [{ color: "#000000", lines: [{ xs: [1], ys: [1] }] }, { color: "#ff0000", lines: [{ xs: [2], ys: [2] }] }];
  const plot = plotFromLayers({ width: 10, height: 10, layers }, [{ on: false, pen: "gel" }, { on: true, pen: "rollerball", inkColor: "#ff0000", nibWidth: 0.5 }]);

  assert.deepEqual(plot.pens, [{ pen: "rollerball", inkColor: "#ff0000", nibWidth: 0.5 }]);
  assert.deepEqual(plot.lines, [{ xs: [2], ys: [2], pen: 0 }]);
});

function measureTip(settings, pressure = 0.5) {
  const { across, along, angle } = findFootprint(PENS[settings.pen], settings, pressure, 0);

  return [across, along, (angle * 180) / Math.PI].map((value) => Number(value.toFixed(6)));
}

test("felt tips and highlighters have one nib, and keep the shapes they had", () => {
  assert.equal(PENS.highlighter.footprint, PENS["felt-tip"].footprint);

  for (const { name, values } of PEN_PRESETS.filter((preset) => ["felt-tip", "highlighter"].includes(preset.values.pen))) {
    const settings = { ...DEFAULT_SETTINGS, ...values };

    for (const pressure of [0, 0.3, 0.5, 1]) {
      const [across, along, angle] = measureTip(settings, pressure);
      const round = (settings.nibWidth / 2) * (0.82 + 0.36 * pressure);

      if (settings.pen === "highlighter") {
        assert.deepEqual([across, along, angle], [2.5, 0.55, 79], name);
      } else {
        assert.ok(Math.abs(across - round) < 1e-6 && across === along, name);
      }
    }
  }

  // The same settings give the same shape, whichever of the two it is.
  for (const tipThickness of [0.1, 0.22, 0.5, 1]) {
    const settings = { ...DEFAULT_SETTINGS, nibWidth: 2, tipThickness, nibAngle: 30 };

    assert.deepEqual(measureTip({ ...settings, pen: "felt-tip" }, 0.8), measureTip({ ...settings, pen: "highlighter" }, 0.8));
  }
});

test("pens from before the nib had a shape are read with the one they had", () => {
  assert.deepEqual(nameNib({ pen: "highlighter", nibAngle: 50 }), { pen: "highlighter", nibAngle: 11, tipThickness: 0.22, corners: 0 });
  assert.deepEqual(nameNib({ pen: "highlighter", nibAngle: 50, tipThickness: 1, corners: 0.5 }), { pen: "highlighter", nibAngle: 50, tipThickness: 1, corners: 0.5 });
  assert.deepEqual(nameNib({ inkColor: "#000000" }), { inkColor: "#000000" });
  assert.equal(nameNib(null), null);
  assert.equal(nameNib({ pen: "fountain-pen", ownPen: { pen: "highlighter" } }).ownPen.tipThickness, 0.22);

  // A line from before highlighters were pens of their own, in a drawing whose settings already get the new tip.
  const switched = updateOlderDrawing({ settings: { pen: "gel", content: "freehand", highlight: true }, tool: null, lastTool: null, highlightedLast: true, drawnLines: [{ tool: { pen: "gel" }, highlighter: true }] });

  assert.deepEqual([switched.settings.tipThickness, switched.drawnLines[0].tool.pen, switched.drawnLines[0].tool.tipThickness], [0.22, "highlighter", 0.22]);

  const tool = { pen: "highlighter", nibAngle: 50 };
  const drawing = updateOlderDrawing({ settings: { pen: "felt-tip" }, tool: null, lastTool: tool, drawnLines: [{ tool }, { tool }, { tool: null }], basis: null, performance: { tools: [{ from: 0, tool }], duration: 1 } });

  assert.equal(drawing.settings.tipThickness, 1);
  assert.equal(drawing.lastTool.tipThickness, 0.22);
  assert.equal(drawing.drawnLines[0].tool, drawing.drawnLines[1].tool);
  assert.equal(drawing.performance.tools[0].tool, drawing.lastTool);
  assert.equal(drawing.drawnLines[2].tool, null);

  assert.deepEqual([readLink("draw=&pen=pink-highlighter").tipThickness, readLink("draw=&pen=pink-highlighter").nibAngle], [0.22, 11]);
  assert.equal(readLink("draw=&penType=highlighter").tipThickness, 0.22);

  for (const { values } of PEN_PRESETS) {
    for (const change of [{}, { pen: "highlighter", tipThickness: 1 }, { pen: "highlighter", tipThickness: 0.5, nibAngle: 20 }, { pen: "felt-tip", tipThickness: 0.22 }, { corners: 0.6 }]) {
      const settings = { ...DEFAULT_SETTINGS, ...values, ...change };
      const read = readLink(describeInLink(settings)) ?? DEFAULT_SETTINGS;

      assert.deepEqual([read.pen, read.tipThickness, read.corners, read.nibAngle], [settings.pen, settings.tipThickness, settings.corners, settings.nibAngle]);
    }
  }
});

test("corners make any nib rounder or squarer, and leave it alone at 0", () => {
  for (const pen of ["fountain-pen", "rollerball", "gel", "felt-tip", "highlighter", "embossing-tool"]) {
    const settings = { ...DEFAULT_SETTINGS, pen, nibWidth: 2, stub: 0.8, tipThickness: 0.3 };
    const shapeAt = (corners) => findFootprint(PENS[pen], { ...settings, corners }, 0.5, 0);
    const findFurthest = (footprint) => Math.max(...outlineFootprint(footprint).map(({ x, y }) => Math.hypot(x, y)));
    const measureWidth = (footprint) => describeLine(footprint, PENS[pen].delivery(settings), { x: 1, y: 1, speed: 20, pressure: 0.5 }).width;
    const [round, usual, square] = [-1, 0, 1].map(shapeAt);

    assert.ok(findFurthest(round) <= findFurthest(usual) && findFurthest(usual) < findFurthest(square), pen);
    assert.ok(measureWidth(round) < measureWidth(square), `${pen} draws a wider line across its corners`);
    assert.deepEqual(outlineFootprint({ ...usual, corners: undefined }), outlineFootprint(usual));

    for (const corners of [0.05, 0.5, 1]) {
      assert.ok(findFurthest(shapeAt(corners)) <= findNibReach(shapeAt(corners)), `${pen} fits the room its stamp has`);
    }
  }
});

test("a recording keeps the corners of a nib, and one from before them still plays", async () => {
  const stamps = [];
  const simulation = { gl: {}, addStamp: (...stamp) => stamps.push(stamp) };
  const recording = new SheetRecording();
  const shape = { across: 3, along: 4, angle: 5, corners: 0 };

  recording.addTouch(1, 2, { ...shape, corners: 0.6 }, 7, 0.8);
  recording.addTouch(2, 2, shape, 7, 0.8);
  recording.endTouches();
  await replaySheet(simulation, recording.take(), {}, () => {});
  await replaySheet(simulation, { firstPaper: null, events: [{ kind: "touches", numbers: Float64Array.of(1, 2, 3, 4, 5, 7, 0.8, 2, 2, 3, 4, 5, 7, 0.8) }] }, {}, () => {});

  assert.deepEqual(stamps, [[1, 2, { ...shape, corners: 0.6 }, 7, 0.8], [2, 2, shape, 7, 0.8], [1, 2, shape, 7, 0.8], [2, 2, shape, 7, 0.8]]);
});
