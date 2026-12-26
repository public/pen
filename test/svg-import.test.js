import test from "node:test";
import assert from "node:assert/strict";

import { SAMPLES_PER_SECOND } from "../src/hand/pen-motion.js";
import { TRACE_SAMPLE_RATE, describePaper, exportPenSvg, strokeFromSegments, strokesFromPerformance } from "../src/export/pen-svg.js";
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

  return { drawing: drawingFromPenSvg(svg), settings, svg };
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

/** A little over the 0.2 mm a hand line here moves between two samples. */
const LINE_STEP_MM = 0.3;

/** A line drawn by hand along y, as the playground keeps it for the export: 20 mm in 0.2 s. */
function handLine(start, y, settings) {
  const segments = [{ at: start, seconds: 0.2, from: { x: -10, y }, to: { x: 10, y }, pressure: 0.5 }];

  return strokeFromSegments({ start, segments, settings });
}

function handDot(start, y, settings) {
  const line = handLine(start, y, settings);

  return { ...line, samples: { x: [0], y: [y], pressure: [0.5], turn: [0] } };
}

/** The runs of samples with the pen down, and the longest way between two samples that touch one after the other. */
function penDown(performance) {
  let runs = 0;
  let longest = 0;

  for (let index = 0; index < performance.height.length; index += 1) {
    if (performance.height[index] !== 0) {
      continue;
    }

    if (index === 0 || performance.height[index - 1] !== 0) {
      runs += 1;
    } else {
      longest = Math.max(longest, Math.hypot(performance.x[index] - performance.x[index - 1], performance.y[index] - performance.y[index - 1]));
    }
  }

  return { runs, longest };
}

function exportAndOpen(strokes) {
  const svg = exportPenSvg({ strokes, page: PAGE, paper: describePaper(DEFAULT_SETTINGS) });

  return drawingFromPenSvg(svg);
}

/** Each stroke of the opened drawing is one run of its own, with its own ink, also when exported and opened again. */
function assertKeptApart(strokes) {
  const inks = strokes.map(({ ink }) => ink);
  let drawing = exportAndOpen(strokes);

  for (let round = 0; round < 2; round += 1) {
    const { runs, longest } = penDown(drawing.performance);
    const again = strokesFromPerformance(drawing.performance, drawing.settings);

    assert.equal(runs, strokes.length);
    assert.ok(longest < LINE_STEP_MM, `a step of ${longest} mm with the pen down`);
    assert.deepEqual(again.map(({ ink }) => ink), inks);
    drawing = exportAndOpen(again);
  }
}

test("strokes drawn one straight after another stay apart when an SVG is opened", () => {
  for (const count of [2, 3]) {
    // Each starts where the one before stopped, as the playground times lines drawn by hand.
    const strokes = [RED, BLUE, RED].slice(0, count).map((tool, run) => handLine(run * 0.2, run * 10, { ...DEFAULT_SETTINGS, ...tool }));

    assertKeptApart(strokes);
  }
});

test("strokes that overlap by a sample, or start off the clock's samples, stay apart when an SVG is opened", () => {
  const step = 1 / SAMPLES_PER_SECOND;

  for (const starts of [[0, 0.2 - step, 0.4 - 2 * step], [0.0013, 0.2013, 0.4013]]) {
    assertKeptApart([RED, BLUE, RED].map((tool, run) => handLine(starts[run], run * 10, { ...DEFAULT_SETTINGS, ...tool })));
  }
});

test("a stroke that starts a hair after one of the clock's samples keeps its own ink when an SVG is opened", () => {
  const red = { ...DEFAULT_SETTINGS, ...RED };
  const blue = { ...DEFAULT_SETTINGS, ...BLUE };

  // Fractions of a sample of the performance, with the pen up before the second stroke and without.
  for (const offset of [0, 0.0002, 0.002, 0.0039, 0.0041]) {
    for (const start of [0.2, 1]) {
      const late = start + offset / SAMPLES_PER_SECOND;

      assertKeptApart([handLine(0, 0, red), handLine(late, 10, blue)]);
    }
  }
});

test("a start right on the edge of counting as on a sample keeps its own ink when an SVG is opened", () => {
  const red = { ...DEFAULT_SETTINGS, ...RED };
  const blue = { ...DEFAULT_SETTINGS, ...BLUE };
  const first = strokeFromSegments({
    start: 0,
    segments: [{ at: 0, seconds: 0.4, from: { x: -20, y: 0 }, to: { x: 20, y: 0 }, pressure: 0.5 }],
    settings: red,
  });

  // 0.004 of a sample past one, which as a float comes out a hair more than that.
  assertKeptApart([first, handLine(0.002008, 10, blue)]);
});

test("a dot between two lines stays apart from both when an SVG is opened", () => {
  for (const offset of [0, 0.0007]) {
    const red = { ...DEFAULT_SETTINGS, ...RED };
    const blue = { ...DEFAULT_SETTINGS, ...BLUE };

    assertKeptApart([handLine(0, 0, red), handDot(0.2 + offset, 10, blue), handLine(0.2 + offset, 20, red)]);
  }
});

/** The file with one trace's start time replaced. */
const startingAt = (svg, index, start) => {
  let seen = 0;

  return svg.replace(/(<pen:trace [^>]*start=")[^"]*/g, (found, before) => (seen++ === index ? before + start : found));
};

/** Each stroke's samples, without the noise of reading them at another time. */
const roundedSamples = (drawing) => strokesFromPerformance(drawing.performance, drawing.settings)
  .map(({ samples }) => Object.values(samples).map((values) => Array.from(values, (value) => Math.round(value * 1000) + 0)));

