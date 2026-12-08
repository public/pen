import { SAMPLES_PER_SECOND } from "../hand/pen-motion.js";

/**
 * A pen that redraws a line as it follows the pointer, so that lumpy letters come out round. It trails a moment behind, which lets it see
 * the next bend, and takes the smoothest way past where the pointer went: the least change in acceleration, after Berio, Calinon and
 * Leymarie 2017, "Generating Calligraphic Trajectories with Model Predictive Control". Ink already laid never moves.
 */
const TRAILING_SECONDS = 0.2;

// Lengths in mm on an unzoomed page. Zoomed in, the same shake of the mouse is smaller on paper, so they shrink to match.
const SPACING = 0.2;
const SHAKE = 0.5;
const BEND_REACH = 0.5;

// Chosen by eye on made-up mouse writing with letters 5 mm tall.
const SMOOTHNESS = 2500;
const SMOOTHNESS_AT_BENDS = 0.004;
const BEND_HOLD = 8;
// In radians. A turn this sharp within the reach on either side is meant, and a gentler one may be a slip.
const GENTLE_TURN = 0.35;
const SHARP_TURN = 1.3;

const FIXED = 1e7;
const JERK = [-1, 3, -3, 1];

/**
 * The places that stay near `points`, each as firmly as its `hold`, with the least jerk between them. `smoothness` is for the four places
 * from each index on. Solves the banded equations by Cholesky's method.
 */
function findSmoothest(points, hold, smoothness) {
  const count = points.length;
  const bands = Array.from({ length: count }, (_, index) => [hold[index], 0, 0, 0]);

  for (let index = 0; index + 3 < count; index += 1) {
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column <= row; column += 1) {
        bands[index + row][row - column] += smoothness[index] * JERK[row] * JERK[column];
      }
    }
  }

  for (let index = 0; index < count; index += 1) {
    for (let band = Math.min(3, index); band >= 0; band -= 1) {
      let sum = bands[index][band];

      for (let other = band + 1; other <= Math.min(3, index); other += 1) {
        sum -= bands[index][other] * bands[index - band][other - band];
      }

      bands[index][band] = band > 0 ? sum / bands[index - band][0] : Math.sqrt(sum);
    }
  }

  function solve(values) {
    for (let index = 0; index < count; index += 1) {
      for (let band = 1; band <= Math.min(3, index); band += 1) {
        values[index] -= bands[index][band] * values[index - band];
      }

      values[index] /= bands[index][0];
    }

    for (let index = count - 1; index >= 0; index -= 1) {
      for (let band = 1; band <= Math.min(3, count - 1 - index); band += 1) {
        values[index] -= bands[index + band][band] * values[index + band];
      }

      values[index] /= bands[index][0];
    }

    return values;
  }

  const xs = solve(points.map(({ x }, index) => x * hold[index]));
  const ys = solve(points.map(({ y }, index) => y * hold[index]));

  return xs.map((x, index) => ({ x, y: ys[index] }));
}

function averageAround(points, index, reach) {
  const near = Math.min(reach, index, points.length - 1 - index);
  let x = 0;
  let y = 0;

  for (let other = index - near; other <= index + near; other += 1) {
    x += points[other].x;
    y += points[other].y;
  }

  return { x: x / (2 * near + 1), y: y / (2 * near + 1) };
}

function measureTurn(points, index, reach) {
  const before = points[Math.max(0, index - reach)];
  const here = points[index];
  const after = points[Math.min(points.length - 1, index + reach)];
  const inX = here.x - before.x;
  const inY = here.y - before.y;
  const outX = after.x - here.x;
  const outY = after.y - here.y;

  return Math.abs(Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY));
}

export class NeatPen {
  /** `scale` is the size of the mouse's movements on paper, next to an unzoomed page. */
  constructor({ x, y }, scale) {
    this.x = x;
    this.y = y;
    this.velocityY = 0;
    this.finished = false;

    this.spacing = SPACING * scale;
    this.pointer = { x, y };
    this.waiting = [];
    this.lifted = false;
    this.liftedAt = null;
    this.now = 0;
    this.penTime = 0;
    /** Where the pointer went, at even distances, and when. */
    this.seen = [{ x, y, time: 0 }];
    /** The same places on the neat line. Those up to `laid` have ink on them or just ahead of them, and stay put. */
    this.neat = [{ x, y }];
    this.laid = 0;
    this.place = 0;
  }

  follow({ x, y }) {
    if (!this.lifted) {
      this.waiting.push({ x, y });
    }
  }

  lift() {
    this.lifted = true;
  }

  /** The way still to go, up to the pointer. */
  get ahead() {
    return this.finished ? [] : [{ x: this.x, y: this.y }, ...this.neat.slice(Math.floor(this.place) + 1), this.pointer];
  }

