import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

import { MACHINES, writeGCode } from "../src/export/g-code.js";
import { writePlotterSvg } from "../src/export/plotter-svg.js";
import { readSvgLines } from "../src/plotter/svg-lines.js";
import { readMachine } from "../src/playground/g-code-settings.js";
import { plotFromPage } from "../src/playground/page-plot.js";
import { DEFAULT_PARAMETERS } from "../src/presets/default-parameters.js";
import { readGCodeLines } from "../src/plotter/g-code-lines.js";
import { checkPlot } from "../src/plotter/plot.js";
import { readImports } from "../src/plotter/sketch-imports.js";
import { runTrustedSketch } from "../src/plotter/sketch-language.js";
import { buildSketchProgram } from "../src/plotter/sketch-runner.js";

const plotOf = (code) => checkPlot(runTrustedSketch(code, {}));
const library = await readFile(new URL("../vendor/turtletoy/turtletoy.umd.cjs", import.meta.url), "utf8");

/** Runs a sketch as the sandbox does. */
function runTurtles(code, options = { seed: 1 }) {
  let result = null;

  vm.runInNewContext(buildSketchProgram(code, options, library).program, { postMessage: (value) => { result = value; } });
  return result;
}

const pointsOf = ({ xs, ys }) => Array.from(xs, (x, index) => [x, ys[index]].map((value) => Math.round(value * 100) / 100 + 0));

test("G-code starts at the bottom left, in mm, with the pen up between lines", () => {
  const code = writeGCode(plotOf('paper(100, 50); pen("gel"); line(10, 5, 20, 50); speed(20); line(0, 0, 30, 0);'), { settling: 0, speed: 60, travelSpeed: 100 }).split("\n");

  assert.deepEqual(code.filter((line) => !line.startsWith(";")), [
    "G21 ; mm", "G90 ; places are from the origin", "M5",
    "G0 X10 Y45 F6000", "M3 S1000", "G1 X20 Y0 F3600", "M5",
    "G0 X0 Y50 F6000", "M3 S1000", "G1 X30 Y50 F1200", "M5",
    "G0 X0 Y0 F6000", "",
  ]);
});

test("the machine waits for another pen, and rests where the sketch does", () => {
  const plot = plotOf('paper(100, 50); pen("gel", { color: "#ff0000" }); line(10, 10, 20, 10); wait(1.5); pen("fountain"); dot(5, 5);');
  const grbl = writeGCode(plot, { settling: 0 });

  assert.equal(grbl.match(/^M0\b/gm).length, 1);
  assert.match(grbl, /G1 X20 Y40 F\d+\nG4 P1\.5\nM5/);
  assert.match(grbl, /G0 X5 Y45 F6000\nM3 S1000\nM5/, "a dot is a touch");
  assert.match(writeGCode(plot, { machine: "marlin-z", settling: 0.2 }), /G4 P1500\nG0 Z5 F1000\nG4 P200/, "Marlin counts in thousandths");
});

test("your own commands go in, and a name cannot become one", () => {
  const code = writeGCode(plotOf('paper(100, 50); line(1, 1, 2, 2);'), { name: "a\nG0 X999 (b)", penUp: "G0 Z9\nG4 P1", start: "G28", end: "M84\n", settling: 0 });

  assert.match(code, /^; a G0 X999 b\n; Paper: 100 x 50 mm\nG21/);
  assert.match(code, /\nG28\nG0 Z9\nG4 P1\n; Pen 1: fountain-pen\nG0 X1 Y49/);
  assert.ok(code.endsWith("M84\n"));
});

test("what was set for a machine is read back, and broken storage is survived", () => {
  assert.equal(readMachine(null).machine, MACHINES[0].id);
  assert.equal(readMachine("{").penUp, "M5");
  assert.equal(readMachine('{"machine":"marlin-z","penUp":"G0 Z8","settling":-1}').penUp, "G0 Z8");
  assert.equal(readMachine('{"machine":"marlin-z","settling":-1}').settling, 0.2);
  assert.equal(readMachine('{"machine":"toaster"}').machine, MACHINES[0].id);
});

const roundAll = (lines) => lines.map(pointsOf);

