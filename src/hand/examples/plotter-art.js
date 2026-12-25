/**
 * Drawings worked out by a rule, as people make with pen plotters. The seed changes the drawing itself and not only the hand,
 * so each one is another of its kind. Sizes are in mm from the middle of the sheet.
 */
import { createPenPath } from "../pen-path.js";
import { pathFromCurve } from "./pen-lines.js";

const HALF_WIDTH = 56;
const HALF_HEIGHT = 38;

const FELT = { pen: "felt-tip", nibWidth: 0.55, stub: 0, flex: 0, flow: 0.3, sheen: 0, shimmer: 0, strength: 0.9 };
const DEEP = { ...FELT, inkColor: "#1f5fa8" };
const MIDDLE = { ...FELT, inkColor: "#159a94" };
const WARM = { ...FELT, inkColor: "#f0683c", nibWidth: 0.8 };

/** Smooth noise over the sheet in about [-1, 1], one random value per unit. */
function createField(random) {
  const size = 32;
  const values = Float32Array.from({ length: size * size }, () => random.next() * 2 - 1);
  const at = (x, y) => values[(((y % size) + size) % size) * size + (((x % size) + size) % size)];
  const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);

  return (x, y) => {
    const column = Math.floor(x);
    const row = Math.floor(y);
    const across = ease(x - column);
    const up = ease(y - row);
    const low = at(column, row) + (at(column + 1, row) - at(column, row)) * across;
    const high = at(column, row + 1) + (at(column + 1, row + 1) - at(column, row + 1)) * across;

    return low + (high - low) * up;
  };
}

/** Remembers points by the square they are in, so that looking for near ones stays quick. */
class NearPoints {
  constructor(reach) {
    this.reach = reach;
    this.squares = new Map();
  }

  key(x, y) {
    return Math.floor(x / this.reach) * 4096 + Math.floor(y / this.reach);
  }

  add(point) {
    const key = this.key(point.x, point.y);
    const square = this.squares.get(key);

    if (square) {
      square.push(point);
    } else {
      this.squares.set(key, [point]);
    }
  }

  /** Calls `visit` with each point in the squares around a place, until it returns true. */
  some(x, y, visit) {
    for (let column = -1; column <= 1; column += 1) {
      for (let row = -1; row <= 1; row += 1) {
        const square = this.squares.get(this.key(x + column * this.reach, y + row * this.reach));

        if (square?.some(visit)) {
          return true;
        }
      }
    }

    return false;
  }

  isFree(x, y, distance) {
    return !this.some(x, y, (point) => (point.x - x) ** 2 + (point.y - y) ** 2 < distance * distance);
  }
}

/** Lines that follow a field of directions and keep an even distance, each one starting beside a line that is there already. */
function followField(findAngle, random, { spacing, shortest }) {
  const STEP = 0.6;
  const taken = new NearPoints(spacing);
  const lines = [];
  const isInside = ({ x, y }) => Math.abs(x) <= HALF_WIDTH && Math.abs(y) <= HALF_HEIGHT;

  function trace(start, direction) {
    const points = [];
    let point = start;

    for (let step = 0; step < 260; step += 1) {
      const halfway = findAngle(point.x, point.y);
      const middle = { x: point.x + (Math.cos(halfway) * STEP * direction) / 2, y: point.y + (Math.sin(halfway) * STEP * direction) / 2 };
      const angle = findAngle(middle.x, middle.y);

      point = { x: point.x + Math.cos(angle) * STEP * direction, y: point.y + Math.sin(angle) * STEP * direction };

      // A line that turns back on itself would close into a blot.
      const meetsItself = points.length > 12 && points.some((other, index) => index < points.length - 12 && Math.hypot(other.x - point.x, other.y - point.y) < spacing * 0.6);

      if (!isInside(point) || !taken.isFree(point.x, point.y, spacing * 0.62) || meetsItself) {
        break;
      }

      points.push(point);
    }

    return points;
  }

  function tryFrom(start) {
    if (!isInside(start) || !taken.isFree(start.x, start.y, spacing * 0.96)) {
      return;
    }

    const line = [...trace(start, -1).reverse(), start, ...trace(start, 1)];

    if (line.length * STEP < shortest) {
      return;
    }

    line.forEach((point) => taken.add(point));
    lines.push(line);
  }

  tryFrom({ x: random.between(-20, 20), y: random.between(-15, 15) });

  for (let index = 0; index < lines.length; index += 1) {
    for (let at = 0; at < lines[index].length; at += 4) {
      const { x, y } = lines[index][at];
      const angle = findAngle(x, y) + Math.PI / 2;

      for (const side of [-1, 1]) {
        tryFrom({ x: x + Math.cos(angle) * spacing * side, y: y + Math.sin(angle) * spacing * side });
      }
    }
  }

  return lines;
}

