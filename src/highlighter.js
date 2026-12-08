import { createPenPath } from "./pen-path.js";
import { createRandom } from "./random.js";
import { toLinearColor } from "./settings.js";

const FULL_FILM = 0.34;
/** Dry ink looks deeper than its dye alone, because light crosses it more than once. This makes one sweep the colour in the picker. */
const DRY_DEPTH = 1.4;
const TIP_ANGLE = (79 * Math.PI) / 180;

/**
 * Wet felt goes on seeping while it rests, so ends come out darker. Film units a second.
 * It also lifts dried ink and lets it go again, both as shares a second.
 */
const SEEPAGE = 2.5;
const FASTEST_LIFTING = 50;
const RELEASING = 5;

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
      inkAbsorbance.push(-Math.log(Math.max(channel, 0.02)) / FULL_FILM / DRY_DEPTH);
    }

    return {
      inkAbsorbance,
      dose: FULL_FILM,
      fluorescence: settings.fluorescence,
      streaks: 0.65,
      fullFilm: FULL_FILM,
      feedRate: 190,
      felt: { seepage: SEEPAGE, lifting: FASTEST_LIFTING * settings.smearing, releasing: RELEASING },
      pressureFlow: 0,
      liquidShare: 1,
      skipping: settings.tooth * 0.35,
      impression: 0.05,
      cover: null,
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
    const points = [from];

    for (const share of [0.25, 0.5, 0.75]) {
      points.push({
        x: from.x + (to.x - from.x) * share,
        y: from.y + (to.y - from.y) * share + random.between(-0.05, 0.05) * settings.highlightWidth,
      });
    }

    points.push(to);

    sweeps.push(createPenPath(points, { pressureSeed: seed + next, pauseBefore: 0.3, detail: settings.highlightWidth }));
    next += taken + Math.round(words.length > 20 ? random.between(8, 16) : random.between(2, 4));
  }

  return sweeps;
}
