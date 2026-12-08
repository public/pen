import { pressWith, SAMPLES_PER_SECOND } from "../hand/pen-motion.js";
import { pressLikeCopybook } from "./copybook-pressure.js";
import { fairLine, measureLength, measureSize } from "./fair-line.js";

/** How far the ink may stray from what was drawn, as a share of its size. */
const LEEWAY = 0.04;
const DOT_MM = 0.6;
const DOT_SECONDS = 0.08;

// Writes small letters at about 70 mm/s, and sweeps faster through large ones, slower round tight bends.
const PACE = 45;
const PACE_PER_MM = 3.5;
const FASTEST_PACE = 220;
const SLOWEST_SHARE = 0.35;
const EASED_SHARE = 0.25;

/** Places for the pen along a line, each with the seconds it takes to get there. */
function planTiming(points, size) {
  const pace = Math.min(FASTEST_PACE, PACE + PACE_PER_MM * size);
  const length = measureLength(points);
  let travelled = 0;

  return points.map((point, index) => {
    if (index === 0) {
      return { ...point, seconds: 0 };
    }

    const before = points[index - 1];
    const after = points[Math.min(points.length - 1, index + 1)];
    const step = Math.hypot(point.x - before.x, point.y - before.y);
    const turn = Math.abs(
      Math.atan2(
        (point.x - before.x) * (after.y - point.y) - (point.y - before.y) * (after.x - point.x),
        (point.x - before.x) * (after.x - point.x) + (point.y - before.y) * (after.y - point.y),
      ),
    );

    travelled += step;

    // Hands slow with the cube root of how tightly a line bends.
    const bend = Math.min(1, Math.cbrt(step / Math.max(turn, 1e-6) / (size * 0.5)));
    const nearEnd = Math.min(travelled, length - travelled + step) / (size * EASED_SHARE);
    const speed = pace * Math.max(SLOWEST_SHARE, Math.min(bend, Math.sqrt(nearEnd)));

    return { ...point, seconds: step / speed };
  });
}

function readShare(values, share) {
  const place = share * (values.length - 1);
  const index = Math.min(values.length - 1, Math.floor(place));

  return values[index] + (values[Math.min(values.length - 1, index + 1)] - values[index]) * (place - index);
}

/** A dot is where it was put, held still for a moment. */
function planDot(point, pressure) {
  return [{ ...point, pressure, seconds: 0 }, { ...point, pressure, seconds: DOT_SECONDS }];
}

/**
 * Waits for the end of each line you draw, then writes it as a calligrapher might have meant it: smooth, and pressed as copybooks taught.
 * Lines wait their turn, so you can draw the next while the last is being written.
 */
export class CalligraphyPen {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.pressure = 0;
    /** The line being drawn, or null. */
    this.drawn = null;
    /** Lines still to be written, the first perhaps partly. */
    this.waiting = [];
  }

  get isWriting() {
    return this.waiting.length > 0;
  }

  begin(point, stylusPressure) {
    this.drawn = { points: [point], pressures: [stylusPressure] };
  }

  follow(point, stylusPressure) {
    const { points, pressures } = this.drawn;
    const last = points.at(-1);

    if (point.x !== last.x || point.y !== last.y) {
      points.push(point);
      pressures.push(stylusPressure);
    }
  }

  forget() {
    this.drawn = null;
  }

  /** `line` is handed back with each step, to say which line it belongs to. Returns where the pen will go. */
  finish(settings, line) {
    const { points, pressures } = this.drawn;
    const usual = pressWith(settings, 0);
    const hasStylus = pressures[0] !== null;

    this.drawn = null;

    if (measureLength(points) < DOT_MM) {
      this.waiting.push({ line, places: planDot(points[0], hasStylus ? Math.max(...pressures) : usual), next: 1, share: 0 });

      return [points[0]];
    }

    const faired = fairLine(points, LEEWAY);
    const lastIndex = faired.points.length - 1;
    const pressed = hasStylus ? faired.points.map((_, index) => readShare(pressures, index / lastIndex)) : pressLikeCopybook(faired.points, faired.corners, settings);
    const places = planTiming(faired.points, measureSize(points)).map((place, index) => ({ ...place, pressure: pressed[index] }));

    this.waiting.push({ line, places, next: 1, share: 0 });

    return faired.points;
  }

  /** Calls `onStep` with the line, where each short step began and how long it took. The pen is then at its end. */
  move(seconds, onStep) {
    // Catches up when lines are drawn faster than they can be written.
    const hurry = Math.max(1, this.waiting.length - 1);
    let left = seconds * hurry;

    while (left > 1e-9 && this.waiting.length > 0) {
      left -= this.step(Math.min(left, hurry / SAMPLES_PER_SECOND), hurry, onStep);
    }
  }

  step(most, hurry, onStep) {
    const current = this.waiting[0];
    const from = current.places[current.next - 1];
    const to = current.places[current.next];
    const start = { x: from.x + (to.x - from.x) * current.share, y: from.y + (to.y - from.y) * current.share };
    const left = to.seconds * (1 - current.share);
    const span = Math.min(most, left);

    current.share = span >= left ? 1 : current.share + span / to.seconds;
    this.x = from.x + (to.x - from.x) * current.share;
    this.y = from.y + (to.y - from.y) * current.share;
    this.pressure = from.pressure + (to.pressure - from.pressure) * current.share;

    onStep(current.line, start, span / hurry);

    if (current.share === 1) {
      current.next += 1;
      current.share = 0;

      if (current.next === current.places.length) {
        this.waiting.shift();
      }
    }

    return span;
  }

  writeAll(onStep) {
    while (this.waiting.length > 0) {
      this.step(1 / SAMPLES_PER_SECOND, 1, onStep);
    }
  }

  /** What to show until the ink is there: the line being drawn, and what is left of those waiting. */
  listGuides() {
    const guides = this.waiting.map(({ places, next }, index) => (index === 0 ? [{ x: this.x, y: this.y }, ...places.slice(next)] : places));

    if (this.waiting[0]?.next === 1 && this.waiting[0].share === 0) {
      guides[0] = this.waiting[0].places;
    }

    return this.drawn ? [...guides, this.drawn.points] : guides;
  }
}
