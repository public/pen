import { HIGHLIGHTER_TIP } from "../simulation/felt-nib.js";
import { LEADS } from "../simulation/pencil.js";

/** A highlighter moves slowly and evenly, and writes nothing readable in small letters. */
export const HIGHLIGHTER_HAND = { pace: 0.6, pressureVariation: 0, letterSize: 14 };

/**
 * `short` is the name where the tool is named already.
 * Pens and papers are chosen separately. Each starts from the default settings of its own kind and leaves the other alone,
 * along with the light and the view.
 */
export const PEN_PRESETS = [
  { name: "Water brush", values: { wetTool: "water" } },
  { name: "Smudge", values: { pen: "smudge" } },
  { name: "Blow", values: { wetTool: "blow" } },
  { name: "Eraser", values: { pen: "eraser" } },
  { name: "Royal blue", values: {} },
  {
    name: "Teal, red sheen", short: "Red sheen",
    values: {
      inkColor: "#00aabf", strength: 1.05, thickColor: "#4f86a9", sheen: 0.95, sheenColor: "#e0284a", dryingTime: 13, edgeDarkening: 0.15, soaking: 0.67, spreading: 0.67,
      nibWidth: 0.95, flow: 0.45, flex: 0.3, letterSize: 6,
    },
  },
  {
    name: "Flex nib, iron gall", short: "Flex nib",
    values: {
      inkColor: "#2b2a33", strength: 0.85, thickColor: "#808080", sheen: 0, dyeSplit: 0.1, edgeDarkening: 0.3, nibWidth: 0.5, flex: 1.35, flow: 0.2,
      pressureVariation: 1, slant: 24, pace: 0.8, letterSize: 6,
    },
  },
  {
    name: "Broad stub, burgundy", short: "Broad stub",
    values: {
      inkColor: "#7c1233", strength: 0.75, thickColor: "#7c748f", sheen: 0.15, sheenColor: "#a88a2c", edgeDarkening: 0.2, nibWidth: 1.6, stub: 1, nibAngle: 52, flex: 0.1, flow: 0.25,
      slant: 4, pace: 0.75, letterSize: 8,
    },
  },
  { name: "Wet nib, dark blue", short: "Wet nib", values: { inkColor: "#15307e", strength: 1, thickColor: "#ae5d73", sheen: 0, dyeSplit: 0.85, nibWidth: 0.7, flow: 0.45, pace: 1.25 } },
  { name: "Blue-black", values: { inkColor: "#1c2536", strength: 1, sheen: 0, edgeDarkening: 0.05, letterSize: 6 } },
  {
    name: "Violet, gold shimmer", short: "Shimmer",
    values: {
      inkColor: "#4b2a86", strength: 1.15, thickColor: "#8041be", sheen: 0.3, sheenColor: "#c79a3a", shimmer: 0.85, dryingTime: 10, nibWidth: 1.2, stub: 0.6, flow: 0.38, letterSize: 7,
    },
  },
  { name: "Embossing tool", values: { pen: "embossing-tool", inkColor: "#d9d4c6", sheen: 0, recedingAngle: 0, nibWidth: 1.4, pressure: 0.8, pressureVariation: 0.3, letterSize: 8 } },
  { name: "Rollerball, black", short: "Black", values: describeRollerball("#17171c") },
  { name: "Rollerball, blue", short: "Blue", values: describeRollerball("#5f86d8") },
  { name: "Gel, blue", short: "Blue", values: describeGel("#1b368f") },
  { name: "Gel, black", short: "Black", values: describeGel("#1a1a1f") },
  { name: "Gel, red", short: "Red", values: describeGel("#c9252d") },
  { name: "Gel, orange", short: "Orange", values: describeGel("#ef7d1a") },
  { name: "Gel, green", short: "Green", values: describeGel("#17804a") },
  { name: "Gel, turquoise", short: "Turquoise", values: describeGel("#0fa3b1") },
  { name: "Gel, purple", short: "Purple", values: describeGel("#6d3bb0") },
  { name: "Gel, pink", short: "Pink", values: describeGel("#e0478f") },
  { name: "Gel, white", short: "White", values: { ...describeGel("#f6f5f0"), opacity: 0.9, nibWidth: 0.7, flow: 0.4 } },
  { name: "Felt tip, green", short: "Green", values: describeFeltTip("#12805a") },
  { name: "Felt tip, red", short: "Red", values: describeFeltTip("#d4342c") },
  { name: "Felt tip, blue", short: "Blue", values: describeFeltTip("#2456c8") },
  { name: "Fineliner, black", short: "Fineliner", values: { ...describeFeltTip("#1b1b20"), nibWidth: 0.4 } },
  { name: "Highlighter, yellow", short: "Highlighter", nameInLink: "yellow-highlighter", values: describeHighlighter("#f3f768") },
  { name: "Highlighter, pink", short: "Highlighter", nameInLink: "pink-highlighter", values: describeHighlighter("#ff9ccb") },
  ...Object.keys(LEADS).map((lead) => ({ name: `Pencil, ${lead}`, short: lead, values: describePencil(lead) })),
  ...Object.entries({ Red: "#d8202e", Orange: "#f07a18", Yellow: "#f5d000", Green: "#1f9448", Blue: "#2350b8", Violet: "#6a3a9c", Brown: "#7a4a28", Black: "#26232a" })
    .map(([name, inkColor]) => ({ name: `Pencil, ${name.toLowerCase()}`, short: name, values: describeColouredPencil(inkColor) })),
  ...Object.entries({ Red: "#c8152a", Orange: "#ee6a12", Yellow: "#f5c800", Green: "#1f8a3f", Blue: "#1c3f9e", Black: "#26211f", White: "#f8f6ef" })
    .map(([name, inkColor]) => ({ name: `Crayon, ${name.toLowerCase()}`, short: name, values: describeCrayon(inkColor, "artist") })),
  ...Object.entries({ Red: "#d4202f", Yellow: "#f7d21a", Blue: "#2457c0" })
    .map(([name, inkColor]) => ({ name: `School crayon, ${name.toLowerCase()}`, short: `School ${name.toLowerCase()}`, values: describeCrayon(inkColor, "school") })),
];

