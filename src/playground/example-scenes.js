// What the little examples in the tooltips draw. Everything not mentioned here comes from the current settings.
//
//   draw     "word", "wave" (one line across), "circle" (three of them), "nothing" or "highlight" (a word, then a highlighter over it)
//   text     what to write, and tall: the height of the picture in letter sizes
//            (3.3 unless given)
//   across   width of the sheet in mm for a 0.6 mm nib, and larger for a wider one. By default, one that suits the writing
//   lifeSize keeps that width for every nib
//   samples  values to compare, when the two ends of the slider and its middle say little
//   needs    raised to this, or set to it, when the setting would otherwise do nothing
//   set      always set to this, to make the difference easy to see
//   liquidInk  true when a gel pen would show little of it, so a fountain pen draws instead
//   embosses  true when an embossing tool shows it best
//   names    what to call the samples, for colours. The two least like the current one are shown
//   filter   CSS that makes a faint difference visible. Say so in the note
//   note     describes those changes, where a list of settings would be unclear
//   dry      seconds to wait after the last line. By default, until most ink is dry

/** Only the height of small letters, so a few of them fill the picture. */
const LETTERS = { text: "wave", tall: 1.7 };
/** A slow feed leaves pale ink where the pen is fast and dark ink where it is slow, so movement shows. */
const SHADING = { feedSpeed: 0.8, flow: 0.5 };
const PAPER = { draw: "nothing", across: 5, lifeSize: true, set: { lightElevation: 18, pressing: 0 } };
const CLOSE = { draw: "wave", across: 9 };
const VERY_CLOSE = { draw: "wave", across: 5 };
const LOW_LIGHT = { lightElevation: 22 };
const STUB = { pen: "fountain-pen", stub: 0.9, nibWidth: 1.2 };
/** Ink that is still wet at the end, under a light high enough to be reflected in it. */
const SHINY = { dry: 3, set: { flow: 0.8, absorbency: 0.03, lightElevation: 75 }, needs: { dryingTime: 40 } };
const SHEEN = { flow: 0.9, absorbency: 0.05, lightElevation: 75 };
const HIGHLIGHT = { draw: "highlight", text: "run", tall: 2.4, needs: { highlightWords: true } };