test("G-code from Pen reads back as the same lines, with their pens, on the same paper", () => {
  const plot = plotOf('paper(100, 50); pen("gel", { color: "#ff0000" }); line(10, 5, 20, 50); dot(30, 30); pen("fountain", { color: "#0000ff" }); line(0, 0, 30, 0);');

  for (const { id } of MACHINES) {
    const { width, height, layers } = readGCodeLines(writeGCode(plot, { machine: id }));

    assert.deepEqual([width, height, layers.map(({ color }) => color)], [100, 50, ["#ff0000", "#0000ff"]], id);
    assert.deepEqual(layers.map(({ lines }) => roundAll(lines)), [0, 1].map((pen) => roundAll(plot.lines.filter((line) => line.pen === pen))), id);
  }
});

test("an SVG for a plotter has one line for each stroke at its real size, and waits before another pen", () => {
  const plot = plotOf('paper(100, 50); pen("gel", { color: "#ff0000", width: 0.5 }); line(10, 5, 20, 50); dot(30, 30); pen("fountain", { color: "#0000ff", width: 0.4 }); line(0, 0, 30, 0);');
  const svg = writePlotterSvg(plot, { name: "<a & b>" });
  const { width, height, layers } = readSvgLines(svg);

  assert.deepEqual([width, height], [100, 50]);
  assert.deepEqual(layers.map(({ name, color }) => [name, color]), [["1 gel #ff0000 0.5 mm", "#ff0000"], ["!2 fountain-pen #0000ff 0.4 mm", "#0000ff"]]);
  assert.deepEqual(layers.map(({ lines }) => roundAll(lines)), [[[[10, 5], [20, 50]], [[30, 30], [30.05, 30]]], [[[0, 0], [30, 0]]]]);
  assert.match(svg, /<title>&lt;a &amp; b&gt;<\/title>/);
});

test("G-code from other programs is read, however it lifts the pen", () => {
  const linesOf = (code) => readGCodeLines(code).layers.map(({ lines }) => roundAll(lines));
  const expected = [[[[10, 20], [20, 10]], [[30, 20], [40, 20]]]];

  assert.deepEqual(linesOf("G21 G90\nG0 Z50\nG0 Z5\nG0 X5 Y5\nG1 Z-1 F100\nG1 X15 Y15\nG0 Z5\nG0 X25 Y5\nG1 Z-1\nX35\nG0 Z5\nG0 X0 Y0"), expected, "by height");
  assert.deepEqual(linesOf("M5\nG1 X5 Y5\nM3 S90\nG1 X15 Y15\nM5\nG1 X25 Y5\nM3\nG1 X35 Y5\nM5\nG0 X0 Y0"), expected, "by a servo");
  assert.deepEqual(linesOf("M3 S500 (on (all the time))\nG0 X5 Y5\nG1 X15 Y15\nG0 X25 Y5\nG1 X35 Y5\nG0 X0 Y0\nM5"), expected, "a laser");
  assert.deepEqual(linesOf("g91\ng0x5y5\ng1x10y10\ng0x10y-10\ng1x10"), expected, "only by the kind of move, from place to place");
  assert.deepEqual(linesOf("G20\nG0 X0 Y0\nG1 X1 Y0"), [[[[10, 10], [35.4, 10]]]], "in inches");
});

test("arcs in G-code become short steps, and another tool another pen", () => {
  const { layers: [{ lines: [half] }], width, height } = readGCodeLines("G0 X0 Y0\nG2 X20 Y0 I10 J0");

  assert.deepEqual([Math.round(width), Math.round(height)], [40, 30], "clockwise from the left goes over the top");
  assert.ok(Array.from(half.xs, (x, index) => Math.abs(Math.hypot(x - 20, half.ys[index] - 20) - 10)).every((off) => off < 0.03));
  assert.equal(Math.round(readGCodeLines("G0 X0 Y0\nG3 X20 Y0 R10").height), 30);
  assert.deepEqual(readGCodeLines("G0 X0 Y0\nG2 X20 Y0 I10 J0").layers[0].lines[0].ys, readGCodeLines("G0 X0 Y0\nG2 X20 Y0 R10.0000001").layers[0].lines[0].ys.map((y, index) => half.ys[index]));
  assert.equal(Math.round(readGCodeLines("G0 X0 Y0\nG3 X0 Y0 I10 J0").height), 40, "a whole circle");
  assert.deepEqual(readGCodeLines("G0 X0 Y0\nG1 X9\nM0\nG1 X20").layers.map(({ name }) => name), ["", "Pen 2"]);
  assert.deepEqual(readGCodeLines("T1 M6\nG1 X9\nT2 M6\nG1 X20").layers.map(({ name }) => name), ["Tool 1", "Tool 2"]);
  assert.equal(readGCodeLines("hello").layers.length, 0);
});

