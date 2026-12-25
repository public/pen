import { findNibReach, outlineFootprint } from "../../simulation/pen-contact.js";

/*
   The shape a nib leaves on the paper as it moves: its footprint, swept along the line. Between two places that
   is the hull around the footprint at both, so a line is a row of hulls, in one path that fills their union.
   A tip is a footprint in CSS px, with its angle turned over because y goes down here.
*/

/** How far the swept shape may be from the true one, in CSS px. */
const TOLERANCE = 0.12;
/** The most points of a line that one hull spans. */
const LONGEST_SPAN = 64;
const LARGE_NIB = 20;

const round = (x) => (Math.round(x * 100) / 100).toString();

/** A footprint in mm as a tip in CSS px. */
export function scaleTip({ across, along, angle, corners }, pixelsPerMillimetre) {
  return { across: across * pixelsPerMillimetre, along: along * pixelsPerMillimetre, angle: -angle, corners };
}

/** The tip between two others. */
export function mixTips(from, to, share) {
  const mix = (key) => from[key] + (to[key] - from[key]) * share;

  return { across: mix("across"), along: mix("along"), angle: mix("angle"), corners: mix("corners") };
}

function outlineAt({ x, y, tip }, { scale, grow, least }) {
  const across = Math.max(tip.across * scale, least) + grow, along = Math.max(tip.along * scale, least) + grow;

  return outlineFootprint({ ...tip, across, along }, Math.max(across, along) > LARGE_NIB ? 72 : 32).map((corner) => ({ x: x + corner.x, y: y + corner.y }));
}

/** The convex hull of these points, always the same way round. */
function wrap(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (ordered) => {
    const kept = [];

    for (const point of ordered) {
      while (kept.length > 1) {
        const a = kept.at(-2), b = kept.at(-1);

        if ((b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x) > 1e-6) {
          break;
        }

        kept.pop();
      }

      kept.push(point);
    }

    return kept.slice(0, -1);
  };

  return [...half(sorted), ...half(sorted.reverse())];
}

/** Whether one hull from `from` to `to` is as good as one for each point between them. */
function isPlain(line, from, to, scales) {
  const a = line[from], b = line[to], dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy) || 1;
  const reach = findNibReach(b.tip);

  if (Math.abs(b.tip.across * scales[to] - a.tip.across * scales[from]) > TOLERANCE * 2
    || Math.abs(b.tip.along * scales[to] - a.tip.along * scales[from]) > TOLERANCE * 2
    || Math.abs(b.tip.angle - a.tip.angle) * reach > TOLERANCE * 4) {
    return false;
  }

  for (let index = from + 1; index < to; index += 1) {
    const px = line[index].x - a.x, py = line[index].y - a.y, ahead = (px * dx + py * dy) / length;

    if (Math.abs(px * dy - py * dx) / length > TOLERANCE || ahead < -TOLERANCE || ahead > length + TOLERANCE) {
      return false;
    }
  }

  return true;
}

/** Points of a line that are swept together for good once the pen is past them. */
const SETTLED_PIECE = 24;

/** The same swept shape while the line grows, so that each frame only sweeps the newest piece. The line may also get shorter again. */
export class GrowingSweep {
  constructor(options) {
    this.options = options;
    this.restart();
  }

  restart() {
    this.settled = "";
    this.from = 0;
  }

  /** Path data for the piece that stays, and for the newest one, whose last point still moves. */
  reach(line) {
    const last = line.length - 1, options = { ...this.options, scales: line.map(() => 1) };

    if (last <= this.from) {
      this.restart();
    }

    while (last - 1 - this.from >= SETTLED_PIECE) {
      this.settled += sweepNib(line, this.from, this.from + SETTLED_PIECE, options);
      this.from += SETTLED_PIECE;
    }

    return { settled: this.settled, newest: sweepNib(line, this.from, last, options) };
  }
}

/**
 * Path data for the nib swept over points `from` to `to` of a line whose points have tips. `scales` thins the tip at each
 * point, `grow` widens it all round, and no side gets thinner than `least`, all in CSS px.
 */
export function sweepNib(line, from, to, { scales, grow = 0, least = 0 }) {
  const outline = (index) => outlineAt(line[index], { scale: scales[index], grow, least });
  const pathOf = (points) => `M${points.map(({ x, y }) => `${round(x)} ${round(y)}`).join("L")}Z`;
  let before = outline(from);

  if (to <= from) {
    return pathOf(wrap(before));
  }

  let d = "";

  for (let start = from; start < to;) {
    let end = start + 1;

    while (end < to && end - start < LONGEST_SPAN && isPlain(line, start, end + 1, scales)) {
      end += 1;
    }

    const after = outline(end);

    d += pathOf(wrap([...before, ...after]));
    before = after;
    start = end;
  }

  return d;
}