export const EXAMPLE_SCENES = {
  pen: { ...VERY_CLOSE, across: 7, set: { highlightWidth: 1.2 }, note: "a narrow tip for the highlighter" },
  lead: { ...VERY_CLOSE, across: 7, samples: ["4H", "HB", "6B"], set: { pen: "pencil", nibWidth: 0.5 }, dry: 0.5 },
  wax: { ...VERY_CLOSE, across: 16, set: { pen: "crayon", nibWidth: 3, inkColor: "#f5c800" }, dry: 0.5 },
  nibWidth: { draw: "wave", across: 22, lifeSize: true },
  stub: { ...LETTERS, needs: { pen: "fountain-pen", nibWidth: 1.2 }, liquidInk: true },
  corners: { ...VERY_CLOSE, samples: [-1, 0, 1], set: { nibWidth: 1.6 } },
  tipThickness: { ...LETTERS, needs: { pen: "felt-tip", nibWidth: 1.2 } },
  nibAngle: { ...LETTERS, samples: [-90, 0, 90], needs: STUB, liquidInk: true },
  flex: { ...LETTERS, set: { pressureVariation: 1, downstrokes: 1.5 }, needs: { pen: "fountain-pen" }, liquidInk: true },
  flow: { ...LETTERS, liquidInk: true },
  feedSpeed: { ...LETTERS, samples: [0.5, 2, 8], needs: { flow: 0.4 }, liquidInk: true },
  pressureFlow: { ...LETTERS, set: { pressureVariation: 1, downstrokes: 1.5, flex: 0, feedSpeed: 8 }, needs: { pen: "fountain-pen" } },
  impression: { ...CLOSE, samples: [0, 1, 3], set: { ...LOW_LIGHT, pen: "embossing-tool" }, embosses: true },
  skipping: { ...CLOSE, set: { pressing: 0 }, needs: { tooth: 0.9 } },

  inkColor: { ...LETTERS, samples: ["#c22a2a", "#1f7a4c", "#22409a"], names: ["Red", "Green", "Blue"] },
  strength: { ...LETTERS, liquidInk: true },
  opacity: { ...LETTERS, set: { pen: "gel", paperColor: "#1d2540", inkColor: "#f4f2ea" }, note: "white ink on dark paper" },
  deepening: { ...LETTERS, set: { ...SHADING, inkColor: "#2f8fb0", thickColor: "#b04060" }, note: "a turquoise ink that leans to red", liquidInk: true },
  thickColor: { ...LETTERS, samples: ["#ff3010", "#1040ff"], names: ["Red", "Blue"], set: { ...SHADING, inkColor: "#5f86a8" }, needs: { deepening: 2 }, note: "a pale blue ink and strong colour change", liquidInk: true },
  dryingTime: { ...CLOSE, samples: [2, 12, 40], ...SHINY, liquidInk: true },
  recedingAngle: { ...LETTERS, samples: [0, 6, 12], set: { nibWidth: 0.6, stub: 0, absorbency: 0.02, tooth: 0.1, flow: 0.8, strength: 0.4, wicking: 0.02, inkColor: "#3a7fc0" }, note: "a lot of pale ink on paper that soaks up little", needs: { pen: "fountain-pen" } },
  edgeDarkening: { ...VERY_CLOSE, set: { absorbency: 0.03, flow: 0.3, tooth: 0.1, wicking: 0.02, sheen: 0, feedSpeed: 8, strength: 0.4 }, needs: { pen: "fountain-pen" } },
  dyeSplit: { ...VERY_CLOSE, set: { inkColor: "#3a2a4a", feathering: 0.8, absorbency: 0.6, flow: 0.5, wicking: 0.02 }, note: "a dark violet ink on paper that feathers a lot", needs: { pen: "fountain-pen" } },
  sheen: { ...CLOSE, set: SHEEN, liquidInk: true },
  sheenColor: { ...CLOSE, samples: ["#c8324e", "#b8962c", "#2c9a5c"], names: ["Red", "Gold", "Green"], set: SHEEN, needs: { sheen: 0.8 }, liquidInk: true },
  shimmer: { draw: "wave", across: 3.5, set: { lightElevation: 80, sheen: 0 }, needs: { flow: 0.6 }, liquidInk: true },

  highlightWords: { ...HIGHLIGHT, needs: {} },
  highlightColor: { ...HIGHLIGHT, samples: ["#f3f768", "#f78fc0", "#8fe3a0"], names: ["Yellow", "Pink", "Green"] },
  highlightWidth: { ...HIGHLIGHT, across: 30 },
  fluorescence: HIGHLIGHT,
  smearing: { ...HIGHLIGHT, tall: 2, samples: [0, 0.4, 1], set: { pen: "fountain-pen", flow: 1, absorbency: 0.05 }, needs: { highlightWords: true }, liquidInk: true },

  paperColor: { ...LETTERS, samples: ["#ffffff", "#e9d9b4"], names: ["White", "Tan"] },
  ruling: { draw: "nothing", across: 60, lifeSize: true, filter: "brightness(0.65) contrast(3)", note: "the contrast raised, as the lines are faint" },
  paperWeight: { ...CLOSE, set: { backlight: 0.8 }, liquidInk: true },
  seeThrough: { ...CLOSE, set: { backlight: 0.8 }, liquidInk: true },
  absorbency: { ...CLOSE, samples: [0.02, 0.3, 1], set: { flow: 0.6, lightElevation: 75, tooth: 0.15 }, dry: 1.5, needs: { pen: "fountain-pen", dryingTime: 12 } },
  feathering: { ...CLOSE, samples: [0, 0.12, 1], set: { wicking: 0.02, flow: 1, absorbency: 0.8 }, liquidInk: true },
  wicking: VERY_CLOSE,
  whiskers: { ...LETTERS, set: { nibWidth: 0.4, absorbency: 0.6, flow: 0.5, wicking: 0.05 }, liquidInk: true },
  tooth: { ...CLOSE, across: 6, set: LOW_LIGHT },
  toothSize: { ...CLOSE, across: 6, set: LOW_LIGHT, needs: { tooth: 0.7 } },
  pressing: { ...PAPER, needs: { tooth: 0.7 } },
  mottle: { draw: "nothing", across: 24, lifeSize: true, set: { tooth: 0 }, filter: "brightness(0.6) contrast(5)", note: "the contrast raised, as it is faint" },
  fibreLength: { ...PAPER, needs: { fibres: 1, tooth: 0.7 } },
  fibreWidth: { ...PAPER, across: 3, needs: { fibres: 1, tooth: 0.7 } },
  fibreAlignment: { ...PAPER, needs: { fibres: 1, tooth: 0.7, fibreLength: 2 } },
  fibres: { ...PAPER, across: 2.5, set: { lightElevation: 18, tooth: 0.4, pressing: 0 }, needs: { fibreLength: 3 }, filter: "brightness(0.75) contrast(2.2)", note: "low light, long fibres and raised contrast" },
  strands: { draw: "nothing", across: 60, lifeSize: true, set: { paperColor: "#8a7f70" }, note: "darker paper" },
  gloss: { ...LETTERS, set: { lightElevation: 80 } },
  softness: { ...LETTERS, set: { ruling: "none", nibWidth: 0.6, stub: 0, lightElevation: 15, flow: 0, tooth: 0, pressure: 0.95 }, filter: "brightness(0.6) contrast(3)", note: "no ink, hard pressure, low light and raised contrast", needs: { pen: "fountain-pen" } },
  laid: { draw: "wave", across: 16, set: LOW_LIGHT, needs: { tooth: 0.5 } },
  scatter: { ...VERY_CLOSE, liquidInk: true },

  pace: { ...LETTERS, set: SHADING },
  fluency: { ...LETTERS, set: { feedSpeed: 0.5, flow: 0.6 }, liquidInk: true },
  cornerCutting: { ...LETTERS, text: "win" },
  variation: { text: "minimum", samples: [0, 1.2, 2.5] },
  looseness: LETTERS,
  tremor: { draw: "wave", across: 10, set: { pace: 0.5, nibWidth: 0.2 } },
  pressure: { ...LETTERS, needs: { flex: 0.5 } },
  pressureVariation: { ...LETTERS, set: { flex: 1, downstrokes: 1.5 }, liquidInk: true },
  downstrokes: { ...LETTERS, set: { flex: 1, pressureVariation: 1 }, liquidInk: true },
  hesitation: { text: "a v e", tall: 1.7, samples: [0, 1.5, 3], set: { nibWidth: 0.2, pace: 3, flow: 1, absorbency: 1, feathering: 1, strength: 0.6 }, note: "fast, separate letters on absorbent paper. Watch the pauses between them", liquidInk: true },
  slant: { text: "till" },
  letterSize: { across: 70, lifeSize: true, samples: [2, 5, 9] },
  lineSpacing: { text: "wet ink\nis dark", tall: 8.5 },
  drawingLooseness: { draw: "circle" },
  drawingFluency: { draw: "circle", set: { feedSpeed: 0.5, flow: 0.6 }, liquidInk: true },
  drawingLift: { draw: "circle", set: { flow: 0.6 }, liquidInk: true },
  drawingBuildUp: { draw: "circle", set: { flex: 1 }, needs: { pen: "fountain-pen" }, liquidInk: true },
  drawingDownstrokes: { draw: "circle", set: { flex: 1, pressureVariation: 1 }, needs: { pen: "fountain-pen" }, liquidInk: true },
  joined: { ...LETTERS, set: { nibWidth: 0.2 } },

  lightAzimuth: { ...CLOSE, samples: [0, 90, 180], set: { lightElevation: 25 }, needs: { tooth: 0.6 } },
  lightElevation: { ...CLOSE, across: 6, needs: { tooth: 0.6 } },
  lightSize: { ...CLOSE, ...SHINY, liquidInk: true },
  room: { ...CLOSE, ...SHINY, liquidInk: true },
  brightness: LETTERS,
  warmth: LETTERS,
  fill: { ...CLOSE, set: LOW_LIGHT },
  backlight: { ...LETTERS, liquidInk: true },
};
