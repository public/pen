/** Finds where a sketch takes up its pens, so that a click there can show the pen and change it. */

/** The same code with its comments and strings blanked out, so that brackets and names in them do not count. */
function blankWords(code) {
  return code.replace(/\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|`(?:[^`\\]|\\.)*`?/g, (text) => text.replace(/[^\n]/g, " "));
}

function findText(code, call, pattern) {
  const match = pattern.exec(code.slice(call.start, call.end));

  if (!match) {
    return null;
  }

  // The text between its quotes.
  const start = call.start + match.index + match[0].length - match[2].length - 1;

  return { start, end: start + match[2].length, text: match[2] };
}

/** Every call of this word in the code. `line` and `column` count from 1, and `opening` is where what it is given starts. */
export function findCalls(code, word) {
  const blank = blankWords(code);
  const calls = [];

  for (const { index: start, 0: opening } of blank.matchAll(new RegExp(`(?<![\\w$.])${word}\\s*\\(`, "g"))) {
    let end = start + opening.length;

    for (let depth = 1; end < blank.length && depth > 0; end += 1) {
      depth += { "(": 1, ")": -1 }[blank[end]] ?? 0;
    }

    const lineStart = code.lastIndexOf("\n", start - 1) + 1;

    calls.push({ start, end, opening: start + opening.length, text: code.slice(start, end), line: code.slice(0, start).split("\n").length, column: start - lineStart + 1 });
  }

  return calls;
}

/** The innermost one, should one be inside the brackets of another. */
export function findCallAt(code, word, at) {
  return findCalls(code, word).filter(({ start, end }) => at >= start && at <= end).at(-1) ?? null;
}

/** Every pen(…) in the code. `kind` and `color` are there if they are written out. */
export function findPenCalls(code) {
  return findCalls(code, "pen").map((call) => ({
    ...call,
    kind: findText(code, call, /^pen\s*\(\s*(["'`])([\w -]*)\1/),
    color: findText(code, call, /\bcolor\s*:\s*(["'`])([^"'`\\$]*)\1/),
  }));
}

/** The seed(…) here. `text` is what is between its brackets. */
export function findSeedCallAt(code, at) {
  const call = findCallAt(code, "seed", at);

  return call ? { ...call, text: code.slice(call.opening, call.end - 1) } : null;
}

/** What to put where for this seed(…) to have another number. */
export function reseed({ opening, end }, number) {
  return { start: opening, end: end - 1, text: String(number) };
}

/** The same sketch from another seed, if it sets one. */
export function withSeed(code, number) {
  const [first] = findCalls(code, "seed");

  if (!first) {
    return code;
  }

  const { start, end, text } = reseed(first, number);

  return code.slice(0, start) + text + code.slice(end);
}

export function findPenCallAt(code, at) {
  // The innermost one, should a pen be made inside the options of another.
  return findPenCalls(code).filter(({ start, end }) => at >= start && at <= end).at(-1) ?? null;
}

/** Which of the pens in a run were taken up by this call. A loop can take up many. */
export function listPensOf(call, taken) {
  const onLine = taken.filter(({ line }) => line === call.line);
  const exact = onLine.filter(({ column }) => column === call.column);

  return [...new Set((exact.length > 0 ? exact : onLine).map(({ pen }) => pen))];
}

const KIND_WORDS = { "fountain-pen": "fountain", "embossing-tool": "embossing" };
const MOST_COLUMNS = 80;

/** What a kind of pen is called in a sketch. */
export function wordOfKind(id) {
  return KIND_WORDS[id] ?? id;
}

/** The options of a pen in a sketch, and the setting each stands for. The same as in sketch-language.js, which has to stand alone. */
export const PEN_WORDS = {
  color: "inkColor", colour: "inkColor", width: "nibWidth", flow: "flow", flex: "flex", stub: "stub", angle: "nibAngle", sheen: "sheen", sheenColor: "sheenColor", shimmer: "shimmer", strength: "strength", opacity: "opacity",
  glow: "fluorescence", feedSpeed: "feedSpeed", pressureFlow: "pressureFlow", skipping: "skipping", impression: "impression", smearing: "smearing", thickness: "tipThickness", corners: "corners", deepening: "deepening", thickColor: "thickColor", dryingTime: "dryingTime", recedingAngle: "recedingAngle", edgeDarkening: "edgeDarkening", dyeSplit: "dyeSplit", lead: "lead", wax: "wax",
};

/** The same for pen("water"), pen("smudge"), pen("blow") and pen("eraser"). */
export const WET_WORDS = { radius: "wetRadius", strength: "wetStrength" };

