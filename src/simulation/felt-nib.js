/** The nib that felt tips and highlighters share: a piece of felt, cut round or to a flat edge. What sets the two pens apart is their ink. */

/** A tip at most this thick, as a share of its width, is a firm edge that pressing does not widen. */
const FIRM = 0.22;
/** How much wider a round tip gets from no pressure to full. It gives less the flatter it is. */
const GIVE = 0.36;
/** How soon felt lets go of the ink it picked up, as a share a second. A guess. */
const RELEASING = 5;

/** N, at full pressure, as with a rolling ball. A guess. */
export const HARDEST_WRITING = 2;

/** How a highlighter is cut, and how it is held. */
export const HIGHLIGHTER_TIP = { tipThickness: FIRM, nibAngle: 11 };

export function findFeltFootprint({ nibWidth, tipThickness, nibAngle }, pressure) {
  const softness = Math.max(0, (tipThickness - FIRM) / (1 - FIRM));
  const across = (nibWidth / 2) * (1 + GIVE * softness * (pressure - 0.5));

  return { across, along: across * tipThickness, dwell: 1, angle: ((90 - nibAngle) * Math.PI) / 180 };
}

/** What felt does to the paper: ink seeps from it while it rests, in film units a second, and it lifts dried ink, as a share a second. */
export function describeFelt({ smearing }, { seepage, fastestLifting }) {
  return { seepage, lifting: fastestLifting * smearing, releasing: RELEASING, scrubbing: 1 };
}

/**
 * Pens from before nibs had a tip thickness and corners: a highlighter always had an edge, a felt tip was always round,
 * and corners followed the shape of the tip.
 */
export function nameNib(settings) {
  if (!settings?.pen || (settings.tipThickness !== undefined && settings.corners !== undefined)) {
    return settings;
  }

  return {
    corners: 0,
    ...settings,
    ...(settings.tipThickness === undefined && { tipThickness: 1, ...(settings.pen === "highlighter" && HIGHLIGHTER_TIP) }),
    // Your own pen, kept while an example draws with another.
    ...(settings.ownPen && { ownPen: nameNib(settings.ownPen) }),
  };
}

/** What changes about the settings of a pen that writes when the highlighter goes over its words. */
export function describeWordHighlighter({ highlightWidth, highlightColor }) {
  return { ...HIGHLIGHTER_TIP, corners: 0, nibWidth: highlightWidth, inkColor: highlightColor };
}
