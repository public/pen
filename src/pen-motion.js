import { aimStrokes, closeLoosely, moveAlongStroke, moveWithoutErrors } from "./aimed-strokes.js";
import { createRandom, createSmoothNoise } from "./random.js";

export const SAMPLES_PER_SECOND = 500;

const REFERENCE_STROKE_MM = 4;
const FASTEST_AVERAGE_MM_PER_SECOND = 170;
const BEARING_DOWN_SECONDS = 0.05;
// How much of the cut a hand at looseness 1 leaves in.
const CUT_BENDS = 0.25;

/** Error function, accurate to about 1e-7 (Abramowitz and Stegun 7.1.26). */
function erf(x) {
  const sign = x < 0 ? -1 : 1;
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const tail =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);

  return sign * (1 - tail);
}

/**
 * People slow down where a line bends most, so each stroke runs from one
 * curvature peak to the next.
 */
function findStrokeBoundaries(path) {
  const count = path.xs.length;
  const spacing = path.length / Math.max(1, count - 1);
  const reach = Math.max(2, Math.round((path.detail * 0.09) / Math.max(spacing, 1e-4)));
  const bend = new Float32Array(count);

  for (let index = 1; index < count - 1; index += 1) {
    const before = Math.max(0, index - reach);
    const after = Math.min(count - 1, index + reach);
    const inX = path.xs[index] - path.xs[before];
    const inY = path.ys[index] - path.ys[before];
    const outX = path.xs[after] - path.xs[index];
    const outY = path.ys[after] - path.ys[index];

    bend[index] = Math.abs(Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY));
  }

  const boundaries = [{ index: 0, sharpness: 1 }];
  const corners = new Set(path.corners);
  const minimumGap = Math.max(3, Math.round((path.detail * 0.28) / Math.max(spacing, 1e-4)));
  let turned = 0;

  for (let index = 1; index < count - 1; index += 1) {
    const previous = boundaries[boundaries.length - 1];
    turned += bend[index] / reach;

    const isPeak = bend[index] > 0.42 && bend[index] >= bend[index - 1] && bend[index] > bend[index + 1];
    const isLongCurve = turned > Math.PI * 1.1;

    if (corners.has(index)) {
      boundaries.push({ index, sharpness: 1 });
      turned = 0;
    } else if ((isPeak || isLongCurve) && index - previous.index > minimumGap) {
      boundaries.push({ index, sharpness: isPeak ? Math.min(0.75, bend[index] / 2.4) : 0.05 });
      turned = 0;
    }
  }

  boundaries.push({ index: count - 1, sharpness: 1 });

  return { boundaries, spacing };
}

/**
 * Plans overlapping strokes whose speed curves are lognormal, following the
 * kinematic theory of handwriting (Plamondon; parameters as in Berio et al. 2025).
 */
function planStrokes(path, settings, random, { boundaries, spacing }) {
  const strokes = [];
  let start = 0;

  for (let index = 1; index < boundaries.length; index += 1) {
    const distance = (boundaries[index].index - boundaries[index - 1].index) * spacing;

    if (distance <= 0) {
      continue;
    }

    // Longer strokes are made faster, not just for longer.
    const jitter = Math.exp(random.normal() * 0.12 * settings.variation);
    const natural = 0.14 * Math.pow(Math.max(distance, 0.15) / REFERENCE_STROKE_MM, 0.38);
    const duration = (Math.max(natural, distance / FASTEST_AVERAGE_MM_PER_SECOND) / settings.pace) * jitter;
    const skew = Math.min(0.4, Math.max(0.03, 0.1 + random.normal() * 0.025 * settings.variation));
    const sigma = Math.sqrt(-Math.log(1 - skew));
    const mu = 3 * sigma - Math.log((Math.exp(6 * sigma) - 1) / duration);

    strokes.push({ distance, sigma, mu, origin: start - Math.exp(mu - 3 * sigma), end: start + duration });

    const overlap = settings.fluency * (1 - boundaries[index].sharpness * 0.8);
    start += duration * (1 - overlap);
  }

  return strokes;
}

function progressOfStroke(stroke, time) {
  const elapsed = time - stroke.origin;

  if (time >= stroke.end) {
    return 1;
  }

  if (elapsed <= 0) {
    return 0;
  }

  const progress = 0.5 * (1 + erf((Math.log(elapsed) - stroke.mu) / (stroke.sigma * Math.SQRT2)));

  // The lognormal is cut at three standard deviations, so rescale it to cover the whole stroke.
  return Math.min(1, Math.max(0, (progress - 0.00135) / 0.9973));
}

