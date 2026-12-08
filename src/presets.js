/**
 * Pens and papers are chosen separately. Each starts from the default settings of its own kind and leaves the other alone,
 * along with the light and the view.
 */
export const PEN_PRESETS = [
  { name: "Royal blue", values: {} },
  {
    name: "Teal, red sheen",
    values: {
      inkColor: "#00aabf", strength: 1.05, thickColor: "#4f86a9", sheen: 0.95, sheenColor: "#e0284a", dryingTime: 13, edgeDarkening: 0.15, soaking: 0.67, spreading: 0.67,
      nibWidth: 0.95, flow: 0.45, flex: 0.3, letterSize: 6,
    },
  },
  {
    name: "Flex nib, iron gall",
    values: {
      inkColor: "#2b2a33", strength: 0.85, thickColor: "#808080", sheen: 0, dyeSplit: 0.1, edgeDarkening: 0.3, nibWidth: 0.5, flex: 1.35, flow: 0.2,
      pressureVariation: 1, slant: 24, pace: 0.8, letterSize: 6,
    },
  },
  {
    name: "Broad stub, burgundy",
    values: {
      inkColor: "#7c1233", strength: 0.75, thickColor: "#7c748f", sheen: 0.15, sheenColor: "#a88a2c", edgeDarkening: 0.2, nibWidth: 1.6, stub: 1, nibAngle: 38, flex: 0.1, flow: 0.25,
      slant: 4, pace: 0.75, letterSize: 8,
    },
  },
  { name: "Wet nib, dark blue", values: { inkColor: "#15307e", strength: 1, thickColor: "#ae5d73", sheen: 0, dyeSplit: 0.85, nibWidth: 0.7, flow: 0.45, pace: 1.25 } },
  { name: "Blue-black", values: { inkColor: "#1c2536", strength: 1, sheen: 0, edgeDarkening: 0.05, letterSize: 6 } },
  {
    name: "Violet, gold shimmer",
    values: {
      inkColor: "#4b2a86", strength: 1.15, thickColor: "#8041be", sheen: 0.3, sheenColor: "#c79a3a", shimmer: 0.85, dryingTime: 10, nibWidth: 1.2, stub: 0.6, flow: 0.38, letterSize: 7,
    },
  },
  { name: "Dry pen, dents only", values: { flow: 0, inkColor: "#d9d4c6", nibWidth: 0.5, flex: 0.1, skipping: 0, pressure: 0.85, impression: 2.4, letterSize: 6 } },
  { name: "Rollerball, black", values: describeRollerball("#17171c") },
  { name: "Rollerball, blue", values: describeRollerball("#5f86d8") },
  { name: "Gel, blue", values: describeGel("#1b368f") },
  { name: "Gel, pink", values: describeGel("#e0478f") },
  { name: "Gel, white", values: { ...describeGel("#f6f5f0"), opacity: 0.9, nibWidth: 0.7, flow: 0.4 } },
  { name: "Highlighter, yellow", values: { ...describeRollerball("#17171c"), soaking: 1, dryingTime: 3.5, highlight: true } },
  { name: "Highlighter, pink", values: { ...describeRollerball("#5f86d8"), soaking: 1, dryingTime: 3.5, highlight: true, highlightColor: "#ff9ccb" } },
];

function describeRollerball(inkColor) {
  return { pen: "rollerball", inkColor, strength: 1, thickColor: "#808080", sheen: 0, dyeSplit: 0, recedingAngle: 0, dryingTime: 4, soaking: 1.6, nibWidth: 0.5, flow: 0.4 };
}

/** Gel is too thick to spread through paper, whatever the paper. */
function describeGel(inkColor) {
  return {
    pen: "gel", inkColor, opacity: 0.92, strength: 1, thickColor: "#808080", sheen: 0, dyeSplit: 0, recedingAngle: 0, dryingTime: 8, soaking: 0.8, spreading: 0, nibWidth: 0.45, flow: 0.3,
  };
}

const SMOOTH = { absorbency: 0.12, feathering: 0.03, wicking: 0.04, pressing: 1, mottle: 0.75, fibres: 0.15 };