/** Thins the points, as the path between them is smooth anyway. */
function drawThrough(points, options) {
  const kept = points.filter((_, index) => index % 4 === 0 || index === points.length - 1);

  return createPenPath(kept, { detail: 40, ...options });
}

/** Currents in two cool inks, and over them a few warm lines across the stream, which darken where they meet the others. */
export function drawFlowField(random) {
  const bend = createField(random);
  const tint = createField(random);
  const heading = random.between(-0.5, 0.5);
  const findAngle = (x, y) => heading + bend(x / 34 + 9, y / 34 + 9) * 2.3;
  const under = followField(findAngle, random, { spacing: 2.1, shortest: 7 });
  const over = followField((x, y) => findAngle(x, y) + 0.9, random, { spacing: 7.5, shortest: 32 });
  const shades = new Map(under.map((line) => {
    const { x, y } = line[line.length >> 1];

    return [line, tint(x / 30, y / 30) + y / 60];
  }));
  // Each ink gets its share whatever the seed.
  const middle = [...shades.values()].sort((a, b) => a - b)[Math.floor(under.length * 0.45)];
  const isDeep = (line) => shades.get(line) < middle;
  const paths = [];

  // A plotter draws everything with one pen before it takes the next.
  for (const [tool, lines] of [[DEEP, under.filter(isDeep)], [MIDDLE, under.filter((line) => !isDeep(line))], [WARM, over]]) {
    for (const line of lines) {
      paths.push(drawThrough(line, { pressureSeed: paths.length, tool }));
    }
  }

  return paths;
}

