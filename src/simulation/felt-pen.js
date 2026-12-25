import { USUAL_DOSE, describeInkAbsorbance } from "./ink-properties.js";

/** Wet felt goes on seeping while it rests, less from a fine tip than from a highlighter. Film units a second. The numbers here are guesses. */
const SEEPAGE = 1.4;
/** It hardly lifts dried ink, as a small tip soon passes. Shares a second. */
const FASTEST_LIFTING = 12;
const RELEASING = 5;

/** A round felt tip with plain dye ink. The felt gives a little, so the line widens when pressed. */
export const feltPen = {
  id: "felt-tip",
  label: "Felt tip",

  footprint(settings, pressure) {
    const across = (settings.nibWidth / 2) * (0.82 + 0.36 * pressure);

    return { across, along: across, dwell: 1, angle: 0 };
  },

  delivery(settings) {
    return {
      inkAbsorbance: describeInkAbsorbance(settings),
      dose: USUAL_DOSE,
      fluorescence: settings.fluorescence ?? 0,
      streaks: 0.22,
      fullFilm: 0.14 + settings.flow * 0.3,
      feedRate: (80 + settings.flow * 90) * settings.feedSpeed,
      felt: { seepage: SEEPAGE, lifting: FASTEST_LIFTING * settings.smearing, releasing: RELEASING, scrubbing: 1 },
      pressureFlow: 0.1 * settings.pressureFlow,
      liquidShare: 0.8,
      skipping: settings.skipping * settings.tooth * 0.4,
      impression: 0.1,
      cover: null,
    };
  },
};
