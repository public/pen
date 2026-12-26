// Pens that rest, pause and scribble until the paper is full of ink, with ordinary writing beside them.
// Usage in the page: (await import("/visual-tests/capture-bleed.js")).captureBleed("bleed-1")

import { keepOwnSettings, renderHandwriting, waitForRoom } from "./capture.js";
import { loadFromPage } from "./load-version.js";
import { drawRuler } from "./ruler.js";

const RECEIVER = "http://localhost:4748";
const { DEFAULT_SETTINGS, LOOKS, describeInkPhysics } = await loadFromPage("settings");
const { performPlot } = await import(new URL("src/plotter/plotter-motion.js", document.baseURI));
const { checkPlot, placePlot } = await import(new URL("src/plotter/plot.js", document.baseURI));
const { PAPER_PRESETS } = await import(new URL("src/presets/paper-presets.js", document.baseURI));
const { playground, jumpTo } = window.penPlayground;

const SIZE = { width: 1400, height: 900 };
const PAPER = { width: 40, height: 30 };
const FELT = { pen: "felt-tip", inkColor: "#1f7a4d", nibWidth: 1.1, soaking: 1.2, dryingTime: 3, sheen: 0, dyeSplit: 0 };

const rest = (x, y, seconds) => ({ xs: [x], ys: [y], rests: [{ index: 0, seconds }] });
const line = (points, rests = []) => ({ xs: points.map(([x]) => x), ys: points.map(([, y]) => y), rests });

function scribble(times) {
  const lines = [];

  for (let turn = 0; turn < times; turn += 1) {
    lines.push(line(Array.from({ length: 24 }, (_, index) => [16.5 + index * 0.3 + turn * 0.1, index % 2 ? 18 : 12])));
  }

  return lines;
}

const PAUSES = line([[12, 19], [16, 11], [20, 19], [24, 11], [28, 19]], [{ index: 1, seconds: 0.6 }, { index: 2, seconds: 1.5 }, { index: 3, seconds: 3 }]);
const RESTS = [rest(12, 15, 0.3), rest(16, 15, 1), rest(20.5, 15, 3), rest(26.5, 15, 8)];
const WRITING = { content: "text", letterSize: 4, text: "Wet ink on paper" };

// marks: what is drawn, in mm from the top left of a small paper. width: mm across the picture. drying: seconds after the last mark.
const PICTURES = {
  "blot-cream": { paper: "Cream office", marks: [rest(20, 15, 8)], width: 10 },
  "blot-notepad": { paper: "Cheap notepad", marks: [rest(20, 15, 6)], width: 12 },
  "blot-washi": { paper: "Washi", marks: [rest(20, 15, 6)], width: 12 },
  "blot-notepad-wet": { paper: "Cheap notepad", marks: [rest(20, 15, 3)], width: 10, drying: 0 },
  "rests-notepad": { paper: "Cheap notepad", marks: RESTS, width: 26 },
  "rests-cream": { paper: "Cream office", marks: RESTS, width: 26 },
  "pauses-washi": { paper: "Washi", marks: [PAUSES], width: 24 },
  "scribble-cream": { paper: "Cream office", marks: scribble(4), width: 18 },
  "scribble-notepad": { paper: "Cheap notepad", marks: scribble(3), width: 18 },
  "felt-notepad": { paper: "Cheap notepad", pen: FELT, marks: [line([[11, 12], [29, 12]]), rest(14, 18, 1), rest(24, 18, 5)], width: 26 },
  "blot-long": { paper: "Cheap notepad", marks: [rest(20, 15, 25)], width: 14 },
  "reading-cream": { paper: "Cream office", writing: WRITING },
  "reading-notepad": { paper: "Cheap notepad", writing: WRITING },
};

function setUp({ paper, pen = {} }) {
  const { values } = LOOKS.find(({ name }) => name === "Royal blue");

  Object.assign(playground.settings, DEFAULT_SETTINGS, values, { content: "text", letters: "own", quality: "high", loop: false }, PAPER_PRESETS.find(({ name }) => name === paper).values, { ruling: "none", nibWidth: 0.6 }, pen);
  playground.applyQuality();
  playground.simulation.makePaper(playground.settings);
  playground.applySurface();
}

function renderMarks(shot, extra = {}) {
  const { marks, width, drying = 30 } = shot;

  setUp({ ...shot, pen: { ...shot.pen, ...extra } });

  const { page, canvas, settings, simulation } = playground;
  const plot = checkPlot({ ...PAPER, pens: [{}], lines: marks });
  const half = { x: PAPER.width / 2, y: PAPER.height / 2 };
  const performance = performPlot(placePlot(plot, { left: -half.x, right: half.x, top: half.y, bottom: -half.y }), page, { speed: 45 });

  settings.zoom = page.width / width;
  Object.assign(canvas, SIZE);
  // Going back to the start plans the writing again, which would take the place of the marks.
  playground.planPerformance = () => playground.usePerformance({ ...performance, tools: [] });
  jumpTo(performance.duration + 0.05);
  delete playground.planPerformance;

  const dyeBefore = simulation.measureDye();

  for (let step = 0; step < drying * 60; step += 1) {
    simulation.advance(1 / 60, 6, describeInkPhysics(settings), playground.medium.delivery(settings));
  }

  shot.drift = simulation.measureDye() / dyeBefore - 1;
  playground.shownView = { x: 0, y: 0, zoom: settings.zoom };
  playground.redrawAll = true;
  playground.draw();

  const picture = Object.assign(document.createElement("canvas"), { width: canvas.width, height: canvas.height });

  picture.getContext("2d").drawImage(canvas, 0, 0);

  return drawRuler(picture, (canvas.width * settings.zoom) / page.width);
}

export async function captureBleed(round, only = Object.keys(PICTURES), extra = {}) {
  const ownSettings = { ...localStorage };
  const report = [];

  await waitForRoom();

  for (const name of only) {
    const shot = PICTURES[name];
    const started = window.performance.now();
    const picture = shot.writing
      ? renderHandwriting("royal-blue-dry", "double", { ...PAPER_PRESETS.find(({ name: paper }) => paper === shot.paper).values, ruling: "none", ...shot.writing, ...extra })
      : renderMarks(shot, extra);
    const blob = await new Promise((resolve) => picture.toBlob(resolve, "image/jpeg", 0.95));
    const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${name}`, { method: "POST", body: blob });

    report.push(`${name}: ${ok ? "saved" : "NOT SAVED"} ${picture.width}x${picture.height} ${Math.round(window.performance.now() - started)} ms${shot.drift === undefined ? "" : `, dye drift ${shot.drift.toExponential(1)}`}`);
  }

  keepOwnSettings(ownSettings);
  report.push(`GL error ${playground.gl.getError()}`);

  return report.join("\n");
}
