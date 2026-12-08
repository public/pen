import { SAMPLES_PER_SECOND } from "../hand/pen-motion.js";
import { GrowingLine } from "./growing-line.js";

const DOT_MM = 0.6;
const DOT_SECONDS = 0.08;
const KEPT_EVERY_MM = 0.35;

// Before you have drawn anything, letters are taken to be this big. After that, a little smaller than your last ones.
const USUAL_SIZE_MM = 8;
const EXPECTED_SHARE = 0.7;

/** The pen closes most of the gap to where it may go in this time. */
const CATCH_UP_SECONDS = 0.06;
const CREEP = 15;
const FASTEST = 400;
// Once you lift, the rest is written at a steady pace: about 70 mm/s for small letters, and faster for large ones.
const PACE = 45;
const PACE_PER_MM = 3.5;

/**
 * Follows a little behind the pointer and writes the line as a calligrapher might have meant it: smooth, and held as the handbooks taught.
 * Lines wait their turn, so you can draw the next before the last is done.
 */
export class CalligraphyPen {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.pressure = 0;
    this.turn = 0;
    this.expectedSize = USUAL_SIZE_MM;
    /** The line being drawn, or null. It is also the last of those waiting. */
    this.drawing = null;
    /** Lines not yet fully written, the first perhaps partly. */
    this.waiting = [];
  }

  get isOnPaper() {
    return this.waiting.length > 0 && this.waiting[0].inked.length > 0;
  }

  /** `kept` is where the line is remembered for a replay. It is handed back with each step. */
  begin(point, stylusPressure, settings, kept) {
    this.drawing = new GrowingLine(point, stylusPressure, this.expectedSize, settings);
    this.drawing.kept = kept;
    this.waiting.push(this.drawing);
  }

  follow(point, stylusPressure) {
    this.drawing?.follow(point, stylusPressure);
  }

  finish() {
    const line = this.drawing;

    this.drawing = null;
    line.finish();

    if (line.length < DOT_MM) {
      line.markDot();
    } else {
      line.plan();
      this.expectedSize += (line.size * EXPECTED_SHARE - this.expectedSize) / 2;
    }

    this.keep(line);
  }

  /** Stops where the ink is, because the drawing turned out to be meant for moving the view. */
  forget() {
    const line = this.drawing;

    if (line) {
      this.drawing = null;
      this.waiting.pop();
      line.ahead = [];
      this.keep(line);
    }
  }

  keep({ kept, inked, ahead }) {
    for (const { x, y } of [...inked, ...ahead]) {
      const last = kept.points.at(-1);

      if (!last || Math.hypot(x - last.x, y - last.y) > KEPT_EVERY_MM) {
        kept.points.push({ x, y });
      }
    }
  }

  /** Calls `onStep` with what is kept of the line, where each short step began and how long it took. The pen is then at its end. */
  move(seconds, onStep) {
    const steps = Math.max(1, Math.ceil(seconds * SAMPLES_PER_SECOND));

    this.drawing?.plan();

    for (let step = 0; step < steps && this.waiting.length > 0; step += 1) {
      this.step(seconds / steps, onStep);
    }
  }

  step(span, onStep) {
    const line = this.waiting[0];
    const speed = this.findSpeed(line);
    let left = speed * span;

    if (line.isDot) {
      this.take(line.ahead[0]);
      onStep(line.kept, this, DOT_SECONDS);
      this.waiting.shift();
      return;
    }

    for (let next = line.findNext(); next && (left > 0 || line.inked.length === 0); next = line.findNext()) {
      const from = line.inked.at(-1);
      const distance = from ? Math.hypot(next.x - from.x, next.y - from.y) : 0;
      const reached = line.advance(distance > left ? left / distance : 1);

      this.take(reached);

      if (from) {
        onStep(line.kept, from, Math.min(distance, left) / speed);
      }

      left -= distance;
    }

    if (line.finished && line.ahead.length === 0) {
      this.waiting.shift();
    }
  }

  findSpeed(line) {
    const chasing = Math.min(FASTEST, CREEP + line.measureGap() / CATCH_UP_SECONDS);

    return line.finished ? Math.min(chasing, (PACE + PACE_PER_MM * line.size) * this.waiting.length) : chasing;
  }

  take({ x, y, pressure, turn }) {
    Object.assign(this, { x, y, pressure, turn });
  }

  /** Writes at once all that has been drawn to its end. */
  writeAll(onStep) {
    while (this.waiting[0]?.finished) {
      this.step(1 / SAMPLES_PER_SECOND, onStep);
    }
  }

  /** What to show until the ink is there. */
  listGuides() {
    return this.waiting.map(({ inked, ahead }) => [...inked.slice(-1), ...ahead]).filter((guide) => guide.length > 0);
  }
}
