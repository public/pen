import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

import { SKETCH_EXAMPLES } from "../src/hand/examples.js";
import { findPenCallAt, findPenCalls, listPensOf } from "../src/playground/pen-calls.js";
import { penOfWord } from "../src/playground/pen-tooltip.js";
import { MOST_ZOOM, PreviewPlace } from "../src/playground/preview-view.js";
import { colourCode, findIndent } from "../src/playground/code-editor.js";
import { KeptSketches } from "../src/playground/kept-sketches.js";
import { describePaperSize, describeTime } from "../src/playground/plotter-screen.js";
import { createSketchLanguage, runTrustedSketch } from "../src/plotter/sketch-language.js";
import { buildSketchProgram, readPenCalls } from "../src/plotter/sketch-runner.js";
import { findSheetView, planSheet } from "../src/playground/sketch-ink.js";
import { DEFAULT_SETTINGS } from "../src/playground/settings.js";
import { chooseSeed } from "../src/playground/seed-tooltip.js";
import { findSeedCallAt, LIGHT_WORDS, PAPER_WORDS, PEN_WORDS, WET_WORDS, readPenOptions, rewriteLook, rewritePenCall, withSeed } from "../src/playground/pen-calls.js";
import { hasSetting, likePreset } from "../src/playground/pen-editor.js";
import { likePaper } from "../src/playground/look-tooltips.js";
import { dressLook, dressPen, LIGHT_KEYS, PAPER_KEYS } from "../src/playground/plot-pens.js";
import { PAPER_PRESET_KEYS } from "../src/presets/paper-presets.js";
import { CONTROL_GROUPS } from "../src/playground/control-groups.js";
import { checkPlot, keepPenLines, shortenTravel } from "../src/plotter/plot.js";
import { estimatePlot, performPlot } from "../src/plotter/plotter-motion.js";
import { writeGCode } from "../src/export/g-code.js";
import { writePlotterSvg } from "../src/export/plotter-svg.js";
import { listWorkedStretches } from "../src/playground/replay-performance.js";

const run = (code, options) => runTrustedSketch(code, options);
const round = (values) => Array.from(values, (value) => Math.round(value * 100) / 100);

test("a sketch draws lines with its pens, in mm", () => {
  const { width, height, pens, lines } = run('paper("A5"); const ink = pen("felt-tip", { color: "teal", width: 0.5 }); pen("gel"); line(1, 2, 3, 4); ink.line(x => [x, 5], 10, 20, 2);');

  assert.deepEqual([width, height], [210, 148]);
  assert.deepEqual(pens, [{ pen: "felt-tip", inkColor: "teal", nibWidth: 0.5 }, { pen: "gel" }]);
  assert.deepEqual(lines.map(({ xs, ys, pen }) => [xs, ys, pen]), [[[1, 3], [2, 4], 1], [[10, 15, 20], [5, 5, 5], 0]]);
});

test("lineTo goes on with a line, and moveTo starts another", () => {
  const { lines } = run("moveTo(1, 1); lineTo(2, 2); lineTo(3, 1); moveTo(9, 9); lineTo(8, 8);");

  assert.deepEqual(lines.map(({ xs }) => xs), [[1, 2, 3], [9, 8]]);
  assert.throws(() => run("lineTo(1, 1)"), /needs a moveTo/);
});

test("wait rests at the end of a line, within one, or alone as a blot", () => {
  const { lines } = run("moveTo(1, 1); lineTo(2, 2); wait(2); lineTo(3, 3); circle(50, 50, 5); wait(1); moveTo(7, 7); wait(3);");

  assert.deepEqual(lines[0].rests, [{ index: 1, seconds: 2 }]);
  assert.equal(lines[0].xs.length, 3);
  assert.deepEqual(lines[1].rests, [{ index: lines[1].xs.length - 1, seconds: 1 }]);
  assert.deepEqual([lines[2].xs, lines[2].rests], [[7], [{ index: 0, seconds: 3 }]]);
});

test("things move, turn and go back", () => {
  const { lines } = run("push(); translate(10, 0); rotate(90); scale(2); line(1, 0, 2, 0); pop(); line(1, 0, 2, 0);");

  assert.deepEqual([round(lines[0].xs), round(lines[0].ys)], [[10, 10], [2, 4]]);
  assert.deepEqual(lines[1].xs, [1, 2]);
});

test("a curve passes through its points, and a closed one ends where it began", () => {
  const [open, closed] = run("curve([[0, 0], [10, 5], [20, 0]]); curve([[0, 0], { x: 10, y: 0 }, [10, 10]], true);").lines;

  assert.ok(open.xs.some((x, index) => Math.hypot(x - 10, open.ys[index] - 5) < 1e-9));
  assert.deepEqual([closed.xs[0], closed.ys[0]], round([closed.xs.at(-1), closed.ys.at(-1)]));
});

