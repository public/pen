// A film of the coloured pelican on washi, for posting:
//   node visual-tests/ink-bench/run.js --film --plan pelican-film --grid 4608 --finer 2 --width 1920 --plain --out folder

import { findExample } from "../../src/hand/examples.js";

const SKETCH = "coloured-pelican";
const PLANNED_PER_SECOND = 10;
/** Around the pen, in mm, so that lines never run along the edge of the picture. */
const MARGIN = 10;
const CLOSEST = 2.1;
/** In seconds of film. */
const LOOK_AROUND = 3;
const STEADINESS = 1.6;
const PULL_BACK = 5;
const ENDING = 6;

export const look = "Washi, blue-black";
export const shape = { width: 132, height: 99 };
export const speed = 2;
export const settings = {
  ...findExample(SKETCH).pen,
  content: "sketch",
  sketch: SKETCH,
  paperColor: "#efe8da",
  lightAzimuth: 135,
  lightElevation: 30,
  lightSize: 0.25,
  brightness: 1.14,
  warmth: 0.42,
  fill: 0.72,
};

function ease(share) {
  const clamped = Math.min(1, Math.max(0, share));

  return clamped * clamped * clamped * (clamped * (clamped * 6 - 15) + 10);
}

/** Where the camera would have to be to see everything drawn around this moment. */
function frameAround(pen, index, reach) {
  const box = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };

  for (const { x, y, down } of pen.slice(Math.max(0, index - reach), index + reach + 1)) {
    if (down) {
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x);
      box.bottom = Math.min(box.bottom, y);
      box.top = Math.max(box.top, y);
    }
  }

  if (box.left > box.right) {
    return { x: 0, y: 0, closeness: 0 };
  }

  const zoom = Math.min(CLOSEST, shape.width / (box.right - box.left + 2 * MARGIN), shape.height / (box.top - box.bottom + 2 * MARGIN));

  return { x: (box.left + box.right) / 2, y: (box.bottom + box.top) / 2, closeness: Math.log(Math.max(1, zoom)) };
}

function smooth(frames, index, spread) {
  const sum = { x: 0, y: 0, closeness: 0 };
  let total = 0;

  for (let offset = -3 * spread; offset <= 3 * spread; offset += 1) {
    const frame = frames[Math.min(frames.length - 1, Math.max(0, index + offset))];
    const weight = Math.exp(-0.5 * (offset / spread) ** 2);

    sum.x += frame.x * weight;
    sum.y += frame.y * weight;
    sum.closeness += frame.closeness * weight;
    total += weight;
  }

  return { x: sum.x / total, y: sum.y / total, closeness: sum.closeness / total };
}

/** Returns how long the film is, and the view and light at each moment of it. */
export function direct(playground) {
  const drawing = playground.playedDuration / speed;
  const seconds = drawing + ENDING;
  const pen = [];

  for (let time = 0; time <= drawing; time += 1 / PLANNED_PER_SECOND) {
    const { x, y, height } = playground.readPerformance(time * speed);

    pen.push({ x, y, down: height <= 0 });
  }

  const frames = pen.map((_, index) => frameAround(pen, index, LOOK_AROUND * PLANNED_PER_SECOND));
  const steady = frames.map((_, index) => smooth(frames, index, STEADINESS * PLANNED_PER_SECOND));

  function shotAt(time) {
    const position = Math.min(steady.length - 1.001, time * PLANNED_PER_SECOND);
    const index = Math.floor(position);
    const share = position - index;
    const [from, to] = [steady[index], steady[index + 1]];
    const staying = 1 - ease((time - (drawing - PULL_BACK)) / PULL_BACK);
    const zoom = Math.exp((from.closeness + (to.closeness - from.closeness) * share) * staying);
    const { x, y } = playground.limitView({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }, zoom);

    return {
      view: { x, y, zoom },
      // The light comes slowly round, then sinks at the end so the paper stands out.
      light: {
        lightAzimuth: settings.lightAzimuth - 40 * (time / seconds),
        lightElevation: settings.lightElevation - 6 * ease((time - drawing) / (ENDING - 1)),
      },
    };
  }

  return { seconds, shotAt };
}