/** The same for paper(…) and light(…). */
export const PAPER_WORDS = {
  color: "paperColor", colour: "paperColor", ruling: "ruling", weight: "paperWeight", seeThrough: "seeThrough", absorbency: "absorbency", feathering: "feathering", wicking: "wicking", whiskers: "whiskers", roughness: "tooth", grain: "toothSize", pressing: "pressing", mottle: "mottle", fibreLength: "fibreLength", fibreWidth: "fibreWidth", fibreAlignment: "fibreAlignment", fibres: "fibres", strands: "strands", gloss: "gloss", softness: "softness", laid: "laid", scatter: "scatter",
};
export const LIGHT_WORDS = { direction: "lightAzimuth", height: "lightElevation", size: "lightSize", room: "room", brightness: "brightness", warmth: "warmth", fill: "fill", backlight: "backlight" };

/** Splits at the commas that are not inside brackets. Each part is without the space and comments around it. */
function splitParts(code, blank, from, to) {
  const parts = [];
  let depth = 0;
  let start = from;

  for (let at = from; at <= to; at += 1) {
    depth += { "(": 1, "[": 1, "{": 1, ")": -1, "]": -1, "}": -1 }[at < to ? blank[at] : ""] ?? 0;

    if (at === to || (depth === 0 && blank[at] === ",")) {
      // Strings are blank too, but count. Comments do not.
      const text = code.slice(start, at).replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (found) => (found.startsWith("/") ? " ".repeat(found.length) : found));

      if (text.trim()) {
        const first = start + text.search(/\S/);

        parts.push({ start: first, end: start + text.trimEnd().length });
      }

      start = at + 1;
    }
  }

  return parts.map((part) => ({ ...part, text: code.slice(part.start, part.end) }));
}

function readGiven(text) {
  const blank = blankWords(text);

  return splitParts(text, blank, blank.indexOf("(") + 1, text.length - 1);
}

const isList = (part) => Boolean(part?.text.startsWith("{") && part.text.endsWith("}"));

