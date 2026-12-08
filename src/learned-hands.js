/**
 * Hands that PenGPT learned from real writing. Letter height is in its own units and slant in degrees,
 * both from visual-tests/measure-hands.js.
 */
export const LEARNED_HANDS = {
  sam: { height: 0.089, slant: 12.4 },
  f9zyt: { height: 0.104, slant: 18.4 },
  tjwo7: { height: 0.113, slant: 26.6 },
  l8ubx: { height: 0.108, slant: 17.8 },
  v9xbz: { height: 0.124, slant: 15.5 },
  j323n: { height: 0.1, slant: 24.7 },
};

/** Accents, pound signs and ampersands come out as other letters, so those words use our own. */
const WRITABLE = /^[A-Za-z0-9.,;:!?'"()/=+-]+$/;
const MOST_LETTERS = 24;
/** In letter heights. */
const DOT_LENGTH = 0.03;

function straightenQuotes(word) {
  return word.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
}

function listWordsOf(text) {
  return text.split(/\s+/).filter(Boolean);
}

function canWrite(word) {
  return word.length <= MOST_LETTERS && WRITABLE.test(straightenQuotes(word));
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

/** One entry for each word of the text, or null where our own letters are needed. */
export function shapeWords(text, writtenWords, hand) {
  const shapes = [];
  let next = 0;

  for (const word of listWordsOf(text)) {
    let points = null;

    if (canWrite(word)) {
      points = writtenWords[next];
      next += 1;
    }

    shapes.push(points?.length > 0 ? shapeWord(points, LEARNED_HANDS[hand]) : null);
  }

  return shapes;
}

/** What to ask the model for. */
export function listWritableWords(text) {
  return listWordsOf(text).filter(canWrite).map(straightenQuotes);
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
