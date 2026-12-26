import { WAXES } from "../simulation/crayon.js";
import { LEADS } from "../simulation/pencil.js";
import { drawByHand, HAND_NUMBERS } from "./hand-lines.js";

/**
 * A plot is what a pen plotter is given: a paper size, the pens, and lines in the order they are drawn. An SVG file and a sketch
 * both become one. Places are in mm from the top left of the paper, with y downwards:
 *
 *   { width, height, look: settings, pens: [settings], lines: [{ xs, ys, corners, pen, speed, pressure, rests: [{ index, seconds }] }] }
 *
 * A line drawn by hand also has `times` and `pressures`: when the pen is at each point, in seconds from where it lands, and how hard it
 * presses there.
 */

export const PAPER_SIZES = {
  A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148], A7: [74, 105],
  Letter: [215.9, 279.4], Legal: [215.9, 355.6], Postcard: [101.6, 152.4],
};

/** What a paper of this size is called, whichever way it lies, or null. */
export function findPaperName({ width, height }) {
  const near = (one, other) => Math.abs(one - other) < 0.6;

  return Object.entries(PAPER_SIZES).find(([, [short, long]]) => (near(width, short) && near(height, long)) || (near(width, long) && near(height, short)))?.[0] ?? null;
}

/** Whether two plots would draw the same lines with the same pens. */
export function isSameDrawing(one, other) {
  return one.width === other.width && one.height === other.height && one.lines.length === other.lines.length && JSON.stringify(one.pens) === JSON.stringify(other.pens)
    && one.lines.every((line, index) => {
      const next = other.lines[index];

      return line.pen === next.pen && line.speed === next.speed && line.pressure === next.pressure && line.xs.length === next.xs.length && JSON.stringify(line.rests) === JSON.stringify(next.rests)
        && JSON.stringify(line.pressures) === JSON.stringify(next.pressures)
        && line.xs.every((x, at) => x === next.xs[at] && line.ys[at] === next.ys[at]);
    });
}

const LARGEST_PAPER_MM = 2000;
const MOST_LINES = 60000;
const MOST_POINTS = 3000000;
const MOST_PENS = 64;
const MOST_HANDS = 64;
const LONGEST_REST = 30;
/** A line that turns more than this at one point has a corner there, where the pen has to stop. */
const CORNER = 0.42;
/** Points nearer than this to the last one say nothing new. */
const LEAST_STEP_MM = 0.004;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

function numberOr(value, low, high, otherwise) {
  return typeof value === "number" && Number.isFinite(value) ? clamp(value, low, high) : otherwise;
}

/** What a plot may set on a pen, and between which values. Everything else about a pen comes from its kind. */
const PEN_NUMBERS = {
  nibWidth: [0.1, 12], flow: [0, 1], flex: [0, 2], stub: [0, 1], nibAngle: [-90, 90], tipThickness: [0.1, 1], corners: [-1, 1], sheen: [0, 1], shimmer: [0, 1], strength: [0, 2], opacity: [0, 1], fluorescence: [0, 1],
  feedSpeed: [0.5, 10], pressureFlow: [0, 1.5], skipping: [0, 1], impression: [0, 3], smearing: [0, 1], deepening: [0, 2], dryingTime: [1, 40], recedingAngle: [0, 12], edgeDarkening: [0, 1], dyeSplit: [0, 1],
};
const PEN_COLOURS = ["inkColor", "sheenColor", "thickColor"];
const PENCIL_NUMBERS = { nibWidth: PEN_NUMBERS.nibWidth, impression: PEN_NUMBERS.impression };
const PEN_KINDS = ["fountain-pen", "rollerball", "gel", "felt-tip", "highlighter", "embossing-tool"];
/** These work the ink or graphite that is there already, which only the ink on the page can do. */
const WET_KINDS = ["water", "smudge", "blow", "eraser"];
const WET_NUMBERS = { wetRadius: [1, 20], wetStrength: [0.1, 2] };

export function isWetKind(kind) {
  return WET_KINDS.includes(kind);
}

/** The lines that a machine can draw. `leftOut` says how many it cannot. */
export function keepPenLines(plot) {
  const lines = plot.lines.filter(({ pen }) => !isWetKind(plot.pens[pen].pen));

  return { ...plot, lines, leftOut: plot.lines.length - lines.length };
}