test("a seed always gives the same chance, and noise leaves it alone", () => {
  const code = "print(random(), random(5, 6), random([1, 2, 3]), gaussian()); print(noise(1.5, 2.5));";

  assert.deepEqual(run(code, { seed: 3 }).printed, run(code, { seed: 3 }).printed);
  assert.notDeepEqual(run(code, { seed: 3 }).printed, run(code, { seed: 4 }).printed);
  assert.equal(run("noise(1, 1); print(random())", { seed: 3 }).printed[0], run("print(random())", { seed: 3 }).printed[0]);
});

test("a sketch can set its own seed, for random and for noise", () => {
  const chance = "print(random(), noise(1.5, 2.5));";

  assert.equal(run(`seed(5); ${chance}`, { seed: 3 }).printed[0], run(chance, { seed: 5 }).printed[0]);
  assert.equal(run(`noise(1, 1); random(); seed(5); ${chance}`).printed[0], run(chance, { seed: 5 }).printed[0]);
  // As a number, the way it used to be.
  assert.deepEqual(run("print(seed, seed + 1);", { seed: 3 }).printed, ["3 4"]);
  assert.throws(() => run('seed("a")'), /the seed/);
});

test("the seed in the code can be found and changed", () => {
  const code = "// seed(1)\nconst seeds = 3;\nseed(7);\nmy.seed(2);";

  assert.equal(findSeedCallAt(code, code.indexOf("seed(7)") + 5).text, "7");
  assert.equal(findSeedCallAt(code, 4), null);
  assert.equal(findSeedCallAt(code, code.indexOf("my.seed") + 8), null);
  assert.equal(withSeed(code, 42), code.replace("seed(7)", "seed(42)"));
  assert.equal(withSeed("circle(1, 1, 1);", 42), "circle(1, 1, 1);");
  assert.equal(chooseSeed("5", () => 4.5 / 9999), 6);
  assert.equal(chooseSeed("9999", () => 0.99999999), 1);

  for (const { id, sketch } of SKETCH_EXAMPLES) {
    assert.notEqual(withSeed(sketch, 42), sketch, id);
  }
});

test("noise is smooth, and stays between -1 and 1", () => {
  const { language } = createSketchLanguage({ seed: 2 });
  let before = language.noise(-20, 3.3);

  for (let x = -20; x < 40; x += 0.01) {
    const value = language.noise(x, 3.3);

    assert.ok(Math.abs(value) <= 1 && Math.abs(value - before) < 0.05);
    before = value;
  }
});

test("a slider gives its usual number, or the one that was set if it is possible", () => {
  const code = 'print(slider("Gap", 3, 1, 8));';

  assert.deepEqual(run(code).printed, ["3"]);
  assert.deepEqual(run(code, { values: { Gap: 5 } }).printed, ["5"]);
  assert.deepEqual(run(code, { values: { Gap: 50 } }).printed, ["3"]);
  assert.deepEqual(run(code).sliders[0], { name: "Gap", value: 3, usual: 3, least: 1, most: 8, step: 0.07 });
});

test("nearby finds what is near", () => {
  assert.deepEqual(run("const n = nearby(2); n.add({ x: 1, y: 1 }); n.add({ x: -9, y: 1 }); print(n.near(0, 0).length, n.isFree(0, 0), n.isFree(0, 0, 1), n.near(5, 5).length);").printed, ["1 false true 0"]);
});

test("nearby takes a point as [x, y] or { x, y }, gives back what was added, and refuses anything else", () => {
  const code = (one) => `const n = nearby(5); const p = ${one}; print(n.add(p) === p, n.near(10, 10)[0] === p, n.near(10, 10).length, n.isFree(10, 10, 0.5), n.isFree(30, 30));`;

  for (const one of ["[10, 10]", "{ x: 10, y: 10, name: 1 }", "new Float32Array([10, 10])"]) {
    assert.deepEqual(run(code(one)).printed, ["true true 1 false true"], one);
  }

  assert.equal(run("const n = nearby(3); smooth([[0, 0], [5, 5], [9, 0]]).forEach(n.add); print(n.isFree(5, 5));").printed[0], "false");
  assert.throws(() => run("nearby(5).add([1])"), /y in nearby should be a number/);
  assert.throws(() => run("nearby(5).add(3)"), /x in nearby should be a number/);
});

/** How far apart two lines are at most, from each point of one to the nearest of the other. */
function strays(one, other) {
  return Math.max(...one.xs.map((x, index) => Math.min(...other.xs.map((there, at) => Math.hypot(there - x, other.ys[at] - one.ys[index])))));
}