/** On rails: strokes set only how far along the path the pen is. */
function followPath(path, strokes, time) {
  let distance = 0;

  for (const stroke of strokes) {
    distance += stroke.distance * progressOfStroke(stroke, time);
  }

  const position = Math.min(path.xs.length - 1, (distance / Math.max(path.length, 1e-6)) * (path.xs.length - 1));
  const cell = Math.min(path.xs.length - 2, Math.floor(position));
  const fraction = position - cell;

  return {
    x: path.xs[cell] + (path.xs[cell + 1] - path.xs[cell]) * fraction,
    y: path.ys[cell] + (path.ys[cell + 1] - path.ys[cell]) * fraction,
  };
}

/**
 * By hand: the pen is where the strokes so far have moved it. Starting each stroke before the last one ends cuts bends short. A careful
 * hand allows for that, or every curve would come out smaller than the lines that should meet it.
 */
function addUpStrokes(path, strokes, aimed, looseness, time) {
  const wanted = followPath(path, strokes, time);
  const allowedFor = 1 - Math.min(1, looseness) * CUT_BENDS;
  let x = path.xs[0] + (wanted.x - path.xs[0]) * allowedFor;
  let y = path.ys[0] + (wanted.y - path.ys[0]) * allowedFor;

  for (const [index, stroke] of strokes.entries()) {
    const progress = progressOfStroke(stroke, time);

    if (progress > 0) {
      const moved = moveAlongStroke(path, aimed[index], progress);
      const meant = moveWithoutErrors(path, aimed[index], progress);

      x += moved.x - meant.x * allowedFor;
      y += moved.y - meant.y * allowedFor;
    }
  }

  return { x, y };
}

function smoothOverTime(values, sigmaSamples) {
  if (sigmaSamples < 0.5) {
    return values;
  }

  const radius = Math.ceil(sigmaSamples * 2.5);
  const smoothed = new Float32Array(values.length);

  for (let index = 0; index < values.length; index += 1) {
    // Shrinking the window near the ends keeps the line starting and stopping where it should.
    const reach = Math.min(radius, index, values.length - 1 - index);
    let total = 0;
    let weightTotal = 0;

    for (let offset = -reach; offset <= reach; offset += 1) {
      const weight = Math.exp((-offset * offset) / (2 * sigmaSamples * sigmaSamples));
      total += values[index + offset] * weight;
      weightTotal += weight;
    }

    smoothed[index] = total / weightTotal;
  }

  return smoothed;
}

function createTrack() {
  return { x: [], y: [], height: [], pressure: [] };
}

function appendSample(track, x, y, height, pressure) {
  track.x.push(x);
  track.y.push(y);
  track.height.push(height);
  track.pressure.push(pressure);
}

/**
 * How far the hand bears down, from -1 to 1. It follows downstrokes gradually, so it is still light over the top of a letter
 * and heaviest near the bottom. Speed is in mm per second, upwards.
 */
export function bearDown(bearing, verticalSpeed, seconds) {
  const downstroke = Math.max(-1, Math.min(1, -verticalSpeed / 60));

  return bearing + (downstroke - bearing) * Math.min(1, seconds / BEARING_DOWN_SECONDS);
}

export function pressWith(settings, sway) {
  return Math.max(0.04, Math.min(1, settings.pressure * (1 + sway * settings.pressureVariation * 1.6)));
}

function appendPenDown(track, wantedPath, settings, random, seed) {
  const { looseness } = settings;
  const path = looseness > 0 ? closeLoosely(wantedPath, looseness, random) : wantedPath;
  const plan = findStrokeBoundaries(path);
  const strokes = planStrokes(path, settings, random, plan);
  const aimed = looseness > 0 ? aimStrokes(path, plan.boundaries, looseness, random) : null;
  let moving = 0;

  for (const stroke of strokes) {
    moving = Math.max(moving, stroke.end);
  }

  // The nib rests for a moment as it lands and before it lifts, which is where ink pools.
  const landing = 0.018 + Math.abs(random.normal()) * 0.012 * settings.hesitation;
  const leaving = 0.012 + Math.abs(random.normal()) * 0.014 * settings.hesitation;
  const total = landing + moving + leaving;
  const count = Math.max(4, Math.ceil(total * SAMPLES_PER_SECOND));
  let xs = new Float32Array(count);
  let ys = new Float32Array(count);

  for (let index = 0; index < count; index += 1) {
    const time = index / SAMPLES_PER_SECOND - landing;
    const place = aimed ? addUpStrokes(path, strokes, aimed, looseness, Math.max(0, time)) : followPath(path, strokes, Math.max(0, time));

    xs[index] = place.x;
    ys[index] = place.y;
  }

  // A hand cannot change direction instantly, so fast corners get rounded.
  const cornerSamples = (settings.cornerCutting / 1000) * SAMPLES_PER_SECOND;
  xs = smoothOverTime(xs, cornerSamples);
  ys = smoothOverTime(ys, cornerSamples);

  const habit = createSmoothNoise(path.pressureSeed);
  const mood = createSmoothNoise(seed);
  let bearing = 0;

  for (let index = 0; index < count; index += 1) {
    const time = index / SAMPLES_PER_SECOND;
    const previous = Math.max(0, index - 3);
    const verticalSpeed = ((ys[index] - ys[previous]) / Math.max(1, index - previous)) * SAMPLES_PER_SECOND;

    bearing = bearDown(bearing, verticalSpeed, 1 / SAMPLES_PER_SECOND);

    const rampIn = Math.min(1, (time + 0.006) / 0.035);
    const rampOut = Math.min(1, (total - time + 0.004) / 0.03);
    const sway = habit(time * 5.1) * 0.3 + mood(time * 2.3) * 0.08 + bearing * settings.downstrokes;

    appendSample(track, xs[index], ys[index], 0, pressWith(settings, sway) * rampIn * rampOut);
  }
}

