import test from "node:test";
import assert from "node:assert/strict";
import { addPresets, describeAmounts, findNewDrawings, readEverything, writeEverything } from "../src/playground/everything-file.js";
import { pack, unpack } from "../src/playground/packing.js";
import { KeptSketches } from "../src/playground/kept-sketches.js";

/* The file that Export everything makes, without a browser: what goes in comes out, half a file is refused, and importing
   only adds what is not there yet. */

async function sendThrough(value) {
  const parts = [];
  const packed = JSON.parse(JSON.stringify(pack(value, (part) => parts.push(new Blob([part])) - 1)));

  return unpack(packed, (index, type) => parts[index].slice(0, parts[index].size, type));
}

function memoryStorage() {
  const values = new Map();

  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

const record = (name, at) => ({
  id: 7,
  name,
  savedAt: new Date(at),
  preview: new Blob(["picture"], { type: "image/webp" }),
  drawing: { time: Infinity, gone: undefined, ink: { layers: { dye: [{ blocks: new Uint32Array([1, 2]), values: new Blob([new Uint8Array(500)]) }] } } },
});

test("what the browser can store comes back as it was", async () => {
  const shared = { color: "#123456" };
  const value = {
    numbers: [NaN, Infinity, -Infinity, -0, 1.5], nothing: undefined, none: null, date: new Date(5), text: "$date",
    lists: [["$date", ["$again", 0], "$x"], []], row: new Float64Array([1, 2.5, 3]).subarray(1), first: shared, second: [shared],
  };
  const back = await sendThrough(value);

  assert.deepEqual(back, { ...value, row: new Float64Array([2.5, 3]) });
  assert.equal(back.first, back.second[0], "what was shared still is");
});

test("things met before and after binary parts keep their places, and a loop stays one", async () => {
  const tool = { pen: "gel" };
  const row = new Float32Array([4]);
  const loop = {};

  loop.self = loop;

  const back = await sendThrough([row, new Blob(["a"]), tool, row, { tool }, loop]);

  assert.equal(back[0], back[3]);
  assert.equal(back[2], back[4].tool);
  assert.equal(back[5], back[5].self);
});

test("what cannot be written says so, and what is not known is refused", async () => {
  assert.throws(() => pack(new Map(), () => 0), /Map cannot be exported/);
  await assert.rejects(unpack(["$array", 0, "constructor"], () => new Blob()), /does not know/);
  await assert.rejects(unpack(["$later"], () => new Blob()), /does not know/);
  assert.equal(Object.getPrototypeOf(await unpack(JSON.parse('{"__proto__":{"bad":1}}'), null)), Object.prototype);
});

test("a file has drawings, sketches, pens and papers, and gives them back", async () => {
  const stuff = {
    drawings: [record("One", 1000), record("Two", 2000)],
    sketches: [{ id: "own-1", name: "Mine", code: "dot(1, 1)", versions: [] }],
    pens: [{ name: "Fine", values: { nibWidth: 0.2 } }],
    papers: [],
  };
  const { drawings, ...others } = await readEverything(await writeEverything(stuff));

  assert.deepEqual(others, { sketches: stuff.sketches, pens: stuff.pens, papers: [] });
  assert.deepEqual(drawings.map(({ name, savedAt, id }) => [name, savedAt.getTime(), id]), [["One", 1000, undefined], ["Two", 2000, undefined]]);
  assert.equal(await drawings[1].preview.text(), "picture");
  assert.equal(drawings[1].preview.type, "image/webp");
  assert.deepEqual(drawings[0].drawing.ink.layers.dye[0].blocks, new Uint32Array([1, 2]));
  assert.equal(drawings[0].drawing.ink.layers.dye[0].values.size, 500);
  assert.equal(drawings[0].drawing.time, Infinity);
});

test("another file, or half of one, is refused", async () => {
  const file = await writeEverything({ drawings: [record("One", 1000)], sketches: [], pens: [], papers: [] });

  await assert.rejects(readEverything(new Blob(["<svg></svg>"])), /not a file that Pen exported/);
  await assert.rejects(readEverything(new Blob([])), /not a file that Pen exported/);

  for (const length of [9, 20, file.size - 1]) {
    await assert.rejects(readEverything(file.slice(0, length)), /damaged or not complete/, `${length} bytes`);
  }
});

test("importing twice adds nothing the second time", () => {
  const here = [record("One", 1000)];

  assert.deepEqual(findNewDrawings(here, [record("One", 1000), record("One", 3000)]).map(({ savedAt }) => savedAt.getTime()), [3000]);

  const fine = { name: "Fine", values: { nibWidth: 0.2 } };
  const other = { name: "Fine", values: { nibWidth: 0.9 } };
  const once = addPresets([fine], [other, fine]);

  assert.deepEqual(once, [fine, { name: "Fine 2", values: { nibWidth: 0.9 } }], "yours keeps its name");
  assert.deepEqual(addPresets(once, [other, fine]), once);

  const sketches = new KeptSketches(memoryStorage());

  sketches.add("Mine", "dot(1, 1)");

  const brought = [
    { id: "own-1", name: "Mine", code: "dot(2, 2)", versions: [{ at: 5, code: "dot(0, 0)" }] },
    { id: "own-2", name: "Same", code: "dot(1, 1)", versions: [] },
    { name: "no code" },
  ];

  assert.equal(sketches.bringIn(brought), 1);
  assert.equal(sketches.bringIn(brought), 0);
  assert.deepEqual(sketches.sketches.map(({ id, name, versions }) => [id, name, versions.length]), [["own-1", "Mine", 0], ["own-2", "Mine 2", 1]]);
  assert.equal(new KeptSketches(sketches.storage).sketches.length, 2, "and they are stored");
});

test("a browser without room keeps the sketches it had", () => {
  const sketches = new KeptSketches({
    getItem: () => null,
    setItem() {
      throw new Error("full");
    },
  });

  assert.throws(() => sketches.bringIn([{ id: "a", name: "A", code: "1" }]), /full/);
  assert.deepEqual(sketches.sketches, []);
});

test("amounts are said in words", () => {
  assert.equal(describeAmounts({ drawings: 2, sketches: 1, pens: 3 }), "2 drawings, 1 sketch and 3 pens");
  assert.equal(describeAmounts({ papers: 1 }), "1 paper");
  assert.equal(describeAmounts({}), "");
});