/** Two pendulums each way that slowly run down, with a pen between them. One line from start to end. */
export function drawHarmonograph(random) {
  const [across, up] = [[2, 3], [3, 2], [3, 4], [1, 2], [2, 1]][Math.floor(random.next() * 5)];
  const swings = 46;
  const drift = random.between(0.006, 0.014);
  const phases = [random.between(0, Math.PI * 2), random.between(0, Math.PI * 2), random.between(0.6, 2.4)];

  function curve(t) {
    const angle = (t * swings * Math.PI * 2) / Math.max(across, up);
    const swing = Math.exp(-1.55 * t);
    const second = Math.exp(-2.6 * t);

    return {
      x: 34 * Math.sin(across * angle + phases[0]) * swing + 15 * Math.sin((up + drift) * angle + phases[1]) * second,
      y: 27 * Math.sin((up + drift) * angle + phases[2]) * swing + 9 * Math.sin((across - drift) * angle) * second,
    };
  }

  // How far they swing depends on how they were let go, so it is measured, and made to fill the sheet.
  const samples = Array.from({ length: 1500 }, (_, index) => curve(index / 1499));
  const xs = samples.map(({ x }) => x);
  const ys = samples.map(({ y }) => y);
  const [left, right, bottom, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const stretch = { x: 100 / (right - left), y: 74 / (top - bottom) };
  const scale = Math.min(stretch.x, stretch.y);
  // A little more along its short side, but never so much that the curve looks squashed.
  const fit = { x: Math.min(stretch.x, scale * 1.25), y: Math.min(stretch.y, scale * 1.25) };
  const place = (t) => {
    const { x, y } = curve(t);

    return { x: (x - (left + right) / 2) * fit.x, y: (y - (bottom + top) / 2) * fit.y };
  };

  return [pathFromCurve(place, swings * 26, { pressureSeed: 3, detail: 30 })];
}

/** The gap that two folds of the growing line keep. */
const PERSONAL_SPACE = 2.5;
const LONGEST_GAP = 1.2;
/** Well under half the gap, or one fold could step over another. */
const LONGEST_MOVE = 0.3;
const OVAL = { across: 52, up: 37 };

/** Pushes each point away from all that are near and not beside it on the line. The points are kept in squares, as there are thousands. */
function pushApart(xs, ys, count, pushX, pushY) {
  const columns = Math.ceil((OVAL.across * 2) / PERSONAL_SPACE) + 3;
  const rows = Math.ceil((OVAL.up * 2) / PERSONAL_SPACE) + 3;
  const first = new Int32Array(columns * rows).fill(-1);
  const next = new Int32Array(count);
  const squareOf = (x, y) => (Math.floor((y + OVAL.up) / PERSONAL_SPACE) + 1) * columns + Math.floor((x + OVAL.across) / PERSONAL_SPACE) + 1;

  // Each point only looks at those put in before it, so every pair is met once.
  for (let index = 0; index < count; index += 1) {
    const square = squareOf(xs[index], ys[index]);

    for (let row = -columns; row <= columns; row += columns) {
      for (let column = -1; column <= 1; column += 1) {
        for (let other = first[square + row + column]; other >= 0; other = next[other]) {
          const apart = index - other;
          const dx = xs[index] - xs[other];
          const dy = ys[index] - ys[other];
          const squared = dx * dx + dy * dy;

          if (apart <= 2 || apart >= count - 2 || squared >= PERSONAL_SPACE * PERSONAL_SPACE || squared < 1e-9) {
            continue;
          }

          const distance = Math.sqrt(squared);
          const push = (0.16 * (PERSONAL_SPACE - distance)) / distance;

          pushX[index] += dx * push;
          pushY[index] += dy * push;
          pushX[other] -= dx * push;
          pushY[other] -= dy * push;
        }
      }
    }

    next[index] = first[square];
    first[square] = index;
  }
}

/**
 * A closed line that keeps getting longer in little room. Each point stays near its neighbours and pushes the rest away, so the line
 * has to fold, as coral and brains do.
 */
export function drawGrowingLine(random) {
  const MOST_POINTS = 2300;
  const START_POINTS = 90;
  let xs = [];
  let ys = [];

  for (let index = 0; index < START_POINTS; index += 1) {
    const angle = (index / START_POINTS) * Math.PI * 2;
    const radius = 13 + random.normal() * 0.3;

    xs.push(Math.cos(angle) * radius);
    ys.push(Math.sin(angle) * radius);
  }

  for (let round = 0; round < 420; round += 1) {
    const count = xs.length;
    const moveX = new Float64Array(count);
    const moveY = new Float64Array(count);

    pushApart(xs, ys, count, moveX, moveY);

    const movedX = [];
    const movedY = [];

    for (let index = 0; index < count; index += 1) {
      const before = (index + count - 1) % count;
      const after = (index + 1) % count;
      const x = moveX[index] + ((xs[before] + xs[after]) / 2 - xs[index]) * 0.3;
      const y = moveY[index] + ((ys[before] + ys[after]) / 2 - ys[index]) * 0.3;
      const calm = Math.min(1, LONGEST_MOVE / Math.max(Math.hypot(x, y), 1e-6));
      const placeX = xs[index] + x * calm;
      const placeY = ys[index] + y * calm;
      // An oval holds it in.
      const held = Math.min(1, 1 / Math.max(Math.hypot(placeX / OVAL.across, placeY / OVAL.up), 1e-6));

      movedX.push(placeX * held);
      movedY.push(placeY * held);
    }

    xs = [];
    ys = [];

    for (let index = 0; index < count; index += 1) {
      const after = (index + 1) % count;
      const gap = Math.hypot(movedX[after] - movedX[index], movedY[after] - movedY[index]);

      xs.push(movedX[index]);
      ys.push(movedY[index]);

      if (count < MOST_POINTS && (gap > LONGEST_GAP || (gap > 0.45 && random.next() < 0.04))) {
        xs.push((movedX[index] + movedX[after]) / 2);
        ys.push((movedY[index] + movedY[after]) / 2);
      }
    }
  }

  const points = xs.map((x, index) => ({ x, y: ys[index] }));

  return [createPenPath([...points, points[0]], { pressureSeed: 6, detail: 40 })];
}
