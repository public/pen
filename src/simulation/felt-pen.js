import { describeCrushing } from "./crushed-fibres.js";
import { HARDEST_WRITING, describeFelt, findFeltFootprint } from "./felt-nib.js";
import { USUAL_DOSE, describeInkAbsorbance } from "./ink-properties.js";

/** Wet felt goes on seeping while it rests, less from a fine tip than from a highlighter. Film units a second. The numbers here are guesses. */
const SEEPAGE = 1.4;
/** It hardly lifts dried ink, as a small tip soon passes. Shares a second. */
const FASTEST_LIFTING = 12;

/** A felt nib with plain dye ink, round unless it is cut to an edge. */
export const feltPen = {
  id: "felt-tip",
  label: "Felt tip",

  footprint: findFeltFootprint,

  delivery(settings) {
    return {
      inkAbsorbance: describeInkAbsorbance(settings),
      dose: USUAL_DOSE,
      fluorescence: settings.fluorescence ?? 0,
      streaks: 0.22,
      fullFilm: 0.14 + settings.flow * 0.3,
      feedRate: (80 + settings.flow * 90) * settings.feedSpeed,
      felt: describeFelt(settings, { seepage: SEEPAGE, fastestLifting: FASTEST_LIFTING }),
      pressureFlow: 0.1 * settings.pressureFlow,
      liquidShare: 0.8,
      skipping: settings.skipping * settings.tooth * 0.4,
      crushing: describeCrushing({ ...settings, impression: 1 }, HARDEST_WRITING, { isSoft: true }),
      cover: null,
    };
  },
};