/** What it may say about the paper and the light. The rest is as on the page. */
const LOOK_NUMBERS = {
  paperWeight: [40, 300], seeThrough: [0, 1], absorbency: [0, 1], feathering: [0, 1], wicking: [0, 0.15], whiskers: [0, 0.8], tooth: [0, 1], toothSize: [0.12, 1.2], pressing: [0, 1], mottle: [0, 3], fibreLength: [0.4, 8],
  fibreWidth: [15, 45], fibreAlignment: [0, 1], fibres: [0, 1], strands: [0, 1.5], gloss: [0, 1], softness: [0, 1], laid: [0, 1], scatter: [0, 0.5],
  lightAzimuth: [0, 360], lightElevation: [5, 88], lightSize: [0.03, 1], brightness: [0, 1.6], warmth: [0, 1], fill: [0.05, 1.4], backlight: [0, 1],
};
const LOOK_WORDS = { ruling: ["none", "lines", "dots", "grid"], room: ["plain", "window", "lamp", "studio"] };

function checkSettings(raw, numbers, colours) {
  const settings = {};

  for (const [key, [low, high]] of Object.entries(numbers)) {
    const value = numberOr(raw?.[key], low, high, undefined);

    if (value !== undefined) {
      settings[key] = value;
    }
  }

  for (const key of colours) {
    if (typeof raw?.[key] === "string" && /^#[0-9a-f]{6}$/i.test(raw[key])) {
      settings[key] = raw[key].toLowerCase();
    }
  }

  return settings;
}

function checkPen(raw) {
  if (isWetKind(raw?.pen)) {
    return { pen: raw.pen, ...checkSettings(raw, WET_NUMBERS, []) };
  }

  if (raw?.pen === "pencil") {
    return { pen: "pencil", ...(Object.hasOwn(LEADS, raw.lead) && { lead: raw.lead }), ...checkSettings(raw, PENCIL_NUMBERS, []) };
  }

  if (raw?.pen === "coloured-pencil") {
    return { pen: "coloured-pencil", ...checkSettings(raw, PENCIL_NUMBERS, ["inkColor"]) };
  }

  if (raw?.pen === "crayon") {
    return { pen: "crayon", ...(Object.hasOwn(WAXES, raw.wax) && { wax: raw.wax }), ...checkSettings(raw, { nibWidth: PEN_NUMBERS.nibWidth }, ["inkColor"]) };
  }

  return { pen: PEN_KINDS.includes(raw?.pen) ? raw.pen : "fountain-pen", ...checkSettings(raw, PEN_NUMBERS, PEN_COLOURS) };
}

function checkLook(raw) {
  const words = Object.entries(LOOK_WORDS).filter(([key, known]) => known.includes(raw?.[key])).map(([key]) => [key, raw[key]]);

  return { ...checkSettings(raw, LOOK_NUMBERS, ["paperColor"]), ...Object.fromEntries(words) };
}

/** The part of a step from one point to the next that is on the paper, as shares of it, or null. */
function clipStep(x0, y0, x1, y1, width, height) {
  let from = 0;
  let to = 1;

  for (const [start, change, most] of [[x0, x1 - x0, width], [y0, y1 - y0, height]]) {
    if (change === 0) {
      if (start < 0 || start > most) {
        return null;
      }

      continue;
    }

    const one = -start / change;
    const other = (most - start) / change;

    from = Math.max(from, Math.min(one, other));
    to = Math.min(to, Math.max(one, other));
  }

  return from <= to ? { from, to } : null;
}

/** Cuts a line where it leaves the paper. */
function clipLine({ xs, ys, rests }, width, height) {
  const pieces = [];
  let piece = null;
  const restAt = new Map(rests.map(({ index, seconds }) => [index, seconds]));
  const isInside = (x, y) => x >= 0 && x <= width && y >= 0 && y <= height;

  function put(x, y, seconds) {
    piece ??= { xs: [], ys: [], rests: [] };

    const last = piece.xs.length - 1;

    if (last < 0 || Math.hypot(x - piece.xs[last], y - piece.ys[last]) >= LEAST_STEP_MM) {
      piece.xs.push(x);
      piece.ys.push(y);
    }

    if (seconds) {
      piece.rests.push({ index: piece.xs.length - 1, seconds });
    }
  }

  function finish() {
    if (piece) {
      pieces.push(piece);
      piece = null;
    }
  }

  for (let index = 0; index < xs.length; index += 1) {
    const x = xs[index];
    const y = ys[index];

    if (index > 0) {
      const beforeX = xs[index - 1];
      const beforeY = ys[index - 1];
      const wasInside = isInside(beforeX, beforeY);

      if (!wasInside || !isInside(x, y)) {
        const part = clipStep(beforeX, beforeY, x, y, width, height);

        if (part && !wasInside) {
          finish();
          put(beforeX + (x - beforeX) * part.from, beforeY + (y - beforeY) * part.from);
        }

        if (part && !isInside(x, y)) {
          put(beforeX + (x - beforeX) * part.to, beforeY + (y - beforeY) * part.to);
        }

        if (!isInside(x, y)) {
          finish();
        }
      }
    }

    if (isInside(x, y)) {
      put(x, y, restAt.get(index));
    }
  }

  finish();

  return pieces;
}

