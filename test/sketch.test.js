import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

import { SKETCH_EXAMPLES } from "../src/hand/examples.js";
import { colourCode, findIndent } from "../src/playground/code-editor.js";
import { KeptSketches } from "../src/playground/kept-sketches.js";
import { describePaperSize, describeTime } from "../src/playground/plotter-screen.js";
import { createSketchLanguage, runTrustedSketch } from "../src/plotter/sketch-language.js";
import { buildSketchProgram } from "../src/plotter/sketch-runner.js";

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

test("mistakes are told in plain words", () => {
  assert.throws(() => run('pen("crayon")'), /no pen called "crayon"/);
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
  assert.equal(SKETCH_EXAMPLES.length, 8);

  for (const { id, sketch } of SKETCH_EXAMPLES) {
    assert.ok(run(sketch, { seed: 1 }).lines.length > 0, id);
  }

  for (const id of ["fracture", "hyphae", "breath-lines", "drifting-rings"]) {
    assert.match(SKETCH_EXAMPLES.find((example) => example.id === id).sketch, /by Anders Hoff, https:\/\/github\.com\/inconvergent\/[\w-]+ \(MIT licence\)/);
  }

  assert.match(await readFile(new URL("../src/sketches/LICENSE-inconvergent", import.meta.url), "utf8"), /Anders Hoff/);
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

  assert.deepEqual(again.sketches, [{ id: one.id, name: "My sketch", code: "c" }, { id: other.id, name: "My sketch 2", code: "b" }]);
  assert.equal(again.last, other.id);
  again.remove(one.id);
  assert.notEqual(again.add("New", "").id, other.id);
  assert.deepEqual(new KeptSketches({ getItem: () => "{broken" }).sketches, []);
  assert.deepEqual(new KeptSketches({ getItem: () => '{"sketches":[{"id":1},null]}' }).sketches, []);
});

test("times and papers are told as people say them", () => {
  assert.deepEqual([0.2, 59, 61, 3700].map(describeTime), ["1 s", "59 s", "1 min 1 s", "1 h 2 min"]);
  assert.equal(describePaperSize({ width: 297, height: 210 }), "A4 paper");
  assert.equal(describePaperSize({ width: 120, height: 84 }), "120 × 84 mm paper");
});
