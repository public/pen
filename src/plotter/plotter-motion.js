/**
 * How a plotter moves its pen: at one steady speed, slower into corners and tight bends, as its motors can only pull so hard. It never
 * shakes, and it can rest with the pen down, which leaves a blot. Lines that were drawn by hand keep the timing and the pressure of the
 * hand.
 */
import { SAMPLES_PER_SECOND } from "../hand/pen-motion.js";

export const USUAL_SPEED = 60;
const PULL_MM_PER_SECOND_SQUARED = 1500;
const CORNER_SPEED = 4;
const TRAVEL_SPEED = 220;
const LIFTED_MM = 3;
/** The arm that lifts the pen needs a moment, up and down. */
const LIFTING_SECONDS = 0.07;
const LONGEST_STEP_MM = 0.25;
const STEP_SECONDS = 1 / SAMPLES_PER_SECOND;
export const LONGEST_PLOT_SECONDS = 3600;

/** Samples that are added one at a time, in arrays that double when they are full. */
class Track {
  constructor() {
    this.length = 0;
    this.channels = Object.fromEntries(["x", "y", "height", "pressure"].map((name) => [name, new Float32Array(4096)]));
  }

  add(x, y, height, pressure) {
    const { channels, length } = this;

    if (length === channels.x.length) {
      for (const name of Object.keys(channels)) {
        const longer = new Float32Array(length * 2);

        longer.set(channels[name]);
        channels[name] = longer;
      }

      if (length > LONGEST_PLOT_SECONDS * SAMPLES_PER_SECOND) {
        throw new Error("this would take more than an hour to plot. Choose a higher speed, or draw less");
      }
    }

    this.channels.x[length] = x;
    this.channels.y[length] = y;
    this.channels.height[length] = height;
    this.channels.pressure[length] = pressure;
    this.length += 1;
  }

  finish(name) {
    return this.channels[name].slice(0, this.length);
  }
}

/** Splits long straight steps, as the pen speeds up and slows down along them. */
function splitLongSteps(line) {
  const xs = [];
  const ys = [];
  const movedTo = [];

  for (let index = 0; index < line.xs.length; index += 1) {
    if (index > 0) {
      const fromX = line.xs[index - 1];
      const fromY = line.ys[index - 1];
      const count = Math.ceil(Math.hypot(line.xs[index] - fromX, line.ys[index] - fromY) / LONGEST_STEP_MM);

      for (let part = 1; part < count; part += 1) {
        xs.push(fromX + ((line.xs[index] - fromX) * part) / count);
        ys.push(fromY + ((line.ys[index] - fromY) * part) / count);
      }
    }

    movedTo.push(xs.length);
    xs.push(line.xs[index]);
    ys.push(line.ys[index]);
  }

  return { xs, ys, corners: line.corners.map((index) => movedTo[index]), rests: line.rests.map(({ index, seconds }) => ({ index: movedTo[index], seconds })) };
}

/** The fastest the pen may be at each point, so that it can still slow down for what comes. */
function limitSpeeds({ xs, ys, corners, rests }, speed) {
  const count = xs.length;
  const steps = new Float32Array(count);
  const speeds = new Float32Array(count).fill(speed);

  for (let index = 1; index < count; index += 1) {
    steps[index] = Math.hypot(xs[index] - xs[index - 1], ys[index] - ys[index - 1]);
  }

  for (let index = 1; index < count - 1; index += 1) {
    const inX = xs[index] - xs[index - 1];
    const inY = ys[index] - ys[index - 1];
    const outX = xs[index + 1] - xs[index];
    const outY = ys[index + 1] - ys[index];
    const turn = Math.abs(Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY));

    if (turn > 1e-4) {
      // Round a bend of radius r the pull is v² / r.
      const radius = (steps[index] + steps[index + 1]) / 2 / turn;

      speeds[index] = Math.min(speed, Math.max(CORNER_SPEED, Math.sqrt(PULL_MM_PER_SECOND_SQUARED * radius)));
    }
  }

  for (const index of corners) {
    speeds[index] = Math.min(speed, CORNER_SPEED);
  }

  for (const { index } of rests) {
    speeds[index] = Math.min(speed, 1);
  }

  speeds[0] = Math.min(speed, 1);
  speeds[count - 1] = Math.min(speed, 1);

  for (let index = 1; index < count; index += 1) {
    speeds[index] = Math.min(speeds[index], Math.sqrt(speeds[index - 1] ** 2 + 2 * PULL_MM_PER_SECOND_SQUARED * steps[index]));
  }

  for (let index = count - 2; index >= 0; index -= 1) {
    speeds[index] = Math.min(speeds[index], Math.sqrt(speeds[index + 1] ** 2 + 2 * PULL_MM_PER_SECOND_SQUARED * steps[index + 1]));
  }

  return { steps, speeds };
}

/** How long a move of this length through the air takes: faster and faster, then steady, then slower. */
function findTravelSeconds(distance) {
  const whileSpeedingUp = TRAVEL_SPEED ** 2 / PULL_MM_PER_SECOND_SQUARED;

  return distance > whileSpeedingUp ? distance / TRAVEL_SPEED + TRAVEL_SPEED / PULL_MM_PER_SECOND_SQUARED : 2 * Math.sqrt(distance / PULL_MM_PER_SECOND_SQUARED);
}

