/**
 * Remembers where drawn lines were meant to go and where they went. Someone drawing looks at the ink on the page, so a line that should
 * meet an earlier one is aimed at where that one really is.
 */
const REMEMBERED_EVERY_MM = 0.5;
// How far away a line still guides the pen, and how close it must be to decide alone. Chosen by eye: no measurements found.
const SEEN_WITHIN_MM = 6;
const TOUCHING_MM = 0.4;
// Guidance changes smoothly along a line, or a line passing between two others would jump from one to the next.
const SMOOTHED_OVER_MM = 1.5;

function cellOf(x, y) {
  return `${Math.floor(x / SEEN_WITHIN_MM)},${Math.floor(y / SEEN_WITHIN_MM)}`;
}

export class DrawnLines {
  constructor() {
    this.cells = new Map();
  }

  /** `meant` and `drawn` are the same moments of one line, each with xs and ys. */
  remember(meant, drawn) {
    let lastX = Infinity;
    let lastY = Infinity;

    for (let index = 0; index < meant.xs.length; index += 1) {
      const x = meant.xs[index];
      const y = meant.ys[index];
      const isEnd = index === meant.xs.length - 1;

      if (!isEnd && Math.hypot(x - lastX, y - lastY) < REMEMBERED_EVERY_MM) {
        continue;
      }

      const cell = cellOf(x, y);

      if (!this.cells.has(cell)) {
        this.cells.set(cell, []);
      }

      this.cells.get(cell).push({ x, y, missX: drawn.xs[index] - x, missY: drawn.ys[index] - y });
      lastX = x;
      lastY = y;
    }
  }

  /** How far the ink near a point is from where it should be. Nearer ink counts for more, and far from any ink there is nothing to go by. */
  missNear(x, y) {
    let missX = 0;
    let missY = 0;
    let total = 1 / (SEEN_WITHIN_MM * SEEN_WITHIN_MM);

    for (const stepX of [-SEEN_WITHIN_MM, 0, SEEN_WITHIN_MM]) {
      for (const stepY of [-SEEN_WITHIN_MM, 0, SEEN_WITHIN_MM]) {
        for (const place of this.cells.get(cellOf(x + stepX, y + stepY)) ?? []) {
          const squared = (place.x - x) ** 2 + (place.y - y) ** 2;
          const fade = Math.max(0, 1 - squared / (SEEN_WITHIN_MM * SEEN_WITHIN_MM));
          const weight = (fade / (squared + TOUCHING_MM * TOUCHING_MM)) ** 2;

          missX += place.missX * weight;
          missY += place.missY * weight;
          total += weight;
        }
      }
    }

    return { x: missX / total, y: missY / total };
  }

  /** The same path, moved to suit the ink already there. */
  aimAtInk(path) {
    if (this.cells.size === 0) {
      return path;
    }

    const count = path.xs.length;
    const spacing = path.length / Math.max(1, count - 1);
    const step = Math.max(1, Math.round(REMEMBERED_EVERY_MM / Math.max(spacing, 1e-4)));
    const places = [];

    for (let index = 0; index < count - 1; index += step) {
      places.push({ index, ...this.missNear(path.xs[index], path.ys[index]) });
    }

    places.push({ index: count - 1, ...this.missNear(path.xs[count - 1], path.ys[count - 1]) });

    const moves = smoothAlong(places, Math.round(SMOOTHED_OVER_MM / REMEMBERED_EVERY_MM));
    const xs = new Float32Array(count);
    const ys = new Float32Array(count);
    let cursor = 0;

    for (let index = 0; index < count; index += 1) {
      while (cursor < moves.length - 2 && moves[cursor + 1].index <= index) {
        cursor += 1;
      }

      const from = moves[cursor];
      const to = moves[Math.min(moves.length - 1, cursor + 1)];
      const share = to.index > from.index ? (index - from.index) / (to.index - from.index) : 0;

      xs[index] = path.xs[index] + from.x + (to.x - from.x) * share;
      ys[index] = path.ys[index] + from.y + (to.y - from.y) * share;
    }

    return { ...path, xs, ys };
  }
}

/** The window narrows towards the ends, so that they stay on the lines they should meet. */
function smoothAlong(places, reach) {
  const smoothed = [];

  for (const [index, place] of places.entries()) {
    const near = Math.min(reach, index, places.length - 1 - index);
    let x = 0;
    let y = 0;

    for (let offset = -near; offset <= near; offset += 1) {
      x += places[index + offset].x;
      y += places[index + offset].y;
    }

    smoothed.push({ index: place.index, x: x / (near * 2 + 1), y: y / (near * 2 + 1) });
  }

  return smoothed;
}
