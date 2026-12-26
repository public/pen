import { USUAL_DOSE, toLinearColor } from "./ink-properties.js";

/**
 * Kinds of wax, set by eye next to photos of swatches. `yields` is how far it gives way to pressure, `leaves` how many microns a full press leaves
 * for each mm that the tip slides, `fullest` the thickest film in microns, and `edge` how gradually its touch ends beside a hollow. `hides` is
 * how strongly a micron scatters light: much in wax full of chalk or titanium white, and little in clear wax. `streaks` come from its worn tip.
 */
export const WAXES = {
  artist: { yields: 2.75, leaves: 11, fullest: 11, edge: 0.16, hides: 0.42, streaks: 0.6 },
  school: { yields: 2.3, leaves: 7, fullest: 8, edge: 0.18, hides: 0.12, streaks: 0.7 },
};

/** No wax takes up all or none of a colour. */
const DARKEST = 0.022;
const PALEST = 0.97;

/** A blunt stick of coloured wax. `settings.wax` is one of WAXES. */
export const crayon = {
  id: "crayon",
  label: "Crayon",

  footprint(settings, pressure) {
    const across = (settings.nibWidth / 2) * (0.92 + 0.16 * pressure);

    return { across, along: across, dwell: 1, angle: 0 };
  },

  delivery(settings) {
    const { leaves, streaks, ...wax } = Object.hasOwn(WAXES, settings.wax) ? WAXES[settings.wax] : WAXES.artist;
    const radius = settings.nibWidth / 2;

    return {
      inkAbsorbance: [0, 0, 0],
      dose: USUAL_DOSE,
      fluorescence: 0,
      streaks,
      streaksPerMm: [3, 12],
      fullFilm: 0,
      feedRate: 0,
      pressureFlow: 0,
      liquidShare: 1,
      skipping: 0,
      crushing: null,
      bending: null,
      cover: null,
      drags: 0.15,
      wax: {
        ...wax,
        // A wide tip takes longer to pass over each bit of paper.
        wear: leaves * 2 * radius * radius,
        absorbs: toLinearColor(settings.inkColor).map((channel) => {
          const own = Math.min(PALEST, Math.max(DARKEST, channel));

          return (1 - own) ** 2 / (2 * own);
        }),
      },
    };
  },
};