export const PAPER_PRESETS = [
  { name: "Cream office", values: {} },
  { name: "Smooth notebook", values: { ...SMOOTH, paperColor: "#faf9f5" } },
  {
    name: "Cheap notepad",
    values: { paperColor: "#eceadf", ruling: "lines", absorbency: 0.85, feathering: 0.4, wicking: 0.06, whiskers: 0.25, fibres: 0.95, pressing: 0, mottle: 1.1, scatter: 0.055 },
  },
  {
    name: "Washi",
    values: {
      paperColor: "#e6dfd1", paperWeight: 45, absorbency: 0.6, feathering: 0.3, wicking: 0.12, whiskers: 0.45, tooth: 0.65, toothSize: 0.14, pressing: 0, mottle: 2.2,
      fibreLength: 3, fibreWidth: 20, fibreAlignment: 0.2, fibres: 1, strands: 0.8, scatter: 0.17,
    },
  },
  { name: "Antique laid", values: { paperColor: "#eee3c9", tooth: 0.55, pressing: 0.2, fibres: 0.5, laid: 0.45 } },
  { name: "Navy", values: { ...SMOOTH, paperColor: "#1d2a44", pressing: 0.6 } },
];

export const PEN_PRESET_KEYS = [
  "pen", "opacity", "nibWidth", "stub", "nibAngle", "flex", "flow", "feedSpeed", "pressureFlow", "skipping", "impression", "inkColor", "strength", "deepening", "thickColor", "dryingTime",
  "recedingAngle", "edgeDarkening", "dyeSplit", "soaking", "spreading", "sheen", "sheenColor", "shimmer", "highlight", "highlightColor", "highlightWidth", "fluorescence", "smearing",
  "pressure", "pressureVariation", "downstrokes", "slant", "pace", "letterSize",
];
export const PAPER_PRESET_KEYS = [
  "paperColor", "ruling", "absorbency", "feathering", "wicking", "whiskers", "tooth", "toothSize", "paperWeight", "pressing", "mottle", "fibreLength", "fibreWidth", "fibreAlignment",
  "fibres", "strands", "laid", "gloss", "softness", "scatter",
];

/**
 * A pen on a paper, with the changes that were matched to photos of that pair. Only the visual tests use these, so that
 * their results can be compared from one version to the next.
 */
const MATCHED_PAIRS = [
  { name: "Royal blue", pen: "Royal blue", paper: "Cream office", matched: {} },
  { name: "Teal, red sheen", pen: "Teal, red sheen", paper: "Smooth notebook", matched: { paperColor: "#fbfaf4", absorbency: 0.08, feathering: 0.02, fibres: 0.1 } },
  { name: "Flex nib, iron gall", pen: "Flex nib, iron gall", paper: "Antique laid", matched: {} },
  { name: "Broad stub, burgundy", pen: "Broad stub, burgundy", paper: "Smooth notebook", matched: { paperColor: "#faf6ec", absorbency: 0.17, feathering: 0.07, wicking: 0.08, fibres: 0.3 } },
  { name: "Cheap notepad", pen: "Wet nib, dark blue", paper: "Cheap notepad", matched: { dryingTime: 4 } },
  { name: "Washi, blue-black", pen: "Blue-black", paper: "Washi", matched: {} },
  { name: "Violet, gold shimmer", pen: "Violet, gold shimmer", paper: "Smooth notebook", matched: { paperColor: "#fbf8f1", fibres: 0.3 } },
  { name: "Dry pen, dents only", pen: "Dry pen, dents only", paper: "Smooth notebook", matched: { paperColor: "#f5f0e3", absorbency: 0.17, feathering: 0.07, wicking: 0, fibres: 0.3, softness: 0.85 } },
  { name: "Rollerball, black", pen: "Rollerball, black", paper: "Smooth notebook", matched: { absorbency: 0.2, wicking: 0.06 } },
  { name: "Rollerball, blue", pen: "Rollerball, blue", paper: "Smooth notebook", matched: { absorbency: 0.2, wicking: 0.06 } },
  { name: "Gel, blue", pen: "Gel, blue", paper: "Smooth notebook", matched: { absorbency: 0.1, feathering: 0 } },
  { name: "Gel, pink", pen: "Gel, pink", paper: "Smooth notebook", matched: { absorbency: 0.1, feathering: 0 } },
  { name: "Gel, white on navy", pen: "Gel, white", paper: "Navy", matched: { absorbency: 0.1, feathering: 0 } },
  { name: "Highlighter, yellow", pen: "Highlighter, yellow", paper: "Smooth notebook", matched: { absorbency: 0.17, feathering: 0.07 } },
  { name: "Highlighter, pink", pen: "Highlighter, pink", paper: "Smooth notebook", matched: { ruling: "lines", absorbency: 0.17, feathering: 0.07 } },
];

function combine({ name, pen, paper, matched }) {
  const { values: penValues } = PEN_PRESETS.find((preset) => preset.name === pen);
  const { values: paperValues } = PAPER_PRESETS.find((preset) => preset.name === paper);

  // The matched numbers already include how far each ink soaks in and spreads.
  return { name, values: { ...penValues, ...paperValues, soaking: 1, spreading: 1, impression: 1, ...matched } };
}

export const LOOKS = MATCHED_PAIRS.map(combine);