test("what is drawn on the page becomes lines from its top left, one pen for each ink", () => {
  const stroke = (y, inkColor) => ({ start: 0, settings: { ...DEFAULT_PARAMETERS, inkColor }, segments: [{ from: { x: -10, y }, to: { x: 10, y }, at: 0, seconds: 1, pressure: 0.5 }] });
  const plot = plotFromPage({ settings: DEFAULT_PARAMETERS, page: { width: 100, height: 60 }, performance: { height: [] }, freehandStrokes: [stroke(20, "#ff0000"), stroke(0, "#0000ff"), stroke(-20, "#ff0000")] });

  assert.deepEqual(roundAll(plot.lines), [[[40, 10], [60, 10]], [[40, 30], [60, 30]], [[40, 50], [60, 50]]]);
  assert.deepEqual(plot.lines.map(({ pen }) => pen), [0, 1, 0]);
  assert.equal(plot.pens[0].nibWidth, DEFAULT_PARAMETERS.nibWidth);
});

test("imports become plain code on the same lines", () => {
  assert.deepEqual(readImports('import "turtletoy";\nline(1);'), { body: "\nline(1);", usesTurtletoy: true, unknown: null });
  assert.equal(readImports("import {\n  turtleDraw as draw,\n  Turtle\n} from 'turtletoy';\nx").body.split("\n").length, 5);
  assert.match(readImports("import { turtleDraw as draw } from 'turtletoy';").body, /^const \{ turtleDraw: draw \} = turtletoy;$/);
  assert.equal(readImports('import * as T from "turtletoy"').body, "const T = turtletoy;");
  assert.deepEqual(readImports('line(1);\nimport p5 from "p5";').unknown, { name: "p5", line: 2 });
  assert.equal(readImports('print("import it");').usesTurtletoy, false);
});

test("a turtle from the website walks over the middle of the paper, as one line", () => {
  const { lines } = runTurtles(`import "turtletoy";
paper(200, 100);
Canvas.setpenopacity(1);
const turtle = new Turtle();
turtle.penup(); turtle.goto(-50, 0); turtle.pendown();
function walk(i) { turtle.forward(50); turtle.right(90); return i < 3; }`);

  assert.equal(lines.length, 1);
  assert.deepEqual(pointsOf(lines[0]), [[75, 50], [100, 50], [100, 75], [75, 75], [75, 50]]);
});

test("turtleDraw from the package works, and nothing lands outside its square", () => {
  const { lines, width } = runTurtles('import { turtleDraw } from "turtletoy";\npaper(200, 100);\nturtleDraw(() => { const t = new Turtle(); t.goto(500, 0); t.goto(0, 50); return (i) => { t.goto(0, 0); return false; }; });');

  assert.equal(width, 200);
  assert.equal(Math.max(...lines.flatMap(({ xs }) => [...xs])), 150);
  assert.deepEqual(pointsOf(lines.at(-1)).at(-1), [100, 50]);
});

test("turtles follow the seed and the pens, and their mistakes are told", () => {
  const sketch = 'import "turtletoy";\npen("gel");\nconst t = new Turtle();\nt.goto(Math.random() * 50, Math.sin(1));\npen("fountain");\nt.goto(9, 9);';
  const [one, same, other] = [1, 1, 2].map((seed) => JSON.stringify(runTurtles(sketch, { seed }).lines));

  assert.equal(one, same);
  assert.notEqual(one, other);
  assert.deepEqual(Array.from(runTurtles(sketch).lines, ({ pen }) => pen), [0, 1]);
  assert.throws(() => runTurtles('import "turtletoy";\nfunction walk() { nothing(); }'), /nothing is not defined/);
});