function readList(text, list) {
  return splitParts(text, blankWords(text), list.start + 1, list.end - 1).map((part) => {
    const [, , word = null, rest = ""] = /^(["']?)([\w$]+)\1\s*(?::([\s\S]*))?$/.exec(part.text) ?? [];

    return { ...part, word, isPlain: /^\s*(?:-?[\d.]+|"[^"]*"|'[^']*')\s*$/.test(rest) };
  });
}

/** What a pen(…) is given. `list` is where the options are written out, or null, and `other` is what stands there instead. */
export function readPenOptions(text) {
  const [kind = null, second = null] = readGiven(text);

  return isList(second) ? { kind, options: readList(text, second), list: second, other: null } : { kind, options: [], list: null, other: second };
}

/** What a paper(…) or a light(…) is given. `before` are the parts that are not options, such as the size of a paper. */
export function readLookOptions(text) {
  const parts = readGiven(text);
  const list = parts.findLast(isList) ?? null;

  return { before: parts.filter((part) => part !== list), options: list ? readList(text, list) : [], list };
}

function writeValue(value) {
  return typeof value === "number" ? String(Number(value.toFixed(3))) : JSON.stringify(value);
}

function writeOptions(values, words) {
  return Object.entries(values).map(([key, value]) => `${Object.keys(words).find((word) => words[word] === key)}: ${writeValue(value)}`);
}

/** What to change where in a list of options for these values to be in it. The rest of it stays as it was written. */
function editList(text, { list, options }, values, words) {
  const edits = [];
  const missing = {};
  const last = options.at(-1);
  const lastSpread = options.findLastIndex(({ word }) => word === null);

  for (const [key, value] of Object.entries(values)) {
    const index = options.findLastIndex(({ word }) => word !== null && words[word] === key);

    // One before a ...spread might be overruled by it.
    if (index > lastSpread) {
      edits.push({ ...options[index], text: `${options[index].word}: ${writeValue(value)}` });
    } else {
      missing[key] = value;
    }
  }

  const added = writeOptions(missing, words);

  if (added.length > 0 && !last) {
    edits.push({ ...list, text: `{ ${added.join(", ")} }` });
  } else if (added.length > 0) {
    const lineStart = text.lastIndexOf("\n", last.start) + 1;
    const isTall = text.slice(list.start, list.end).includes("\n");
    const between = isTall ? `,\n${/^\s*/.exec(text.slice(lineStart))[0]}` : ", ";

    // On its own rather than in the edit of the last option, which may be there too.
    edits.push({ start: last.end, end: last.end, text: added.map((option) => between + option).join("") });
  }

  return edits;
}

function applyEdits(text, edits) {
  let written = text;

  for (const edit of edits.sort((one, other) => other.start - one.start || other.end - one.end)) {
    written = written.slice(0, edit.start) + edit.text + written.slice(edit.end);
  }

  return written;
}

/**
 * Puts settings into the pen(…) that starts here, and leaves the rest as it was written. `values` go by the names of the settings.
 * Gives the new text of the call, and where it goes.
 */
export function rewritePenCall(code, start, { kind = null, values = {} }) {
  const call = findPenCalls(code).find((other) => other.start === start);

  if (!call) {
    return null;
  }

  const { text } = call;
  const read = readPenOptions(text);
  const words = Object.values(WET_WORDS).some((key) => key in values) ? WET_WORDS : PEN_WORDS;
  const added = writeOptions(values, words);
  const kindText = kind ? JSON.stringify(wordOfKind(kind)) : null;
  const edits = [];

  if (read.kind && kindText) {
    edits.push({ ...read.kind, text: kindText });
  } else if (!read.kind && (kindText || added.length > 0)) {
    edits.push({ start: text.length - 1, end: text.length - 1, text: `${kindText ?? '"fountain"'}${added.length > 0 ? `, { ${added.join(", ")} }` : ""}` });
  }

  if (read.list) {
    edits.push(...editList(text, read, values, words));
  } else if (read.kind && added.length > 0) {
    edits.push(read.other ? { ...read.other, text: `{ ...${read.other.text}, ${added.join(", ")} }` } : { start: read.kind.end, end: read.kind.end, text: `, { ${added.join(", ")} }` });
  }

  return { start: call.start, end: call.end, text: wrapCall(code, call, applyEdits(text, edits)) };
}

function writeSize({ name, isUpright, width, height }) {
  if (name) {
    return isUpright ? `${JSON.stringify(name)}, "portrait"` : JSON.stringify(name);
  }

  return `${writeValue(width)}, ${writeValue(height)}`;
}

/** The same for the paper(…) or light(…) that starts here. `size` is for a paper: `{ name, isUpright }` or `{ width, height }`. */
export function rewriteLook(code, word, start, { size = null, values = {} }) {
  const call = findCalls(code, word).find((other) => other.start === start);

  if (!call) {
    return null;
  }

  let { text } = call;

  if (size) {
    const { before, list } = readLookOptions(text);
    const [first, second] = before;
    // paper("A5", look) has a second part that is not about its size.
    const isNamed = /^["'`]/.test(first?.text ?? "");
    const last = second && (!isNamed || /^["'`]/.test(second.text)) ? second : first;
    const at = call.opening - call.start;
    const edit = first ? { start: first.start, end: last.end, text: writeSize(size) } : { start: at, end: at, text: writeSize(size) + (list ? ", " : "") };

    text = applyEdits(text, [edit]);
  }

  const read = readLookOptions(text);
  const added = writeOptions(values, word === "paper" ? PAPER_WORDS : LIGHT_WORDS);

  if (read.list) {
    text = applyEdits(text, editList(text, read, values, word === "paper" ? PAPER_WORDS : LIGHT_WORDS));
  } else if (added.length > 0) {
    const last = read.before.at(-1);
    const at = last?.end ?? call.opening - call.start;
    // light(look) takes only one.
    const edit = last && word === "light" ? { ...last, text: `{ ...${last.text}, ${added.join(", ")} }` } : { start: at, end: at, text: `${last ? ", " : ""}{ ${added.join(", ")} }` };

    text = applyEdits(text, [edit]);
  }

  return { start: call.start, end: call.end, text: wrapCall(code, call, text) };
}

/** Puts each option on a line of its own if the call is too wide otherwise. */
function wrapCall(code, call, text) {
  const lineStart = code.lastIndexOf("\n", call.start - 1) + 1;
  const after = /^[^\n]*/.exec(code.slice(call.end))[0];
  const { list, options } = readLookOptions(text);

  if (!list || text.includes("\n") || /\/\*/.test(text) || call.start - lineStart + text.length + after.length <= MOST_COLUMNS) {
    return text;
  }

  const indent = /^\s*/.exec(code.slice(lineStart))[0];

  return `${text.slice(0, list.start)}{\n${options.map((option) => `${indent}  ${option.text},\n`).join("")}${indent}}${text.slice(list.end)}`;
}
