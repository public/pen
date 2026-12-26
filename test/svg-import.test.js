import test from "node:test";
import assert from "node:assert/strict";

import { SAMPLES_PER_SECOND } from "../src/hand/pen-motion.js";
import { TRACE_SAMPLE_RATE, describePaper, exportPenSvg, strokesFromPerformance } from "../src/export/pen-svg.js";
import { DEFAULT_SETTINGS } from "../src/playground/settings.js";
import { drawingFromPenSvg } from "../src/playground/svg-import.js";

const PAGE = { width: 100, height: 50 };

function performanceOf(runs, toolSettings = {}) {
  const x = [];
  const y = [];
  const height = [];
  const pressure = [];
  const turn = [];
  const tools = [];

  for (const [runIndex, points] of runs.entries()) {
    if (runIndex === 0) {
      tools.push({ from: 0, tool: { ...toolSettings } });
    }

    for (let index = 0; index < 10; index += 1) {
      x.push(x.at(-1) ?? 0);
      y.push(y.at(-1) ?? 0);
      height.push(10);
      pressure.push(0);
      turn.push(0);
    }

    for (const [px, py, p = 0.5, t = 0] of points) {
      x.push(px);
      y.push(py);
      height.push(0);
      pressure.push(p);
      turn.push(t);
    }
  }

  return {
    x: Float32Array.from(x),
    y: Float32Array.from(y),
    height: Float32Array.from(height),
    pressure: Float32Array.from(pressure),
    turn: Float32Array.from(turn),
    tools,
    duration: x.length / SAMPLES_PER_SECOND,
    highlightFrom: x.length / SAMPLES_PER_SECOND,
  };
}

test("an exported SVG opens again as a drawing with its page, paper, tools and traces", () => {
  const settings = { ...DEFAULT_SETTINGS, paperColor: "#1d2a44", absorbency: 0.42, feathering: 0.3, wicking: 0.12, mottle: 2.2 };
  const tool = { pen: "fountain-pen", nibWidth: 0.8, inkColor: "#d94141", flex: 2, flow: 0.9 };
  const performance = performanceOf(
    [
      [
        [-20, 5, 0.4, 0],
        [-10, 6, 0.7, 12],
        [0, 5, 0.5, 20],
      ],
      [
        [10, -4, 0.6, -5],
        [20, -6, 0.3, -10],
      ],
    ],
    tool,
  );
  const strokes = strokesFromPerformance(performance, settings);
  const svg = exportPenSvg({ strokes, page: PAGE, paper: describePaper(settings) });
  const drawing = drawingFromPenSvg(svg, { ...DEFAULT_SETTINGS, renderer: "webgl", quality: "high", undoBuffer: 2 });

  assert.equal(drawing.page.width, PAGE.width);
  assert.equal(drawing.page.height, PAGE.height);
  assert.equal(drawing.settings.paperColor, "#1d2a44");
  assert.equal(drawing.settings.absorbency, 0.42);
  assert.equal(drawing.settings.feathering, 0.3);
  assert.equal(drawing.settings.wicking, 0.12);
  assert.equal(drawing.settings.mottle, 2.2);
  assert.equal(drawing.settings.content, "freehand");
  assert.equal(drawing.settings.loop, false);
  assert.equal(drawing.settings.inkColor, "#d94141");
  assert.equal(drawing.settings.renderer, "webgl");
  assert.equal(drawing.settings.quality, "high");
  assert.equal(drawing.settings.undoBuffer, 2);
  assert.equal(drawing.settings.pen, "fountain-pen");
  assert.equal(drawing.drawnLines.length, 2);
  assert.equal(drawing.ink, null);
  assert.equal(drawing.usePerformance, true);

  const restored = drawing.performance;
  assert.equal(restored.tools.length, 1);
  assert.equal(restored.tools[0].tool.pen, "fountain-pen");
  assert.equal(restored.tools[0].tool.inkColor, "#d94141");
  assert.ok(restored.duration > 0);
  assert.ok(restored.highlightFrom >= restored.duration);

  const touching = [...restored.height].filter((value) => value === 0);
  assert.ok(touching.length > 0);
  assert.ok(restored.x.length > SAMPLES_PER_SECOND * 0.25);

  const firstTouching = restored.height.findIndex((value) => value === 0);
  assert.ok(Math.abs(restored.x[firstTouching] - -20) < 0.2);
  assert.ok(Math.abs(restored.y[firstTouching] - 5) < 0.2);
  assert.ok(restored.pressure[firstTouching] > 0.2);
});

test("a highlighter tool keeps the highlighter medium even when the writing pen is named in its settings", () => {
  const settings = { ...DEFAULT_SETTINGS };
  const performance = performanceOf(
    [[[-20, 0, 0.5, 0], [-15, 0, 0.5, 0]]],
    { pen: "highlighter", inkColor: "#fff36b", nibWidth: 5, highlightWidth: 5, highlightColor: "#fff36b", fluorescence: 0.8 },
  );
  const svg = exportPenSvg({ strokes: strokesFromPerformance(performance, settings), page: PAGE, paper: describePaper(settings) });
  const drawing = drawingFromPenSvg(svg);

  assert.equal(drawing.performance.tools[0].tool.pen, "highlighter");
  assert.equal(drawing.settings.pen, "highlighter");
});

test("opening a file without pen drawing metadata is refused", () => {
  assert.throws(() => drawingFromPenSvg('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>'), /not a pen SVG/i);
  assert.throws(() => drawingFromPenSvg('<svg><metadata><pen:drawing width="0" height="0"></pen:drawing></metadata></svg>'), /page size/i);
});

const RED = { pen: "fountain-pen", inkColor: "#aa0000" };
const BLUE = { pen: "fountain-pen", inkColor: "#0000aa" };

/** Three strokes, each drawn with the tool given for it, exported and opened again. */
function reopen(strokeTools) {
  const settings = { ...DEFAULT_SETTINGS };
  const performance = performanceOf([0, 1, 2].map((run) => [[run * 10, 0], [run * 10 + 5, 0]]));
  const times = [0, 12 / SAMPLES_PER_SECOND, 24 / SAMPLES_PER_SECOND];
  performance.tools = strokeTools.map((tool, run) => ({ from: times[run], tool }));
  const strokes = strokesFromPerformance(performance, settings);
  const svg = exportPenSvg({ strokes, page: PAGE, paper: describePaper(settings) });

  return { drawing: drawingFromPenSvg(svg), settings };
}

test("going back to an earlier tool is a switch of its own when an SVG is opened", () => {
  const { drawing, settings } = reopen([RED, BLUE, RED]);
  const { tools } = drawing.performance;
  const inks = ["#aa0000", "#0000aa", "#aa0000"];

  assert.deepEqual(tools.map(({ tool }) => tool.inkColor), inks);
  assert.ok(tools[0].from < tools[1].from && tools[1].from < tools[2].from);
  assert.equal(drawing.lastTool, tools[2].tool);
  // Replay takes each stroke's tool from the timeline at the time the stroke starts.
  assert.deepEqual(strokesFromPerformance(drawing.performance, settings).map((stroke) => stroke.ink), inks);
});

test("a repeated tool makes no second switch when an SVG is opened", () => {
  const { drawing } = reopen([RED, RED, BLUE]);

  assert.deepEqual(drawing.performance.tools.map(({ tool }) => tool.inkColor), ["#aa0000", "#0000aa"]);
  assert.equal(drawing.lastTool.inkColor, "#0000aa");
});
