/**
 * All that you made, in one file: drawings with their ink, sketches with their versions, and your own pens and papers.
 * It starts with a word and the length of a table of contents. Then come that table and the parts it counts, each squeezed
 * or as it is in the browser. Reading it only ever adds to what is there.
 */
import { pack, unpack } from "./packing.js";

const START = "PENFILE1";
const LENGTH_BYTES = 4;
const LONGEST_NAME = 40;
const NOT_OURS = "that is not a file that Pen exported";
const NOT_WHOLE = "the file is damaged or not complete";

function through(blob, stream) {
  return new Response(blob.stream().pipeThrough(stream)).blob();
}

function squeezeJson(value) {
  return through(new Blob([JSON.stringify(value)]), new CompressionStream("gzip"));
}

async function readJson(blob) {
  try {
    return JSON.parse(await (await through(blob, new DecompressionStream("gzip"))).text());
  } catch {
    throw new Error(NOT_WHOLE);
  }
}

/** `drawings` are records as the Drawings screen keeps them. */
export async function writeEverything({ drawings, sketches, pens, papers }) {
  const parts = [];
  const addPart = (part) => parts.push(part instanceof Blob ? part : new Blob([part])) - 1;
  const contents = [];

  for (const { id, ...record } of drawings) {
    contents.push(addPart(await squeezeJson(pack(record, addPart))));
  }

  const others = addPart(await squeezeJson({ sketches, pens, papers }));
  const table = await squeezeJson({ madeAt: Date.now(), drawings: contents, others, sizes: parts.map(({ size }) => size) });
  const length = new DataView(new ArrayBuffer(LENGTH_BYTES));

  length.setUint32(0, table.size);

  return new Blob([START, length, table, ...parts], { type: "application/octet-stream" });
}

export async function readEverything(file) {
  const head = START.length + LENGTH_BYTES;

  if (await file.slice(0, START.length).text() !== START) {
    throw new Error(NOT_OURS);
  }

  if (file.size < head) {
    throw new Error(NOT_WHOLE);
  }

  const tableEnd = head + new DataView(await file.slice(START.length, head).arrayBuffer()).getUint32(0);
  const { drawings, others, sizes } = await readJson(file.slice(head, tableEnd));
  const starts = [];
  let end = tableEnd;

  for (const size of sizes) {
    starts.push(end);
    end += size;
  }

  // Checked before anything is added, so that half a file adds nothing.
  if (end !== file.size) {
    throw new Error(NOT_WHOLE);
  }

  const readPart = (index, type = "") => file.slice(starts[index], starts[index] + sizes[index], type);
  const records = [];

  for (const index of drawings) {
    const record = await unpack(await readJson(readPart(index)), readPart);

    if (!record?.drawing || !(record.savedAt instanceof Date)) {
      throw new Error(NOT_WHOLE);
    }

    records.push(record);
  }

  const { sketches = [], pens = [], papers = [] } = await readJson(readPart(others));

  return { drawings: records, sketches, pens, papers };
}

/** Which of these drawings are not here yet. A drawing gets a new time whenever it is kept, so time and name tell. */
export function findNewDrawings(here, brought) {
  const nameOf = ({ savedAt, name }) => `${savedAt.getTime()} ${name}`;
  const known = new Set(here.map(nameOf));

  return brought.filter((record) => !known.has(nameOf(record)));
}

/** Adds pens or papers to those that are here. One that differs from yours of the same name gets a number. */
export function addPresets(here, brought) {
  const presets = [...here];
  const isSame = (one, other) => {
    const keys = new Set([...Object.keys(one.values), ...Object.keys(other.values)]);

    return [...keys].every((key) => one.values[key] === other.values[key]);
  };

  for (const { name, values } of brought) {
    const wasNamed = (preset) => preset.name === name || (preset.name.startsWith(name.slice(0, LONGEST_NAME - 4)) && / \d+$/.test(preset.name));

    if (presets.some((preset) => wasNamed(preset) && isSame(preset, { values }))) {
      continue;
    }

    let free = name;

    for (let count = 2; presets.some((preset) => preset.name === free); count += 1) {
      free = `${name.slice(0, LONGEST_NAME - 4)} ${count}`;
    }

    presets.push({ name: free, values });
  }

  return presets;
}

/** "2 drawings, 1 sketch and 3 pens", or nothing. */
export function describeAmounts({ drawings = 0, sketches = 0, pens = 0, papers = 0 }) {
  const words = [[drawings, "drawing", "drawings"], [sketches, "sketch", "sketches"], [pens, "pen", "pens"], [papers, "paper", "papers"]]
    .filter(([count]) => count > 0)
    .map(([count, one, many]) => `${count} ${count === 1 ? one : many}`);

  return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0] ?? "";
}