test("a hand draws the lines after it, until the plotter has them back", () => {
  const code = (words) => `paper(100, 60); ${words} pen("rollerball"); line(t => [10 + t, 30], 0, 60, 300); hand(false); line(10, 50, 70, 50);`;
  const plan = (words) => checkPlot(run(code(words)));
  const exact = plan("").lines;
  const [drawn, plotted] = plan("hand({ looseness: 1 });").lines;

  assert.equal(exact[0].times, undefined);
  assert.deepEqual(plotted, exact[1], "the plotter draws as ever");
  assert.ok(strays(drawn, exact[0]) > 0.1, "it strays");
  assert.ok(strays(drawn, exact[0]) < 8, "but not far");
  assert.equal(drawn.times.length, drawn.xs.length);
  assert.equal(drawn.pressures.length, drawn.xs.length);
  assert.ok(drawn.times.every((time, index) => index === 0 || time > drawn.times[index - 1]));
  assert.ok(new Set(drawn.pressures.map((pressure) => pressure.toFixed(2))).size > 5, "the pressure changes");
  assert.deepEqual(plan("hand({ looseness: 1 });").lines[0], drawn, "the same seed gives the same line");
  assert.notDeepEqual(plan("seed(5); hand({ looseness: 1 });").lines[0].ys, drawn.ys);

  const [steady] = plan("hand({ looseness: 0, tremor: 0, pressureChanges: 0 });").lines;

  assert.ok(strays(steady, exact[0]) < 0.12, "without looseness and tremor it follows the line");
  assert.ok(plan("hand({ pace: 3 });").lines[0].times.at(-1) < plan("hand({ pace: 0.5 });").lines[0].times.at(-1));
});

test("a hand leaves chance alone, and says what it can have", () => {
  const code = (words) => run(`${words} print(random(), noise(3.3, 1.2));`).printed[0];

  assert.equal(code("hand();"), code(""));
  assert.throws(() => run("hand({ wobble: 1 })"), /a hand has no "wobble". It can have looseness, tremor/);
  assert.throws(() => run('hand("loose")'), /hand takes options/);
  assert.throws(() => run("hand({ tremor: NaN })"), /tremor of the hand should be a number/);
  assert.throws(() => checkPlot(run("hand({ pace: 0.3 }); for (let i = 0; i < 3000; i++) line(5, 5, 90, 5);")), /a hand would need more than 10 minutes/);

  // From a sketch nothing is trusted, and a hand stays on the paper.
  const [wild] = checkPlot({ width: 50, height: 50, pens: [{}], hands: [{ drawingLooseness: 1e9, tremor: 1e9, pace: -4, seed: "x" }], lines: [{ xs: [0, 50, 50], ys: [0, 0, 50], hand: 0, pen: 0 }] }).lines;

  assert.ok([...wild.xs, ...wild.ys].every((value) => value >= 0 && value <= 50));
  assert.equal(checkPlot({ lines: [{ xs: [1, 9], ys: [1, 9], hand: 7 }] }).lines[0].times, undefined, "there is no such hand");
});

test("a hand rests where the sketch says, and its timing and pressure reach the ink, the other way round too", () => {
  const plot = checkPlot(run("paper(100, 60); hand({ looseness: 0.3 }); moveTo(10, 20); lineTo(30, 20); wait(1); lineTo(50, 40); wait(2);"));
  const [line] = plot.lines;
  const page = { width: 100, height: 60 };

  assert.deepEqual(line.rests.map(({ seconds }) => seconds), [1, 2]);
  assert.ok(Math.hypot(line.xs[line.rests[0].index] - 30, line.ys[line.rests[0].index] - 20) < 2);
  assert.equal(line.rests[1].index, line.xs.length - 1);

  const { height, pressure, duration } = performPlot(plot, page);
  const down = height.filter((value) => value === 0).length / 500;

  assert.ok(Math.abs(down - (line.times.at(-1) + 3)) < 0.05, "it is on the paper for as long as the hand is");
  assert.ok(Math.max(...pressure) > 0.4 && new Set(Array.from(pressure, (value) => value.toFixed(3))).size > 20);
  assert.ok(Math.abs(estimatePlot(plot).seconds - duration) < 1.5);

  // From the far corner the nearest end is the last one.
  const turned = shortenTravel({ ...plot, lines: [{ ...line, xs: [...line.xs].reverse(), ys: [...line.ys].reverse() }] }).lines[0];

  assert.equal(turned.times[0], 0);
  assert.ok(turned.times.every((time, index) => index === 0 || time > turned.times[index - 1]));
  assert.equal(turned.pressures[0], line.pressures.at(-1));
});

test("a file for a machine has the lines of the hand", () => {
  const plot = checkPlot(run("paper(100, 60); hand({ looseness: 1 }); line(10, 30, 70, 30);"));
  const places = [...writeGCode(plot).matchAll(/^G1 X\S+ Y(\S+)/gm)].map(([, y]) => Number(y));

  assert.ok(new Set(places).size > 10, "it is not straight");
  assert.ok(writePlotterSvg(plot).match(/L/g).length > 50);
});

