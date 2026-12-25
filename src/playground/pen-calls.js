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

/** Every pen(…) in the code. `line` and `column` count from 1. `kind` and `color` are there if they are written out. */
export function findPenCalls(code) {
  const blank = blankWords(code);
  const calls = [];

  for (const { index: start, 0: opening } of blank.matchAll(/(?<![\w$.])pen\s*\(/g)) {
    let end = start + opening.length;

    for (let depth = 1; end < blank.length && depth > 0; end += 1) {
      depth += { "(": 1, ")": -1 }[blank[end]] ?? 0;
    }

    const lineStart = code.lastIndexOf("\n", start - 1) + 1;
    const call = { start, end, line: code.slice(0, start).split("\n").length, column: start - lineStart + 1 };

    calls.push({
      ...call,
      kind: findText(code, call, /^pen\s*\(\s*(["'`])([\w -]*)\1/),
      color: findText(code, call, /\bcolor\s*:\s*(["'`])([^"'`\\$]*)\1/),
    });
  }

  return calls;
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