/** Graphite has none of what an ink has. */
function describePencil(lead) {
  return { pen: "pencil", lead, nibWidth: 0.5, sheen: 0, recedingAngle: 0, letterSize: 7 };
}

function describeColouredPencil(inkColor) {
  return { pen: "coloured-pencil", inkColor, nibWidth: 0.8, sheen: 0, recedingAngle: 0, letterSize: 8 };
}

function describeCrayon(inkColor, wax) {
  return { pen: "crayon", wax, inkColor, nibWidth: 3, sheen: 0, recedingAngle: 0, letterSize: 14 };
}

function describeRollerball(inkColor) {
  return { pen: "rollerball", inkColor, strength: 1, thickColor: "#808080", sheen: 0, dyeSplit: 0, recedingAngle: 0, dryingTime: 4, soaking: 1.6, nibWidth: 0.5, flow: 0.4 };
}

/** Gel is too thick to spread through paper, whatever the paper. */
function describeGel(inkColor) {
  return {
    pen: "gel", inkColor, opacity: 0.92, strength: 1, thickColor: "#808080", sheen: 0, dyeSplit: 0, recedingAngle: 0, dryingTime: 8, soaking: 0.8, spreading: 0, nibWidth: 0.45, flow: 0.3,
  };
}

/** Dye in water, which dries fast and soaks in. */
function describeFeltTip(inkColor) {
  return { ...describeRollerball(inkColor), pen: "felt-tip", nibWidth: 1.1, soaking: 1.2, dryingTime: 3, letterSize: 7 };
}

/** Its ink is about as thin as that of a rollerball. */
function describeHighlighter(highlightColor) {
  return { ...describeRollerball("#17171c"), ...HIGHLIGHTER_HAND, ...HIGHLIGHTER_TIP, pen: "highlighter", nibWidth: 5, highlightWidth: 5, inkColor: highlightColor, highlightColor, fluorescence: 0.8, soaking: 1, dryingTime: 3.5 };
}

export const PEN_PRESET_KEYS = [
  "pen", "lead", "wax", "opacity", "nibWidth", "stub", "nibAngle", "tipThickness", "corners", "flex", "flow", "feedSpeed", "pressureFlow", "skipping", "impression", "inkColor", "strength", "deepening", "thickColor", "dryingTime",
  "recedingAngle", "edgeDarkening", "dyeSplit", "soaking", "spreading", "sheen", "sheenColor", "shimmer", "highlightWords", "highlightColor", "highlightWidth", "fluorescence", "smearing",
  "pressure", "pressureVariation", "downstrokes", "slant", "pace", "letterSize", "wetTool",
];
