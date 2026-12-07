import { createPenPath } from "./pen-path.js";
import { createRandom } from "./random.js";
import { toLinearColor } from "./settings.js";

const FULL_FILM = 0.34;
const TIP_ANGLE = (79 * Math.PI) / 180;

/** A felt chisel tip: the same width whatever the pressure, with a thin, even layer of fluorescent ink. */
export const highlighter = {
  id: "highlighter",
  label: "Highlighter",

  footprint(settings) {
    const across = settings.highlightWidth / 2;

    return { across, along: across * 0.22, dwell: 1, angle: TIP_ANGLE };
  },

  delivery(settings) {
    const inkAbsorbance = [];

    for (const channel of toLinearColor(settings.highlightColor)) {
      inkAbsorbance.push(-Math.log(Math.max(channel, 0.02)) / FULL_FILM);
    }

    return {
      inkAbsorbance,
      fluorescence: settings.fluorescence,
      streaks: 0.65,
      fullFilm: FULL_FILM,
      feedRate: 190,
      liquidShare: 1,
      skipping: settings.tooth * 0.35,
      impression: 0.05,
    };
  },
};

/** Sweeps over a few neighbouring words at a time, as someone marking up notes would. */
export function layOutHighlights(words, settings, seed) {
  const random = createRandom(seed + 401);
  const sweeps = [];
  let next = words.length > 4 ? 1 : 0;

  while (next < words.length) {
    const first = words[next];
    const wanted = words.length > 4 ? Math.round(random.between(2, 3.4)) : words.length;
    let last = first;
    let taken = 1;

    while (taken < wanted && words[next + taken]?.line === first.line) {
      last = words[next + taken];
      taken += 1;
    }

    const from = { x: first.left - random.between(0.4, 1.4), y: first.baseline + first.xHeight * random.between(0.48, 0.6) };
    const to = { x: last.right + random.between(0.2, 1.6), y: last.baseline + last.xHeight * random.between(0.48, 0.6) };
    const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 + random.between(-0.25, 0.25) };

    sweeps.push(createPenPath([from, middle, to], { pressureSeed: seed + next, pauseBefore: 0.3, detail: settings.highlightWidth }));
    next += taken + Math.round(words.length > 20 ? random.between(8, 16) : random.between(2, 4));
  }

  return sweeps;
}
