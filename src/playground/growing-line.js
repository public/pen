import { turnLikeScribe } from "../hand/broad-pen-turning.js";
import { pressLikeCopybook } from "../hand/copybook-pressure.js";
import { chooseCornerReach, chooseLongestHook, chooseSpacing, dropHooks, ease, fairLine, findCorners, measureAlong, measureSize } from "../hand/fair-line.js";

/** How much of the line behind the pen still counts, as a share of its size. Further back makes no difference. */
const LOOK_BACK_SHARE = 2;
/** A new plan rarely runs exactly through the pen, so the pen joins it over this share of the size. */
const JOIN_SHARE = 0.3;
/** Pressure and angle depend on how the stroke under the pen began, but on nothing before that. */
const LONGEST_STROKE_MM = 60;
/** Pressure follows its plan over about this distance, since the plan can change under the pen. */
const SETTLES_MM = 0.5;
const TURN_SETTLES_MM = 1.2;

const LEAST_TRAILING_MM = 1.5;
const MOST_TRAILING_MM = 20;
const LEAST_LEEWAY_MM = 0.005;

/** A line that is written while it is still being drawn. What is inked stays, and the rest is planned afresh as more is drawn. */
export class GrowingLine {
  /** `expectedSize` is how big the line will probably be, in mm. At first too little is drawn to tell. */
  constructor(point, stylusPressure, expectedSize, settings) {
    this.settings = settings;
    this.expectedSize = expectedSize;
    this.drawn = [{ ...point, along: 0, stylusPressure }];
    this.bounds = { left: point.x, right: point.x, bottom: point.y, top: point.y };
    this.inked = [];
    /** Where the pen goes from here. `along` is how far down the drawn line each place belongs. */
    this.ahead = [];
    this.corners = new Set();
    /** How far along the drawn line the ink begins, after any hook. */
    this.start = 0;
    this.finished = false;
    this.isDot = false;
    this.stale = true;
  }

  get length() {
    return this.drawn.at(-1).along;
  }

  get size() {
    const size = measureSize(this.bounds);

    // Once some of the line is inked, a sudden change of size would show as a kink.
    return this.finished && this.inked.length === 0 ? size : Math.max(size, this.expectedSize);
  }

  /** The ink keeps this far behind the pointer, in mm, to see what comes next. */
  get trailing() {
    return Math.min(MOST_TRAILING_MM, Math.max(LEAST_TRAILING_MM, this.size * this.settings.calligraphyTrailing));
  }

  follow(point, stylusPressure) {
    const last = this.drawn.at(-1);
    const step = Math.hypot(point.x - last.x, point.y - last.y);

    if (step > 0) {
      const { bounds } = this;

      bounds.left = Math.min(bounds.left, point.x);
      bounds.right = Math.max(bounds.right, point.x);
      bounds.bottom = Math.min(bounds.bottom, point.y);
      bounds.top = Math.max(bounds.top, point.y);
      this.drawn.push({ ...point, along: last.along + step, stylusPressure });
      this.stale = true;
    }
  }

  finish() {
    this.finished = true;
    this.stale = true;
  }

  readDrawn(along) {
    const { drawn } = this;
    let next = 1;
    let last = drawn.length - 1;

    while (next < last) {
      const middle = Math.floor((next + last) / 2);

      if (drawn[middle].along >= along) {
        last = middle;
      } else {
        next = middle + 1;
      }
    }

    const from = drawn[next - 1];
    const to = drawn[next] ?? from;
    const share = to.along > from.along ? Math.min(1, (along - from.along) / (to.along - from.along)) : 0;

    return {
      x: from.x + (to.x - from.x) * share,
      y: from.y + (to.y - from.y) * share,
      stylusPressure: from.stylusPressure === null ? null : from.stylusPressure + (to.stylusPressure - from.stylusPressure) * share,
    };
  }

