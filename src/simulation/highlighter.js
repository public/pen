import { describeCrushing } from "./crushed-fibres.js";
import { HARDEST_WRITING, describeFelt, findFeltFootprint } from "./felt-nib.js";
import { toLinearColor } from "./ink-properties.js";

const FULL_FILM = 0.34;
/** Dry ink looks deeper than its dye alone, because light crosses it more than once. This makes one sweep the colour in the picker. */
const DRY_DEPTH = 1.4;

/**
 * Wet felt goes on seeping while it rests, so ends come out darker. Film units a second.
 * It also lifts dried ink, as a share a second.
 */
const SEEPAGE = 2.5;
const FASTEST_LIFTING = 50;

/** A felt nib with a lot of thin, fluorescent ink. It is cut to a broad edge, unless its settings say otherwise. */
export const highlighter = {
  id: "highlighter",
  label: "Highlighter",
  band: true,

  footprint: findFeltFootprint,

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
      felt: describeFelt(settings, { seepage: SEEPAGE, fastestLifting: FASTEST_LIFTING }),
      pressureFlow: 0,
      liquidShare: 1,
      skipping: settings.tooth * 0.35,
      crushing: describeCrushing({ ...settings, impression: 1 }, HARDEST_WRITING, { isSoft: true }),
      cover: null,
    };
  },
};