function planStroke(line, usualSpeed) {
  if (line.times) {
    return { ...line, seconds: line.times.map((time, index) => (index > 0 ? time - line.times[index - 1] : 0)), restAt: new Map(line.rests.map(({ index, seconds }) => [index, seconds])) };
  }

  const speed = line.speed ?? usualSpeed;
  const split = splitLongSteps(line);

  const { steps, speeds } = limitSpeeds(split, speed);
  const seconds = Array.from(steps, (step, index) => (index > 0 ? step / ((speeds[index] + speeds[index - 1]) / 2) : 0));

  return { ...split, speeds, seconds, restAt: new Map(split.rests.map(({ index, seconds }) => [index, seconds])) };
}

const TOUCHING_SECONDS = 0.02;

/** How long it all takes, without working out where the pen is at every moment. */
export function estimatePlot({ lines }, usualSpeed = USUAL_SPEED) {
  let seconds = 0;
  let drawn = 0;
  let travelled = 0;
  let from = null;

  for (const line of lines) {
    const { xs, ys, seconds: moving } = planStroke(line, usualSpeed);

    if (from) {
      const distance = Math.hypot(line.xs[0] - from.x, line.ys[0] - from.y);

      travelled += distance;
      seconds += findTravelSeconds(distance);
    }

    seconds += 2 * LIFTING_SECONDS + (line.times ? 1 : 2) * TOUCHING_SECONDS;

    for (let index = 1; index < xs.length; index += 1) {
      seconds += moving[index];
      drawn += Math.hypot(xs[index] - xs[index - 1], ys[index] - ys[index - 1]);
    }

    for (const rest of line.rests) {
      seconds += rest.seconds;
    }

    from = { x: line.xs.at(-1), y: line.ys.at(-1) };
  }

  return { seconds, drawn, travelled };
}

/** Everything the pen does, sampled as evenly as a performance by hand is, so that all that plays or saves one can play this. */
export function performPlot({ lines, pens }, page, { speed: usualSpeed = USUAL_SPEED } = {}) {
  const track = new Track();
  const tools = [];
  const rest = { x: page.width * 0.4, y: -page.height * 0.36 };
  let at = rest;
  let pen = null;

  function moveThroughAir(to) {
    const distance = Math.hypot(to.x - at.x, to.y - at.y);
    const count = Math.max(1, Math.round(findTravelSeconds(distance) / STEP_SECONDS));
    const lifting = Math.round(LIFTING_SECONDS / STEP_SECONDS);

    for (let index = 1; index <= lifting; index += 1) {
      track.add(at.x, at.y, (LIFTED_MM * index) / lifting, 0);
    }

    for (let index = 1; index <= count; index += 1) {
      const t = index / count;
      const share = t * t * (3 - 2 * t);

      track.add(at.x + (to.x - at.x) * share, at.y + (to.y - at.y) * share, LIFTED_MM, 0);
    }

    // The last sample before the paper is still in the air, so the pen lands where the line starts.
    for (let index = lifting - 1; index > 0; index -= 1) {
      track.add(to.x, to.y, (LIFTED_MM * index) / lifting, 0);
    }

    at = to;
  }

  track.add(rest.x, rest.y, LIFTED_MM, 0);

  for (const line of lines) {
    const { xs, ys, speeds, seconds: moving, pressures, restAt } = planStroke(line, usualSpeed);
    const pressAt = (index) => pressures?.[index] ?? line.pressure;

    if (line.pen !== pen) {
      pen = line.pen;
      tools.push({ from: (track.length - 1) * STEP_SECONDS, tool: pens[pen] });
    }

    moveThroughAir({ x: xs[0], y: ys[0] });

    const stay = (index, seconds) => {
      for (let count = Math.ceil(seconds / STEP_SECONDS); count > 0; count -= 1) {
        track.add(xs[index], ys[index], 0, pressAt(index));
      }
    };

    // A hand rests for a moment by itself as it lands and lifts.
    stay(0, (pressures ? 0 : TOUCHING_SECONDS) + (restAt.get(0) ?? 0));

    // Time left over from one step goes on into the next one.
    let due = STEP_SECONDS;

    for (let index = 1; index < xs.length; index += 1) {
      const seconds = moving[index];
      // How far it gets in the first part of a step depends on whether it speeds up. The points of a hand are too close for that.
      const [start, end] = speeds ? [speeds[index - 1], speeds[index]] : [1, 1];
      const [before, after] = [pressAt(index - 1), pressAt(index)];

      while (due <= seconds) {
        const part = due / seconds;
        const share = Math.min(1, (part * (2 * start + (end - start) * part)) / (start + end));

        track.add(xs[index - 1] + (xs[index] - xs[index - 1]) * share, ys[index - 1] + (ys[index] - ys[index - 1]) * share, 0, before + (after - before) * share);
        due += STEP_SECONDS;
      }

      due -= seconds;

      if (index < xs.length - 1 && restAt.has(index)) {
        stay(index, restAt.get(index));
      }
    }

    const last = xs.length - 1;

    stay(last, TOUCHING_SECONDS + (last > 0 ? restAt.get(last) ?? 0 : 0));
    at = { x: xs[last], y: ys[last] };
  }

  moveThroughAir(rest);

  const duration = (track.length - 1) * STEP_SECONDS;

  return {
    x: track.finish("x"), y: track.finish("y"), height: track.finish("height"), pressure: track.finish("pressure"),
    turn: new Float32Array(track.length), tools, duration, highlightFrom: duration,
  };
}
