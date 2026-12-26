import { WRITING_PAD, describeBending } from "./bent-sheet.js";
import { describeWax } from "./crayon.js";
import { describeCrushing } from "./crushed-fibres.js";
import { HARDEST_WRITING } from "./pencil.js";

/**
 * Its lead is clear wax with colour in it, as in a school crayon, but harder and with a narrow tip, so it follows the paper more closely, shows
 * finer grain and works some colour into the hollows. Set by eye next to photos of swatches. WAXES says what the numbers mean.
 */
const LEAD = { yields: 2, leaves: 12, fullest: 4.5, edge: 0.7, hides: 0.24, streaks: 0.5, streaksPerMm: [4, 9], ridesOver: 0.3, pushedIn: 0.04 };

export const colouredPencil = {
  id: "coloured-pencil",
  label: "Coloured pencil",

  footprint(settings, pressure) {
    const across = (settings.nibWidth / 2) * (0.92 + 0.16 * pressure);

    return { across, along: across, dwell: 1, angle: 0 };
  },

  delivery(settings) {
    return {
      ...describeWax(LEAD, settings),
      crushing: describeCrushing(settings, HARDEST_WRITING),
      bending: describeBending(settings, settings.nibWidth / 2, HARDEST_WRITING, WRITING_PAD),
    };
  },
};