  move(seconds, onStep) {
    if (seconds <= 0 || this.finished) {
      return;
    }

    this.watchPointer(seconds);
    this.layInk(this.now - TRAILING_SECONDS, onStep);
  }

  /** Takes the rest of the line at once. */
  finish(onStep) {
    this.lifted = true;

    if (!this.finished) {
      this.watchPointer(1 / SAMPLES_PER_SECOND);
      this.layInk(this.now, onStep);
    }
  }

  watchPointer(seconds) {
    const route = this.waiting;
    const before = this.seen.length;

    this.waiting = [];

    for (let index = 0; index < route.length; index += 1) {
      this.notice(route[index], this.now + (seconds * index) / route.length, seconds / route.length);
    }

    this.now += seconds;

    const last = this.seen.at(-1);

    if (this.lifted && this.liftedAt === null) {
      this.liftedAt = this.now;

      if (Math.hypot(this.pointer.x - last.x, this.pointer.y - last.y) > this.spacing * 0.1) {
        this.seen.push({ ...this.pointer, time: this.now });
      }

      this.neaten();
    } else if (this.seen.length > before) {
      this.neaten();
    }
  }

  notice(point, time, seconds) {
    const from = this.pointer;
    const length = Math.hypot(point.x - from.x, point.y - from.y);
    let last = this.seen.at(-1);
    let along = 0;

    while (along < 1 && length > 0) {
      // Steps on from the last place seen, which can be a little off this part of the pointer's way.
      const left = Math.hypot(point.x - last.x, point.y - last.y);

      if (left < this.spacing) {
        break;
      }

      const share = this.spacing / left;

      along = Math.min(1, along + (1 - along) * share);
      last = { x: last.x + (point.x - last.x) * share, y: last.y + (point.y - last.y) * share, time: time + seconds * along };
      this.seen.push(last);
    }

    this.pointer = point;
  }

  neaten() {
    const { seen, laid } = this;
    const reach = Math.round(BEND_REACH / SPACING);
    const first = Math.max(0, laid - 2);
    const from = Math.max(0, first - reach * 3);
    const steady = [];

    for (let index = from; index < seen.length; index += 1) {
      steady.push(averageAround(seen, index, Math.round(SHAKE / SPACING)));
    }

    const turns = steady.map((_, index) => measureTurn(steady, index, reach));
    const points = [];
    const hold = [];
    const bends = [];

    for (let index = first; index < seen.length; index += 1) {
      const turn = turns[index - from];
      const isPeak = turn >= (turns[index - from - 1] ?? 0) && turn > (turns[index - from + 1] ?? 0);
      const isFixed = index <= laid;
      const isEnd = index === seen.length - 1;

      const bend = Math.min(1, Math.max(0, (turn - GENTLE_TURN) / (SHARP_TURN - GENTLE_TURN)));

      bends.push(bend);
      points.push(isFixed ? this.neat[index] : isEnd ? seen[index] : steady[index - from]);
      hold.push(isFixed ? FIXED : isEnd ? BEND_HOLD * 4 : isPeak ? 1 + BEND_HOLD * bend : 1);
    }

    const smoothness = bends.map((bend, index) => {
      const sharpest = Math.max(bend, bends[index + 1] ?? 0, bends[index + 2] ?? 0, bends[index + 3] ?? 0);

      return SMOOTHNESS * Math.pow(SMOOTHNESS_AT_BENDS, sharpest);
    });

    this.neat.splice(first, Infinity, ...findSmoothest(points, hold, smoothness));
  }

  /** Moves to where the pointer was at this time, or the end of the line. */
  layInk(until, onStep) {
    const { seen, neat } = this;
    const last = seen.length - 1;
    const span = 1 / SAMPLES_PER_SECOND;

    while (this.penTime + span <= until + 1e-9) {
      this.penTime += span;

      while (this.laid < last && seen[this.laid].time < this.penTime) {
        this.laid += 1;
      }

      const index = Math.max(0, this.laid - 1);
      const between = seen[this.laid].time - seen[index].time;
      const share = between > 0 ? Math.min(1, Math.max(0, (this.penTime - seen[index].time) / between)) : 1;
      const next = neat[this.laid];
      const from = { x: this.x, y: this.y };

      this.place = index + share;
      this.x = neat[index].x + (next.x - neat[index].x) * share;
      this.y = neat[index].y + (next.y - neat[index].y) * share;
      this.velocityY = (this.y - from.y) / span;
      onStep(from, span);
    }

    // A click that goes nowhere still rests the pen on the paper, as for a full stop.
    if (this.liftedAt !== null && this.penTime + span >= this.liftedAt) {
      this.x = neat[last].x;
      this.y = neat[last].y;
      this.finished = true;
    }
  }
}