function findCorners(xs, ys) {
  const corners = [];

  for (let index = 1; index < xs.length - 1; index += 1) {
    const inX = xs[index] - xs[index - 1];
    const inY = ys[index] - ys[index - 1];
    const outX = xs[index + 1] - xs[index];
    const outY = ys[index + 1] - ys[index];

    if (Math.abs(Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY)) > CORNER) {
      corners.push(index);
    }
  }

  return corners;
}

/** Makes a plot from what a sketch or a file gave. Nothing in it is trusted: numbers are limited, and lines end at the edge of the paper. */
export function checkPlot(raw) {
  const width = numberOr(raw?.width, 5, LARGEST_PAPER_MM, 148);
  const height = numberOr(raw?.height, 5, LARGEST_PAPER_MM, 105);
  const pens = (Array.isArray(raw?.pens) ? raw.pens : []).slice(0, MOST_PENS).map(checkPen);
  const hands = (Array.isArray(raw?.hands) ? raw.hands : []).slice(0, MOST_HANDS).map((hand) => ({ ...checkSettings(hand, HAND_NUMBERS, []), seed: numberOr(hand?.seed, -1e9, 1e9, 1) }));
  const lines = [];
  let points = 0;

  if (pens.length === 0) {
    pens.push(checkPen({}));
  }

  for (const line of Array.isArray(raw?.lines) ? raw.lines : []) {
    const count = Math.min(line?.xs?.length ?? 0, line?.ys?.length ?? 0);

    if (!count) {
      continue;
    }

    points += count;

    if (points > MOST_POINTS || lines.length >= MOST_LINES) {
      throw new Error(`there is too much to draw. A plot can have ${MOST_LINES.toLocaleString("en")} lines and ${MOST_POINTS.toLocaleString("en")} points`);
    }

    const xs = [];
    const ys = [];
    const rests = [];
    const asked = new Map((Array.isArray(line.rests) ? line.rests : []).map((rest) => [rest?.index, numberOr(rest?.seconds, 0, LONGEST_REST, 0)]));

    for (let index = 0; index < count; index += 1) {
      const x = Number(line.xs[index]);
      const y = Number(line.ys[index]);

      if (Number.isFinite(x) && Number.isFinite(y)) {
        xs.push(x);
        ys.push(y);

        if (asked.get(index) > 0) {
          rests.push({ index: xs.length - 1, seconds: asked.get(index) });
        }
      }
    }

    for (const piece of clipLine({ xs, ys, rests }, width, height)) {
      lines.push({
        ...piece,
        corners: findCorners(piece.xs, piece.ys),
        pen: Number.isInteger(line.pen) && line.pen >= 0 && line.pen < pens.length ? line.pen : 0,
        speed: numberOr(line.speed, 1, 500, null),
        pressure: numberOr(line.pressure, 0.05, 1, 0.5),
        ...(hands[line.hand] && { hand: line.hand }),
      });
    }
  }

  return { width, height, look: checkLook(raw?.look), pens, lines: hands.length > 0 ? drawByHand(lines, hands, { width, height }) : lines };
}

export function measureLine({ xs, ys }) {
  let length = 0;

  for (let index = 1; index < xs.length; index += 1) {
    length += Math.hypot(xs[index] - xs[index - 1], ys[index] - ys[index - 1]);
  }

  return length;
}

