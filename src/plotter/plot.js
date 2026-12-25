/**
 * A plot is what a pen plotter is given: a paper size, the pens, and lines in the order they are drawn. An SVG file and a sketch
 * both become one. Places are in mm from the top left of the paper, with y downwards:
 *
 *   { width, height, pens: [settings], lines: [{ xs, ys, corners, pen, speed, pressure, rests: [{ index, seconds }] }] }
 */

export const PAPER_SIZES = {
  A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148], A7: [74, 105],
  Letter: [215.9, 279.4], Legal: [215.9, 355.6], Postcard: [101.6, 152.4],
};

const LARGEST_PAPER_MM = 2000;
const MOST_LINES = 60000;
const MOST_POINTS = 3000000;
const MOST_PENS = 64;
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
  nibWidth: [0.1, 12], flow: [0, 1], flex: [0, 2], stub: [0, 1], nibAngle: [-90, 90], sheen: [0, 1], shimmer: [0, 1], strength: [0, 2], opacity: [0, 1], fluorescence: [0, 1],
};
const PEN_COLOURS = ["inkColor", "sheenColor"];
const PEN_KINDS = ["fountain-pen", "rollerball", "gel", "felt-tip", "highlighter", "embossing-tool"];

function checkPen(raw) {
  const pen = { pen: PEN_KINDS.includes(raw?.pen) ? raw.pen : "fountain-pen" };

  for (const [key, [low, high]] of Object.entries(PEN_NUMBERS)) {
    const value = numberOr(raw?.[key], low, high, undefined);

    if (value !== undefined) {
      pen[key] = value;
    }
  }

  for (const key of PEN_COLOURS) {
    if (typeof raw?.[key] === "string" && /^#[0-9a-f]{6}$/i.test(raw[key])) {
      pen[key] = raw[key].toLowerCase();
    }
  }

  return pen;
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
      });
    }
  }

  return { width, height, pens, lines };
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
  };
}

/**
 * Puts the lines of each pen in an order with less travelling: always on to the nearest end of any line that is left. The ends are
 * kept in squares, and the search goes outwards from the pen, so thousands of lines take a moment.
 */
export function shortenTravel(plot) {
  const ordered = [];
  let from = { x: 0, y: 0 };

  plot.pens.forEach((_, pen) => {
    const lines = plot.lines.filter((line) => line.pen === pen);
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
  });

  return { ...plot, lines: ordered };
}

/**
 * Puts the paper of a plot in the middle of an area of the sheet, which has y upwards from its own middle. A paper that is too large is
 * drawn smaller, with finer pens to match.
 */
export function placePlot(plot, { left, right, top, bottom }) {
  const scale = Math.min(1, (right - left) / plot.width, (top - bottom) / plot.height);
  const middleX = (left + right) / 2;
  const middleY = (top + bottom) / 2;
  const pens = plot.pens.map((pen) => (pen.nibWidth ? { ...pen, nibWidth: Math.max(0.12, pen.nibWidth * scale) } : pen));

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
