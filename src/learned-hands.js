import { findLetterform } from "./letterforms.js";

/**
 * Hands that PenGPT learned from real writing, picked for dotting most of their i's and drawing strokes in a natural
 * order. Letter height is in the model's units and slant in degrees, both from visual-tests/measure-hands.js.
 */
export const LEARNED_HANDS = {
  sam: { height: 0.089, slant: 12.4 },
  "6djta": { height: 0.096, slant: 2.5 },
  "26h2y": { height: 0.094, slant: 29.1 },
  p8m7r: { height: 0.101, slant: 16.7 },
  v9xbz: { height: 0.124, slant: 15.5 },
  j323n: { height: 0.1, slant: 24.7 },
};

/**
 * The model drops or swaps punctuation and symbols, so it writes only the runs of letters and digits between them. It turns
 * accented letters into others, so words with those are built from our own.
 */
const RUN = /[A-Za-z0-9](?:[A-Za-z0-9'-]*[A-Za-z0-9])?/g;
const MOST_LETTERS = 24;
// In letter heights.
const DOT_LENGTH = 0.03;
const MARK_GAP = 0.2;
const MOST_DRIFT = 0.45;

function listWordsOf(text) {
  return text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').split(/\s+/).filter(Boolean);
}

function isMark(character) {
  return !/[\p{L}\p{M}\p{N}]/u.test(character) && findLetterform(character) !== undefined;
}

/** The word as runs for the model to write, each with the marks before it, and the marks at the end. Null if the model cannot write it. */
function splitWord(word) {
  const runs = [];
  let end = 0;

  for (const { 0: letters, index } of word.matchAll(RUN)) {
    runs.push({ before: word.slice(end, index), letters });
    end = index + letters.length;
  }

  const after = word.slice(end);
  const marks = runs.map(({ before }) => before).join("") + after;
  const writable = runs.length > 0 && runs.every(({ letters }) => letters.length <= MOST_LETTERS) && [...marks].every(isMark);

  return writable ? { runs, after } : null;
}

/** Turns the model's points into upright strokes measured in letter heights, starting at x = 0 on the baseline. */
function shapeWord(written, { height, slant }) {
  const lean = Math.tan((slant * Math.PI) / 180);
  const strokes = [];
  let stroke = [];
  let left = Infinity;
  let right = -Infinity;

  for (let index = 0; index < written.length; index += 3) {
    if (written[index + 2] === 1) {
      const y = -written[index + 1] / height;
      const x = written[index] / height - y * lean;

      stroke.push({ x, y });
      left = Math.min(left, x);
      right = Math.max(right, x);
    } else if (stroke.length > 0) {
      strokes.push(stroke);
      stroke = [];
    }
  }

  if (stroke.length > 0) {
    strokes.push(stroke);
  }

  for (const points of strokes) {
    for (const point of points) {
      point.x -= left;
    }

    // A dot is a single point, but a pen path needs somewhere to go.
    if (points.length === 1) {
      points.push({ x: points[0].x + DOT_LENGTH, y: points[0].y - DOT_LENGTH });
    }
  }

  return { strokes, width: right - left };
}

/** How far the last letter sits above or below the line, as the model's words drift. */
function findLastLetterFoot({ strokes, width }) {
  let foot = Infinity;

  for (const stroke of strokes) {
    for (const { x, y } of stroke) {
      if (x > width - 1) {
        foot = Math.min(foot, y);
      }
    }
  }

  // Further off than this it is a tail or a raised stroke, not a letter standing on the line.
  return Math.abs(foot) < MOST_DRIFT ? foot : 0;
}

/** Puts our own marks around and between the runs the model wrote. */
function joinRuns({ runs, after }, shapes) {
  const strokes = [];
  let width = 0;
  let foot = 0;

  function append(part, lift = 0) {
    for (const stroke of part.strokes) {
      strokes.push(stroke.map((point) => ({ ...point, x: point.x + width, y: point.y + lift })));
    }

    width += part.width;
  }

  function appendMarks(marks) {
    if (marks && width > 0) {
      width += MARK_GAP;
    }

    for (const mark of marks) {
      append(findLetterform(mark), foot);
    }
  }

  for (const [index, { before }] of runs.entries()) {
    appendMarks(before);
    append(shapes[index]);
    foot = findLastLetterFoot(shapes[index]);
  }

  appendMarks(after);

  return { strokes, width };
}

/** One entry for each word of the text, or null where our own letters are needed. */
export function shapeWords(text, writtenWords, hand) {
  const shapes = [];
  let next = 0;

  for (const word of listWordsOf(text)) {
    const parts = splitWord(word);

    if (!parts) {
      shapes.push(null);
      continue;
    }

    const written = writtenWords.slice(next, next + parts.runs.length);

    next += parts.runs.length;

    const complete = written.length === parts.runs.length && written.every((points) => points?.length > 0);

    shapes.push(complete ? joinRuns(parts, written.map((points) => shapeWord(points, LEARNED_HANDS[hand]))) : null);
  }

  return shapes;
}

/** What to ask the model for. */
export function listWritableWords(text) {
  const runs = [];

  for (const word of listWordsOf(text)) {
    for (const { letters } of splitWord(word)?.runs ?? []) {
      runs.push(letters);
    }
  }

  return runs;
}

/** Asks the model for words without holding up the page, and remembers the last answer. */
export class LearnedHandwriting {
  constructor(onAnswer) {
    this.onAnswer = onAnswer;
    this.asked = null;
    this.answer = null;
    this.worker = null;
    this.requests = 0;
  }

  /** The shapes of the words, or null while the model is still writing them. */
  find(text, hand) {
    const key = `${hand}:${text}`;

    if (this.asked !== key) {
      this.asked = key;
      this.answer = null;
      this.ask(text, hand);
    }

    return this.answer;
  }

  ask(text, hand) {
    const writable = listWritableWords(text);

    if (writable.length === 0) {
      this.answer = shapeWords(text, [], hand);
      return;
    }

    this.requests += 1;
    const id = this.requests;

    if (!this.worker) {
      this.worker = new Worker(new URL("./pengpt/worker.js", import.meta.url), { type: "module" });
    }

    const finish = (words, problem) => {
      if (id !== this.requests) {
        return;
      }

      if (problem) {
        console.warn(`Writing with our own letters instead: ${problem}`);
      }

      this.answer = shapeWords(text, words, hand);
      this.onAnswer();
    };

    this.worker.onmessage = ({ data }) => {
      if (data.id === id) {
        finish(data.words ?? [], data.problem);
      }
    };
    this.worker.onerror = (event) => finish([], event.message || "the model could not start");
    this.worker.postMessage({ id, text: writable.join(" "), hand });
  }
}
