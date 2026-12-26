import { WRITING_PAD, describeBending } from "./bent-sheet.js";
import { describeCrushing } from "./crushed-fibres.js";
import { USUAL_DOSE } from "./ink-properties.js";

/** N, at full pressure, as with a rolling ball. Pencils were measured on paper from 0.5 to 2.5 N. */
export const HARDEST_WRITING = 2;

/**
 * Hardness of the lead in N per mm², measured on BIC pencils [Archambault et al. 2026]. They found B softer than 2B, at 262 and 332.
 * Those two are swapped here, because a B should be the paler one.
 */
export const LEADS = { "4H": 1100, "2H": 884, HB: 600, B: 332, "2B": 262, "4B": 117, "6B": 50 };

/** The grey of a line drawn with each lead, for pictures that have only one colour for a whole line. */
const GREYS = { "4H": "#b2b2b4", "2H": "#a8a8aa", HB: "#949497", B: "#868689", "2B": "#7a7a7d", "4B": "#66666a", "6B": "#58585c" };

/**
 * Lead rubbed off by an HB at 1 N with a tip 0.5 mm wide, as the share of the paper it would cover if none of it overlapped. Fitted to photos of
 * shaded swatches from 4H to 6B, where HB reflects about 0.3 of what the paper does. The study's own rule makes hard leads far paler than that.
 */
const HB_RUBS_OFF = 2;
/** How much of the difference in hardness shows. In the same swatches 6B leaves about five times what 4H does, though it is 22 times as soft. */
const HARDNESS_SHOWS = 0.55;
/** The share of the paper that a soft lead can cover, and how much less the hardest one can. From swatches pressed as dark as they go. */
const FULLEST = 0.99;
const HARD_IS_PALER = 0.08;

function findLead({ lead }) {
  return Object.hasOwn(LEADS, lead) ? lead : "HB";
}

/** A round tip, worn flat. `settings.lead` is one of LEADS. */
export const pencil = {
  id: "pencil",
  label: "Pencil",

  /** Graphite has no colour to choose. */
  colourOf(settings) {
    return GREYS[findLead(settings)];
  },

  footprint(settings, pressure) {
    const across = (settings.nibWidth / 2) * (0.92 + 0.16 * pressure);

    return { across, along: across, dwell: 1, angle: 0 };
  },

  delivery(settings) {
    const hardness = LEADS[findLead(settings)];

    return {
      inkAbsorbance: [0, 0, 0],
      dose: USUAL_DOSE,
      fluorescence: 0,
      // The worn face of a lead is rough, which leaves fine lines along the stroke. A guess.
      streaks: 0.75,
      streaksPerMm: [5, 11],
      fullFilm: 0,
      feedRate: 0,
      pressureFlow: 0,
      liquidShare: 1,
      skipping: 0,
      crushing: describeCrushing(settings, HARDEST_WRITING),
      bending: describeBending(settings, settings.nibWidth / 2, HARDEST_WRITING, WRITING_PAD),
      cover: null,
      // How hard the tip drags ink that is still wet. A guess.
      drags: 0.25,
      lead: {
        // At full pressure, times half the width of the tip in mm. A wider tip presses less on each bit of paper, but takes longer to pass over it.
        wear: HB_RUBS_OFF * HARDEST_WRITING * (LEADS.HB / hardness) ** HARDNESS_SHOWS * 0.25,
        // Force over area, next to that of a tip 0.5 mm wide.
        squeeze: (0.5 / settings.nibWidth) ** 2,
        fullest: FULLEST * (1 - (HARD_IS_PALER * hardness) / LEADS["4H"]),
      },
    };
  },
};