test("mistakes are told in plain words", () => {
  assert.throws(() => run('pen("quill")'), /no pen called "quill"/);
  assert.throws(() => run('pen("gel", { colr: "red" })'), /no "colr"/);
  assert.throws(() => run('paper("A9")'), /no paper called "A9"/);
  assert.throws(() => run("circle(1, 2)"), /should be a number, not undefined/);
  assert.throws(() => run("line(1, 1, 2, 2); paper(10, 10)"), /before drawing/);
});

test("a sketch can use names of its own, even those of the language", () => {
  assert.equal(run("const width = 5; const line = 3; print(width + line); circle(5, 5, 2);").printed[0], "8");
});

test("the program for the sandbox needs nothing from outside, and knows on which line the sketch starts", () => {
  const code = "line(1, 1, 5, 5);\nprint(seed);";
  const { program, firstLine } = buildSketchProgram(code, { seed: 7 });
  let result = null;

  // An empty global object, as nothing of this page is there.
  vm.runInNewContext(program, { postMessage: (value) => { result = value; } });
  assert.equal(program.split("\n")[firstLine - 1], "line(1, 1, 5, 5);");
  assert.equal(result.lines.length, 1);
  assert.equal(result.printed[0], "7");
});

test("the frame for sketches has an origin of its own and no network", async () => {
  const runner = await readFile(new URL("../src/plotter/sketch-runner.js", import.meta.url), "utf8");

  assert.match(runner, /default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:"/);
  assert.match(runner, /setAttribute\("sandbox", "allow-scripts"\)/);
  assert.doesNotMatch(runner, /allow-same-origin/);
});

test("the sketches that come with Pen run, and credit whose idea they are", async () => {
  assert.equal(SKETCH_EXAMPLES.length, 9);

  for (const { id, sketch } of SKETCH_EXAMPLES) {
    assert.ok(run(sketch, { seed: 1 }).lines.length > 0, id);
  }

  for (const id of ["fracture", "hyphae", "breath-lines", "drifting-rings"]) {
    assert.match(SKETCH_EXAMPLES.find((example) => example.id === id).sketch.replaceAll("\n// ", " "), /by Anders Hoff, https:\/\/github\.com\/inconvergent\/[\w-]+ \(MIT licence\)/);
  }

  assert.match(await readFile(new URL("../src/sketches/LICENSE-inconvergent", import.meta.url), "utf8"), /Anders Hoff/);
});

test("the code of the examples fits in 80 columns", () => {
  for (const { id, sketch } of SKETCH_EXAMPLES) {
    for (const [index, line] of sketch.split("\n").entries()) {
      assert.ok(line.length <= 80, `${id}, line ${index + 1} has ${line.length}`);
    }
  }
});

test("the guide has every word of the language", async () => {
  const guide = await readFile(new URL("../docs/sketches.md", import.meta.url), "utf8");

  for (const word of Object.keys(createSketchLanguage().language)) {
    assert.match(guide, new RegExp(`\`${word}\\b`), word);
  }
});

test("code keeps all its text when it is coloured", () => {
  const code = 'const a = "x // y"; // note\nline(1.5, a.line, { width: 2 }) /* open';
  const pieces = colourCode(code, new Set(["line", "width"]));

  assert.equal(pieces.map(({ text }) => text).join(""), code);
  assert.deepEqual(pieces.filter(({ kind }) => kind).map(({ kind, text }) => `${kind} ${text}`), ["word const", 'string "x // y"', "comment // note", "known line", "number 1.5", "number 2", "comment /* open"]);
});

test("Enter keeps the indent, and goes in after a bracket", () => {
  assert.equal(findIndent("  a", 3), "  ");
  assert.equal(findIndent("  for (;;) {", 12), "    ");
  assert.equal(findIndent("a\nb", 1), "");
});

test("your sketches are kept, each with a name of its own, and broken storage is survived", () => {
  const stored = new Map();
  const storage = { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
  const kept = new KeptSketches(storage);
  const one = kept.add("My sketch", "a");
  const other = kept.add("My sketch", "b");

  kept.change(one.id, { code: "c", name: "  " });

  const again = new KeptSketches(storage);

  assert.deepEqual(again.sketches, [{ id: one.id, name: "My sketch", code: "c", versions: [] }, { id: other.id, name: "My sketch 2", code: "b", versions: [] }]);
  assert.equal(again.last, other.id);
  again.remove(one.id);
  assert.notEqual(again.add("New", "").id, other.id);
  assert.deepEqual(new KeptSketches({ getItem: () => "{broken" }).sketches, []);
  assert.deepEqual(new KeptSketches({ getItem: () => '{"sketches":[{"id":1},null]}' }).sketches, []);
});

test("versions are kept once each, the oldest make way, and a full browser loses nothing", () => {
  const stored = new Map();
  let isFull = false;
  const storage = { getItem: (key) => stored.get(key) ?? null, setItem(key, value) { if (isFull) { throw new Error("full"); } stored.set(key, value); } };
  const kept = new KeptSketches(storage);
  const { id } = kept.add("My sketch", "0");

  assert.equal(kept.keepVersion(id, 1), true);
  assert.equal(kept.keepVersion(id, 2), false, "nothing has changed");

  for (let count = 1; count <= 40; count += 1) {
    kept.change(id, { code: String(count) });
    kept.keepVersion(id, count + 1);
  }

  const { versions } = new KeptSketches(storage).find(id);

  assert.deepEqual([versions.length, versions[0].code, versions.at(-1)], [30, "11", { at: 41, code: "40" }]);
  kept.find(id).code = "more";
  isFull = true;
  assert.throws(() => kept.keepVersion(id), /full/);
  assert.equal(kept.find(id).versions.length, 30);
  assert.equal(kept.keepVersion("fracture"), false, "the examples have no versions");
});

test("a pen in the code is found where it is written, not in words or comments", () => {
  const code = 'pen("gel");\n// pen("no")\nprint("pen(");\nconst a = pen(\n  kinds[(i)], { color: "teal" });\nmy.pen("no"); open();';
  const calls = findPenCalls(code);

  assert.deepEqual(calls.map(({ line, column, kind, color }) => [line, column, kind?.text, color?.text]), [[1, 1, "gel", undefined], [4, 11, undefined, "teal"]]);
  assert.equal(code.slice(calls[1].start, calls[1].end), 'pen(\n  kinds[(i)], { color: "teal" })');
  assert.equal(code.slice(calls[1].color.start, calls[1].color.end), "teal");
  assert.equal(findPenCallAt(code, code.indexOf("teal"))?.line, 4);
  assert.equal(findPenCallAt(code, code.indexOf("print")), null);
  assert.doesNotThrow(() => findPenCalls("pen(((("));
  assert.deepEqual(["fountain", "gel", "embossing", "quill"].map(penOfWord), ["fountain-pen", "gel", "embossing-tool", null]);
});

test("each pen is known by the place in the sketch that took it up, also in a loop", () => {
  const code = '\nfor (const color of ["red", "blue"]) pen("gel", { color });\nconst take = () =>\n  pen("fountain");\ntake();\nline(1, 1, 5, 5);';
  const { program, firstLine } = buildSketchProgram(code, { seed: 1 });
  let result = null;

  vm.runInNewContext(program, { postMessage: (value) => { result = value; } }, { filename: "blob:null/sketch" });

  const taken = readPenCalls(result.penCalls, firstLine, code.split("\n").length);
  const [loop, inside] = findPenCalls(code);

  assert.deepEqual(listPensOf(loop, taken).map((pen) => result.pens[pen].inkColor), ["red", "blue"]);
  assert.deepEqual(listPensOf(inside, taken).map((pen) => result.pens[pen].pen), ["fountain-pen"]);
  assert.deepEqual(readPenCalls("nonsense", 1, 5), []);
  assert.deepEqual(readPenCalls([{ stack: null }, undefined], 1, 5), []);
});

test("the preview zooms on the point under the pointer, and never leaves the paper", () => {
  const place = new PreviewPlace();
  const at = (x, y) => [place.x + (x - 0.5) / place.zoom, place.y + (y - 0.5) / place.zoom].map((value) => Math.round(value * 1e6) / 1e6);
  const before = at(0.7, 0.3);

  place.zoomAt(5, 0.7, 0.3);
  assert.deepEqual(at(0.7, 0.3), before);
  place.moveBy(-9, 9);
  assert.deepEqual([at(1, 1)[0], at(0, 0)[1]], [1, 0]);
  place.zoomAt(1e9, 0.5, 0.5);
  assert.equal(place.zoom, MOST_ZOOM);
  place.zoomAt(1e-9, 0, 0);
  assert.deepEqual([place.zoom, place.x, place.y], [1, 0.5, 0.5]);
});

test("times and papers are told as people say them", () => {
  assert.deepEqual([0.2, 59, 61, 3700].map(describeTime), ["1 s", "59 s", "1 min 1 s", "1 h 2 min"]);
  assert.equal(describePaperSize({ width: 297, height: 210 }), "A4 paper");
  assert.equal(describePaperSize({ width: 120, height: 84 }), "120 × 84 mm paper");
});

test("ink in the preview goes on a sheet the size of the paper, and shows the same part as the lines", () => {
  const plot = { width: 100, height: 50, pens: [{ pen: "gel-pen", inkColor: "#112233", nibWidth: 0.5 }], lines: [{ pen: 0, corners: [], rests: [], xs: Float32Array.of(0, 100), ys: Float32Array.of(0, 50) }] };
  const { page, performance } = planSheet(plot, { scale: 0.5, speed: 60, settings: DEFAULT_SETTINGS });
  const drawn = [...performance.x.keys()].filter((index) => performance.height[index] === 0);
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.01, `${actual} is not ${expected}`);

  assert.deepEqual(page, { width: 50, height: 25 });
  near(performance.x[drawn[0]], -25);
  near(performance.y[drawn[0]], 12.5);
  near(performance.x[drawn.at(-1)], 25);
  near(performance.y[drawn.at(-1)], -12.5);
  assert.deepEqual(findSheetView({ x: 0.5, y: 0.5, zoom: 1 }, page), { x: 0, y: 0, zoom: 1 });
  assert.deepEqual(findSheetView({ x: 0.75, y: 0.25, zoom: 2 }, page), { x: 12.5, y: 6.25, zoom: 2 });
});

test("a sketch can set up its paper and light", () => {
  const look = (code) => checkPlot(run(code)).look;

  assert.deepEqual(look("line(1, 1, 2, 2);"), {});
  assert.deepEqual(look('paper("A5", { color: "#1D2A44", ruling: "grid", roughness: 5 }); light({ height: 20 });'), { paperColor: "#1d2a44", ruling: "grid", tooth: 1, lightElevation: 20 });
  assert.deepEqual([run('paper("A5", "portrait", { weight: 200 });').width, run("paper({ weight: 200 });").width, run("paper(50, 60, { gloss: 1 });").height], [148, 148, 60]);
  assert.throws(() => run('paper("A5", { colr: "red" })'), /the paper has no "colr"/);
  assert.throws(() => run('paper("A5", { ruling: "squares" })'), /ruling of the paper should be "none", "lines"/);
  assert.throws(() => run("light({ heat: 1 })"), /the light has no "heat"/);
  assert.throws(() => run("paper()"), /the width of the paper/);

  // Every setting of the page can be said, at both ends of its slider.
  for (const [word, words, keys] of [["paper", PAPER_WORDS, PAPER_KEYS], ["light", LIGHT_WORDS, LIGHT_KEYS]]) {
    const controls = CONTROL_GROUPS.find((group) => group[word]).controls.filter(({ key }) => key !== "surface");

    assert.deepEqual(controls.map(({ key }) => key).sort(), [...keys].sort());

    for (const { key, type, min, max, options } of controls) {
      for (const value of type === "color" ? ["#123456"] : type === "choice" ? options.map(([option]) => option) : [min, max]) {
        const name = Object.keys(words).find((option) => words[option] === key);

        assert.deepEqual(look(`${word}({ ${name}: ${JSON.stringify(value)} });`), { [key]: value }, name);
      }
    }
  }

  assert.deepEqual([...PAPER_KEYS].sort(), [...PAPER_PRESET_KEYS].sort());
  assert.deepEqual(dressLook({}), {});
  assert.deepEqual(Object.keys(dressLook({ warmth: 1 })).sort(), [...LIGHT_KEYS].sort());
  assert.equal(dressLook({ gloss: 1 }).surface, "paper");
  assert.deepEqual(likePaper({}), { paperColor: DEFAULT_SETTINGS.paperColor });
  assert.deepEqual(likePaper({ paperColor: "#000000" }, ["gloss"]), { paperColor: "#000000", gloss: DEFAULT_SETTINGS.gloss });
});

test("paper(…) and light(…) are changed only where they are told to", () => {
  const rewrite = (code, wanted, word = "paper") => {
    const edit = rewriteLook(code, word, code.indexOf(`${word}(`), wanted);

    return code.slice(0, edit.start) + edit.text + code.slice(edit.end);
  };
  const A5 = { size: { name: "A5", isUpright: false } };

  assert.equal(rewrite("paper(120, 84);", A5), 'paper("A5");');
  assert.equal(rewrite('paper("A4", "portrait", { gloss: 1 });', A5), 'paper("A5", { gloss: 1 });');
  assert.equal(rewrite('paper("A4", look);', { size: { name: "A5", isUpright: true } }), 'paper("A5", "portrait", look);');
  assert.equal(rewrite('paper("A4");', { size: { width: 100, height: 50.5 } }), "paper(100, 50.5);");
  assert.equal(rewrite("paper({ gloss: 1 });", A5), 'paper("A5", { gloss: 1 });');
  assert.equal(rewrite("paper(w * 2, 84);", { values: { paperColor: "#112233" } }), 'paper(w * 2, 84, { color: "#112233" });');
  assert.equal(rewrite("paper(120, 84, { grain: g, gloss: 0 });", { values: { gloss: 1, tooth: 0.5 } }), "paper(120, 84, { grain: g, gloss: 1, roughness: 0.5 });");
  assert.equal(rewrite("light();", { values: { warmth: 1 } }, "light"), "light({ warmth: 1 });");
  assert.equal(rewrite("light(sun);", { values: { warmth: 1 } }, "light"), "light({ ...sun, warmth: 1 });");
  assert.equal(rewrite("light({ height: 46 });", { values: { lightElevation: 20 } }, "light"), "light({ height: 20 });");
});

test("the pen editor changes only what it is told to in the code", () => {
  const rewrite = (code, wanted) => {
    const edit = rewritePenCall(code, code.indexOf("pen("), wanted);

    return code.slice(0, edit.start) + edit.text + code.slice(edit.end);
  };

  assert.equal(rewrite("pen();", { values: { nibWidth: 0.5 } }), 'pen("fountain", { width: 0.5 });');
  assert.equal(rewrite("pen();", { kind: "gel" }), 'pen("gel");');
  assert.equal(rewrite("pen('gel');", { kind: "fountain-pen", values: { flex: 1 } }), 'pen("fountain", { flex: 1 });');
  assert.equal(rewrite('pen("gel", {});', { values: { flow: 0.30000001 } }), 'pen("gel", { flow: 0.3 });');
  assert.equal(rewrite('pen("gel", { color: inks[i % 3], width: nib(1, 2) });', { values: { nibWidth: 1 } }), 'pen("gel", { color: inks[i % 3], width: 1 });');
  assert.equal(rewrite('pen("gel", { colour: "a, b", width });', { values: { inkColor: "#112233", nibWidth: 1, flow: 1 } }), 'pen("gel", { colour: "#112233", width: 1, flow: 1 });');
  assert.equal(rewrite('pen("gel", look);', { values: { flow: 1 } }), 'pen("gel", { ...look, flow: 1 });');
  assert.equal(rewrite('pen("gel", { flow: 0.2, ...look });', { values: { flow: 1 } }), 'pen("gel", { flow: 0.2, ...look, flow: 1 });');
  assert.equal(rewrite('pen("gel", {\n  width: 1, // thin, really\n});', { values: { flow: 1 } }), 'pen("gel", {\n  width: 1,\n  flow: 1, // thin, really\n});');
  assert.equal(rewrite("  const ink = pen(kinds[0]);", { values: { flow: 1 } }), "  const ink = pen(kinds[0], { flow: 1 });");

  const wide = rewrite('  pen("fountain", { color: "navy", width: 0.5 });', { values: { sheenColor: "#aa2233", sheen: 0.8, shimmer: 0.5 } });

  assert.equal(wide, '  pen("fountain", {\n    color: "navy",\n    width: 0.5,\n    sheenColor: "#aa2233",\n    sheen: 0.8,\n    shimmer: 0.5,\n  });');
  assert.deepEqual(readPenOptions('pen("gel", { width: 1, color: ink })').options.map(({ word, isPlain }) => [word, isPlain]), [["width", true], ["color", false]]);
});

test("a sketch takes every setting that the pen editor writes", () => {
  for (const [word, key] of Object.entries(PEN_WORDS)) {
    const { language, finish } = createSketchLanguage();
    const value = key.endsWith("Color") ? "#123456" : { lead: "2B", wax: "school" }[key] ?? 1;

    language.pen({ lead: "pencil", wax: "crayon" }[key] ?? "fountain", { [word]: value });
    language.line(0, 0, 10, 10);
    assert.equal(checkPlot(finish()).pens[0][key], value, word);
  }

  assert.equal(hasSetting("gel", "flex"), false);
  assert.deepEqual(["rollerball", "gel", "felt-tip"].map((pen) => hasSetting(pen, "impression")), [true, true, false]);
  assert.equal(hasSetting("embossing-tool", "inkColor"), false);
  assert.equal(likePreset({ pen: "gel", inkColor: "#ffffff", opacity: 0.9 }).inkColor, "#ffffff");
  assert.equal("flex" in likePreset({ pen: "gel", flex: 1 }), false);
});

test("a sketch can take up water, smudge and blow, with a radius and a strength", () => {
  for (const kind of ["water", "smudge", "blow"]) {
    const [pen] = checkPlot(run(`pen("${kind}", { radius: 8, strength: 1.5 }); line(1, 1, 9, 9);`)).pens;

    assert.deepEqual(pen, { pen: kind, wetRadius: 8, wetStrength: 1.5 });
    assert.equal(penOfWord(kind), kind);
    assert.deepEqual(["wetRadius", "nibWidth", "inkColor"].map((key) => hasSetting(kind, key)), [true, false, false]);
  }

  // Another kind can be put in without taking the options out.
  assert.deepEqual(checkPlot(run('pen("smudge", { color: "red", width: 2 }); dot(5, 5);')).pens, [{ pen: "smudge" }]);
  assert.deepEqual(checkPlot(run('pen("gel", { radius: 8 }); dot(5, 5);')).pens, [{ pen: "gel" }]);
  assert.throws(() => run('pen("smudge", { radios: 8 })'), /smudge has no "radios". It can have radius, strength/);

  const code = 'pen("smudge", { strength: 1 });';
  const edit = rewritePenCall(code, 0, { values: { [WET_WORDS.radius]: 7, [WET_WORDS.strength]: 0.5 } });

  assert.equal(edit.text, 'pen("smudge", { strength: 0.5, radius: 7 })');
});

test("a sketch can take up a pencil by its lead, and an eraser", () => {
  const { pens } = checkPlot(run(`pen("pencil", { lead: "4b", width: 0.7 }); line(1, 1, 9, 9);
    pen("eraser", { radius: 3 }); line(1, 5, 9, 5);`));

  assert.deepEqual(pens, [{ pen: "pencil", lead: "4B", nibWidth: 0.7 }, { pen: "eraser", wetRadius: 3 }]);
  assert.deepEqual(checkPlot(run('pen("pencil", { color: "red", flow: 1 }); dot(5, 5);')).pens, [{ pen: "pencil" }]);
  assert.deepEqual(checkPlot(run('pen("gel", { lead: "HB" }); dot(5, 5);')).pens, [{ pen: "gel" }]);
  assert.throws(() => run('pen("pencil", { lead: "9B" })'), /no pencil lead "9B". Use 4H, 2H/);
  assert.throws(() => run('pen("pencil", { led: "2B" })'), /pencil has no "led"|a pen has no "led"/);
  assert.deepEqual(["lead", "nibWidth", "impression", "inkColor", "flow"].map((key) => hasSetting("pencil", key)), [true, true, true, false, false]);
  assert.equal(hasSetting("gel", "lead"), false);

  // A softer lead is a darker line in the preview and in a file.
  const [hard, soft] = ["4H", "6B"].map((lead) => dressPen({ pen: "pencil", lead, inkColor: "#ff0000" }).inkColor);

  assert.ok(parseInt(hard.slice(1, 3), 16) > parseInt(soft.slice(1, 3), 16));
  assert.equal(rewritePenCall('pen("pencil");', 0, { values: { lead: "6B" } }).text, 'pen("pencil", { lead: "6B" })');

  const plot = checkPlot(run('const lead = pen("pencil"); const rubber = pen("eraser"); lead.line(1, 1, 9, 1); rubber.line(1, 1, 9, 1);'));

  assert.deepEqual([keepPenLines(plot).lines.length, keepPenLines(plot).leftOut], [1, 1]);
});

test("a sketch can take up a crayon, with its wax and colour", () => {
  assert.deepEqual(checkPlot(run('pen("crayon", { wax: "School", color: "#ff0000", width: 4, flow: 1 }); dot(5, 5);')).pens, [{ pen: "crayon", wax: "school", nibWidth: 4, inkColor: "#ff0000" }]);
  assert.throws(() => run('pen("crayon", { wax: "candle" })'), /wax is "artist" or "school", not "candle"/);
  assert.deepEqual(["wax", "nibWidth", "inkColor", "lead", "flow"].map((key) => hasSetting("crayon", key)), [true, true, true, false, false]);
  assert.equal(hasSetting("gel", "wax"), false);
  assert.equal(dressPen({ pen: "crayon" }).wax, "artist");
});

test("a sketch can take up a coloured pencil, spelled either way", () => {
  const { pens } = checkPlot(run('pen("coloured-pencil", { colour: "#ff0000", width: 1, lead: "2B" }); dot(5, 5); pen("colored-pencil"); dot(9, 9);'));

  assert.deepEqual(pens, [{ pen: "coloured-pencil", nibWidth: 1, inkColor: "#ff0000" }, { pen: "coloured-pencil" }]);
  assert.deepEqual(["inkColor", "nibWidth", "impression", "lead", "wax"].map((key) => hasSetting("coloured-pencil", key)), [true, true, true, false, false]);
});

test("a shorter way does not move lines past a smudge, and a machine gets only the lines", () => {
  const plot = checkPlot(run(`const ink = pen("gel"); const finger = pen("smudge");
    ink.line(90, 9, 80, 9); ink.line(1, 1, 9, 1);
    finger.line(50, 50, 20, 50);
    ink.line(70, 9, 60, 9); ink.line(2, 2, 9, 2);`));
  const shorter = shortenTravel(plot);

  assert.deepEqual(shorter.lines.map(({ pen }) => pen), [0, 0, 1, 0, 0]);
  assert.deepEqual(shorter.lines[2].xs, [50, 20]);
  assert.deepEqual(shorter.lines.slice(0, 2).map(({ ys }) => ys[0]).sort(), [1, 9]);

  const forMachine = keepPenLines(plot);

  assert.deepEqual([forMachine.lines.length, forMachine.leftOut], [4, 1]);
  assert.doesNotMatch(writeGCode(forMachine) + writePlotterSvg(forMachine), /smudge/);
});

test("ink that is smudged later is given the time to dry, also when all is drawn at once", () => {
  const tools = [["gel", 0], ["smudge", 20], ["gel", 22], ["water", 25], ["gel", 26], ["blow", 60]].map(([pen, from]) => ({ from, tool: { pen } }));

  assert.deepEqual(listWorkedStretches({ tools }), [[12, 26], [52, Infinity]]);
  assert.deepEqual(listWorkedStretches({ tools: tools.slice(0, 1) }), []);
});