/** The same line drawn from its other end. */
function turnRound(line) {
  const last = line.xs.length - 1;

  return {
    ...line,
    xs: [...line.xs].reverse(),
    ys: [...line.ys].reverse(),
    corners: line.corners.map((index) => last - index).reverse(),
    rests: line.rests.map(({ index, seconds }) => ({ index: last - index, seconds })).reverse(),
    ...(line.times && { times: line.times.map((time) => line.times[last] - time).reverse(), pressures: [...line.pressures].reverse() }),
  };
}

/**
 * Puts the lines of each pen in an order with less travelling: always on to the nearest end of any line that is left. The ends are
 * kept in squares, and the search goes outwards from the pen, so thousands of lines take a moment. No line moves past water, smudge,
 * blow or the eraser, and those stay as they are, as what they do depends on what is there and which way they go.
 */
export function shortenTravel(plot) {
  const ordered = [];
  let from = { x: 0, y: 0 };
  let waitingLines = [];

  for (const line of plot.lines) {
    if (isWetKind(plot.pens[line.pen].pen)) {
      orderWaiting();
      ordered.push(line);
      from = { x: line.xs.at(-1), y: line.ys.at(-1) };
    } else {
      waitingLines.push(line);
    }
  }

  orderWaiting();

  return { ...plot, lines: ordered };

  function orderWaiting() {
    const present = waitingLines;

    waitingLines = [];

    if (present.length > 0) {
      plot.pens.forEach((_, pen) => orderLines(present.filter((line) => line.pen === pen)));
    }
  }

  function orderLines(lines) {
    const across = Math.max(1, Math.ceil(Math.sqrt(lines.length)));
    const size = Math.max(plot.width, plot.height) / across;
    const squares = new Map();
    const key = (column, row) => column * 100003 + row;
    const waiting = new Set(lines.keys());

    function add(index, x, y, isEnd) {
      const at = key(Math.floor(x / size), Math.floor(y / size));

      if (!squares.has(at)) {
        squares.set(at, []);
      }

      squares.get(at).push({ index, x, y, isEnd });
    }

    lines.forEach(({ xs, ys }, index) => {
      add(index, xs[0], ys[0], false);
      add(index, xs.at(-1), ys.at(-1), true);
    });

    while (waiting.size > 0) {
      const column = Math.floor(from.x / size);
      const row = Math.floor(from.y / size);
      let best = null;
      let bestDistance = Infinity;

      // One ring more after the first find, as a nearer end can be in the next square.
      for (let ring = 0; ring <= across + 1 && (ring - 1) * size <= bestDistance; ring += 1) {
        for (let across = -ring; across <= ring; across += 1) {
          for (let down = -ring; down <= ring; down += Math.abs(across) === ring || ring === 0 ? 1 : ring * 2) {
            const at = key(column + across, row + down);
            const square = squares.get(at);

            if (!square) {
              continue;
            }

            const left = square.filter(({ index }) => waiting.has(index));

            if (left.length < square.length) {
              squares.set(at, left);
            }

            for (const end of left) {
              const distance = Math.hypot(end.x - from.x, end.y - from.y);

              if (distance < bestDistance) {
                best = end;
                bestDistance = distance;
              }
            }
          }
        }
      }

      const line = best.isEnd ? turnRound(lines[best.index]) : lines[best.index];

      waiting.delete(best.index);
      ordered.push(line);
      from = { x: line.xs.at(-1), y: line.ys.at(-1) };
    }
  }
}

/**
 * Puts the paper of a plot in the middle of an area of the sheet, which has y upwards from its own middle. A paper that is too large is
 * drawn smaller, with finer pens to match.
 */
export function placePlot(plot, { left, right, top, bottom }) {
  const scale = Math.min(1, (right - left) / plot.width, (top - bottom) / plot.height);
  const middleX = (left + right) / 2;
  const middleY = (top + bottom) / 2;
  const pens = plot.pens.map((pen) => ({
    ...pen,
    ...(pen.nibWidth && { nibWidth: Math.max(0.12, pen.nibWidth * scale) }),
    ...(pen.wetRadius && { wetRadius: Math.max(0.5, pen.wetRadius * scale) }),
  }));

  return {
    scale,
    pens,
    lines: plot.lines.map((line) => ({
      ...line,
      xs: Float32Array.from(line.xs, (x) => middleX + (x - plot.width / 2) * scale),
      ys: Float32Array.from(line.ys, (y) => middleY - (y - plot.height / 2) * scale),
    })),
  };
}