test("a long wait in an SVG, before the first stroke or between two, is cut to 8 seconds when it is opened", () => {
  const strokes = [handLine(0, 0, DEFAULT_SETTINGS), handLine(1, 10, DEFAULT_SETTINGS)];
  const svg = exportPenSvg({ strokes, page: PAGE, paper: describePaper(DEFAULT_SETTINGS) });

  for (const [index, start] of [[1, 100000], [1, 1e300], [0, 100000]]) {
    const file = index === 0 ? startingAt(startingAt(svg, 1, start + 1), 0, start) : startingAt(svg, index, start);
    const drawing = drawingFromPenSvg(file);
    assert.ok(drawing.performance.duration < 10, `${drawing.performance.duration} s`);
    assert.deepEqual(roundedSamples(drawing), roundedSamples(exportAndOpen(strokes)));
  }
});

test("waits of up to 8 seconds are kept when an SVG is opened", () => {
  const drawing = exportAndOpen([handLine(8, 0, DEFAULT_SETTINGS), handLine(16.2, 10, DEFAULT_SETTINGS)]);

  assert.deepEqual(strokesFromPerformance(drawing.performance, drawing.settings).map(({ start }) => start), [8, 16.2]);
});

/** Strokes of 0.2 s, each 8 s after the one before. */
function strokesApart(count) {
  const stroke = handLine(0, 0, DEFAULT_SETTINGS);

  return Array.from({ length: count }, (_, index) => ({ ...stroke, id: `s${index + 1}`, start: index * 8.2 + 8 }));
}

test("an SVG as long as the longest plot, about 70 minutes, opens", () => {
  const { duration } = exportAndOpen(strokesApart(512)).performance;

  assert.ok(duration > 69 * 60 && duration < 71 * 60, `${duration}`);
});

test("an SVG with more than 2 hours of drawing is refused", () => {
  const stroke = handLine(0, 0, DEFAULT_SETTINGS);
  // A little over 2 hours.
  const strokes = strokesApart(879);

  assert.throws(() => exportAndOpen(strokes), /more than 2 hours/);
  // One trace can be as long by itself, with a rate that is next to nothing.
  const svg = exportPenSvg({ strokes: [stroke], page: PAGE, paper: describePaper(DEFAULT_SETTINGS) });

  assert.throws(() => drawingFromPenSvg(svg.replace(/(<pen:trace [^>]*rate=")125/, "$11e-9")), /more than 2 hours/);
});

test("an SVG with 200,000 traces opens", () => {
  const trace = '<pen:trace id="a" tool="x" ink="#000000" start="0" rate="125">0,0,128,0</pen:trace>';
  const svg = `<svg><metadata><pen:drawing width="10" height="10">${trace.repeat(200000)}</pen:drawing></metadata></svg>`;

  assert.ok(drawingFromPenSvg(svg).performance.duration < 2 * 60 * 60);
});

test("a gap with the pen up is kept as it is when an SVG is opened", () => {
  const drawing = exportAndOpen([handLine(0, 0, DEFAULT_SETTINGS), handLine(1.5, 10, DEFAULT_SETTINGS)]);
  const second = drawing.performance.height.findIndex((value, index) => value === 0 && index > 0.5 * SAMPLES_PER_SECOND);

  assert.equal(second, 1.5 * SAMPLES_PER_SECOND);
});

const NARROW = { pen: "fountain-pen", inkColor: "#aa0000", nibWidth: 0.5, flow: 1 };
const WIDE = { ...NARROW, nibWidth: 1.5 };

/** The tool each stroke is drawn with when the opened drawing is replayed. */
function replayedSettings(drawing, settings) {
  return strokesFromPerformance(drawing.performance, settings).map((stroke) => stroke.toolSettings);
}

const toolCount = (svg) => [...svg.matchAll(/<pen:tool /g)].length;

test("a pen and ink used with two nib widths opens with each stroke's own width", () => {
  const { drawing, settings, svg } = reopen([NARROW, WIDE, WIDE]);

  assert.equal(toolCount(svg), 2);
  assert.deepEqual(drawing.performance.tools.map(({ tool }) => tool.nibWidth), [0.5, 1.5]);
  // The switch comes when the second stroke starts, after the 10 and 2 samples the first one and its lifts take.
  assert.equal(drawing.performance.tools[1].from, 22 / SAMPLES_PER_SECOND);
  assert.deepEqual(replayedSettings(drawing, settings).map(({ nibWidth }) => nibWidth), [0.5, 1.5, 1.5]);
});

test("going back to an earlier width takes its tool again", () => {
  const { drawing, settings, svg } = reopen([NARROW, WIDE, NARROW]);
  const { tools } = drawing.performance;

  assert.equal(toolCount(svg), 2);
  assert.equal(tools.length, 3);
  assert.equal(tools[2].tool, tools[0].tool);
  assert.deepEqual(replayedSettings(drawing, settings).map(({ nibWidth }) => nibWidth), [0.5, 1.5, 0.5]);
});

test("a pen run dry after writing with the same ink opens dry", () => {
  const { drawing, settings } = reopen([NARROW, { ...NARROW, flow: 0 }, NARROW]);

  assert.deepEqual(replayedSettings(drawing, settings).map(({ flow }) => flow), [1, 0, 1]);
});

test("a drawing with one setting for each pen names its tools by pen and ink alone", () => {
  const { svg } = reopen([RED, BLUE, RED]);

  assert.deepEqual([...svg.matchAll(/<pen:tool id="([^"]*)"/g)].map(([, id]) => id), ["ink-fountain-pen-aa0000", "ink-fountain-pen-0000aa"]);
  assert.deepEqual([...svg.matchAll(/<pen:trace id="\w+" tool="([^"]*)"/g)].map(([, id]) => id), ["ink-fountain-pen-aa0000", "ink-fountain-pen-0000aa", "ink-fountain-pen-aa0000"]);
});
