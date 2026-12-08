import { measureSize } from "./fair-line.js";

/**
 * How a pointed pen was taught to press, from Payson, Dunton and Scribner's Manual of Penmanship (1873): only on the way down, growing and
 * fading gradually, heaviest in the middle, and let go before the turn at the bottom.
 */
const STARTS_PRESSING = 0.05;
const PRESSES_FULLY = 0.95;
// A short downstroke has no room to swell: full weight would make a blot of it.
const FULL_SWELL_MM = 9;
const FADE_AT_TURN = 0.5;
const FADE_AT_END = 0.35;
const LIGHTEST = 0.56;
const SMOOTHED_SHARE = 0.04;

function ease(value) {
  const share = Math.min(1, Math.max(0, value));

  return share * share * (3 - 2 * share);
}

function findDownwardness(points, corners) {
  const atCorner = new Set(corners);

  return points.map((_, index) => {
    const before = points[index === 0 || (atCorner.has(index) && index < points.length - 1) ? index : index - 1];
    const after = points[Math.min(points.length - 1, index + 1)];
    const length = Math.hypot(after.x - before.x, after.y - before.y);

    return length > 0 ? (before.y - after.y) / length : 0;
  });
}

function smooth(values, reach) {
  let smoothed = values;

  for (let round = 0; round < 2; round += 1) {
    const before = smoothed;

    smoothed = before.map((_, index) => {
      const first = Math.max(0, index - reach);
      const last = Math.min(before.length - 1, index + reach);
      let sum = 0;

      for (let near = first; near <= last; near += 1) {
        sum += before[near];
      }

      return sum / (last - first + 1);
    });
  }

  return smoothed;
}

/** How hard to press at each of some evenly spaced points. */
export function pressLikeCopybook(points, corners, { pressure, pressureVariation }) {
  const spacing = Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y);
  const size = measureSize(points);
  const downwardness = findDownwardness(points, corners);
  const ends = new Set(corners);
  const swells = new Array(points.length).fill(0);
  let start = 0;

  while (start < points.length) {
    if (downwardness[start] <= STARTS_PRESSING) {
      start += 1;
      continue;
    }

    let end = start;

    while (end + 1 < points.length && downwardness[end + 1] > STARTS_PRESSING && !ends.has(end)) {
      end += 1;
    }

    const count = end - start + 1;
    const fullness = Math.min(1, (count * spacing) / FULL_SWELL_MM);
    const fadeIn = ends.has(start) || ends.has(start - 1) ? FADE_AT_END : FADE_AT_TURN;
    const fadeOut = ends.has(end) ? FADE_AT_END : FADE_AT_TURN;

    for (let index = start; index <= end; index += 1) {
      const share = (index - start + 0.5) / count;
      const heading = ease((downwardness[index] - STARTS_PRESSING) / (PRESSES_FULLY - STARTS_PRESSING));

      swells[index] = fullness * heading * ease(share / fadeIn) * ease((1 - share) / fadeOut);
    }

    start = end + 1;
  }

  const lightest = pressure * LIGHTEST;
  const heaviest = Math.min(1, pressure * (1 + pressureVariation));

  return smooth(swells, Math.max(1, Math.round((size * SMOOTHED_SHARE) / spacing))).map((swell) => lightest + (heaviest - lightest) * swell);
}