  plan() {
    if (!this.stale || this.drawn.length < 2) {
      return;
    }

    const { size, inked, finished, settings } = this;
    const pen = inked.at(-1);
    const from = pen?.along ?? 0;
    const count = Math.ceil((this.length - from) / chooseSpacing(size));

    this.stale = false;

    if (count < 2 && !finished) {
      return;
    }

    if (count === 0) {
      this.ahead = [];
      return;
    }

    // Everything here counts in steps from the pen, so what is behind it has negative numbers.
    const spacing = (this.length - from) / count;
    const back = Math.floor(Math.min(from - this.start, size * LOOK_BACK_SHARE) / spacing + 1e-6);
    const drawn = [];

    for (let step = -back; step <= count; step += 1) {
      drawn.push(this.readDrawn(from + step * spacing));
    }

    const reach = chooseCornerReach(size, spacing);
    // Near the pointer it is too soon to tell a corner from a bend.
    const found = findCorners(drawn, reach).filter((index, place, all) => place === 0 || place === all.length - 1 || finished || index < drawn.length - reach * 2);
    const corners = dropHooks(found, chooseLongestHook(size, spacing), { start: !pen, end: finished });
    const faired = fairLine(drawn, corners, Math.max(LEAST_LEEWAY_MM, (size * settings.calligraphySmoothing) / 100));
    const firstStep = corners[0] - back;
    const atPen = faired[-firstStep];
    const missed = pen && atPen ? { x: pen.x - atPen.x, y: pen.y - atPen.y } : { x: 0, y: 0 };

    for (const point of this.ahead) {
      this.corners.delete(point);
    }

    if (!pen) {
      this.start = firstStep * spacing;
    }

    this.ahead = [];

    for (const [index, { x, y }] of faired.entries()) {
      const step = index + firstStep;

      if (pen && step <= 0) {
        continue;
      }

      const apart = 1 - ease((step * spacing) / (size * JOIN_SHARE));
      const point = { x: x + missed.x * apart, y: y + missed.y * apart, along: from + step * spacing };

      this.ahead.push(point);

      if (corners.includes(index + corners[0]) && (finished || index < faired.length - 1)) {
        this.corners.add(point);
      }
    }

    this.planHold();
  }

  listStrokeBehind() {
    const { inked } = this;
    let first = inked.length;

    while (first > 0 && inked.at(-1).along - inked[first - 1].along < LONGEST_STROKE_MM) {
      first -= 1;
    }

    return inked.slice(first);
  }

  /** How hard to press, and how far to turn the pen. */
  planHold() {
    const { ahead, settings, finished } = this;
    const inked = this.listStrokeBehind();
    const all = [...inked, ...ahead];
    const along = measureAlong(all);
    const corners = all.flatMap((point, index) => (this.corners.has(point) ? [index] : []));
    const view = { lookahead: this.trailing, fromStart: inked.length === this.inked.length, finished };
    const hasStylus = this.drawn[0].stylusPressure !== null;
    const pressures = hasStylus ? null : pressLikeCopybook(all, along, corners, settings, view);
    const turning = settings.pen === "fountain-pen" ? settings.calligraphyTurning * settings.stub : 0;
    const turns = turning > 0 ? turnLikeScribe(all, along, corners, settings, view) : null;
    let last = inked.at(-1);

    for (const [index, point] of ahead.entries()) {
      const place = inked.length + index;
      const step = last ? along[place] - along[place - 1] : Infinity;
      const pressure = hasStylus ? this.readDrawn(point.along).stylusPressure : pressures[place];
      const turn = turns ? turns[place] * turning : 0;

      point.pressure = last ? last.pressure + (pressure - last.pressure) * (1 - Math.exp(-step / SETTLES_MM)) : pressure;
      point.turn = last ? last.turn + (turn - last.turn) * (1 - Math.exp(-step / TURN_SETTLES_MM)) : turn;
      last = point;
    }
  }

  /** The next place the pen may go, or null while it has to wait for more to be drawn. */
  findNext() {
    const next = this.ahead[0];

    return next && (this.finished || next.along <= this.length - this.trailing) ? next : null;
  }

  /** How far the pen may go before it has to wait, in mm of the drawn line. */
  measureGap() {
    const { inked, ahead, finished } = this;
    const limit = finished ? (ahead.at(-1)?.along ?? 0) : this.length - this.trailing;

    return Math.max(0, limit - (inked.at(-1)?.along ?? 0));
  }

  /** Inks this share of the way to the next place, and returns where that is. */
  advance(share) {
    const from = this.inked.at(-1);
    let reached = this.ahead[0];

    if (share === 1 || !from) {
      this.ahead.shift();
    } else {
      const to = reached;

      reached = Object.fromEntries(["x", "y", "along", "pressure", "turn"].map((key) => [key, from[key] + (to[key] - from[key]) * share]));
    }

    this.inked.push(reached);

    return reached;
  }

  markDot() {
    const [{ x, y, stylusPressure }] = this.drawn;

    this.isDot = true;
    this.ahead = [{ x, y, along: 0, pressure: stylusPressure ?? this.settings.pressure, turn: 0 }];
  }
}