function appendPenUp(track, to, pause, settings) {
  const last = track.x.length - 1;
  const fromX = track.x[last];
  const fromY = track.y[last];
  const fromHeight = track.height[last];
  const distance = Math.hypot(to.x - fromX, to.y - fromY);
  const duration = (0.1 + 0.055 * Math.sqrt(distance)) / Math.sqrt(settings.pace) + pause;
  const peak = Math.min(11, 1.1 + distance * 0.13 + pause * 4);
  const count = Math.ceil(duration * SAMPLES_PER_SECOND);

  for (let index = 1; index <= count; index += 1) {
    const t = index / count;

    // Arm movements through the air leave quickly and settle slowly.
    const skewed = Math.pow(t, 0.82);
    const eased = skewed * skewed * skewed * (10 - 15 * skewed + 6 * skewed * skewed);
    const arc = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.8) * peak;

    appendSample(
      track,
      fromX + (to.x - fromX) * eased,
      fromY + (to.y - fromY) * eased,
      Math.max(0, fromHeight * (1 - eased) + to.height * eased + arc),
      0,
    );
  }
}

function chooseHand(path, settings) {
  const hand = { ...settings, ...path.tool };

  return path.isDrawing ? { ...hand, looseness: hand.drawingLooseness, fluency: hand.drawingFluency } : hand;
}

/** The whole performance, sampled at a fixed rate so it can be replayed exactly. */
export function performPaths(paths, settings, page, seed) {
  const random = createRandom(seed + 101);
  const track = createTrack();
  const rest = { x: page.width * 0.4, y: -page.height * 0.36, height: 24 };

  const tools = [];
  let tool = null;

  appendSample(track, rest.x, rest.y, rest.height, 0);

  for (const path of paths) {
    if (path.tool !== tool) {
      tool = path.tool;
      tools.push({ from: (track.x.length - 1) / SAMPLES_PER_SECOND, tool });
    }

    const start = { x: path.xs[0], y: path.ys[0], height: 0 };

    appendPenUp(track, start, path.pauseBefore, settings);
    appendPenDown(track, path, chooseHand(path, settings), random, seed + Math.round(path.xs[0] * 100));
  }

  appendPenUp(track, rest, 0.25, settings);

  return {
    x: Float32Array.from(track.x),
    y: Float32Array.from(track.y),
    height: Float32Array.from(track.height),
    pressure: Float32Array.from(track.pressure),
    tools,
    duration: (track.x.length - 1) / SAMPLES_PER_SECOND,
  };
}

/** Plays the highlighter after the writing. `highlightFrom` is when the pens change over. */
export function joinPerformances(writing, highlighting) {
  const tools = [...writing.tools, { from: writing.duration, tool: null }];

  for (const { from, tool } of highlighting.tools) {
    tools.push({ from: from + writing.x.length / SAMPLES_PER_SECOND, tool });
  }

  const joined = { highlightFrom: writing.duration, tools };

  for (const channel of ["x", "y", "height", "pressure"]) {
    joined[channel] = new Float32Array(writing[channel].length + highlighting[channel].length);
    joined[channel].set(writing[channel]);
    joined[channel].set(highlighting[channel], writing[channel].length);
  }

  joined.duration = (joined.x.length - 1) / SAMPLES_PER_SECOND;

  return joined;
}

/** Adds the small involuntary shake of a hand, centred on about 8 Hz. */
export function createTremor(seed) {
  const drift = createSmoothNoise(seed + 301);

  return function tremorAt(time, amplitude) {
    const swell = 0.65 + 0.35 * drift(time * 1.7);
    const phase = time * Math.PI * 2 * 8 + drift(time * 2.1 + 80) * 2.5;

    return {
      x: amplitude * swell * (Math.sin(phase) * 0.7 + drift(time * 19) * 0.5),
      y: amplitude * swell * (Math.cos(phase * 1.07 + 1.3) * 0.7 + drift(time * 17 + 120) * 0.5),
    };
  };
}
