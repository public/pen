/** What a plot leaves out about its pens: a plotter starts each kind from one of Pen's presets, and holds it steadily. */
import { PEN_PRESETS, PEN_PRESET_KEYS } from "../presets/pen-presets.js";
import { checkPlot, isWetKind } from "../plotter/plot.js";
import { readColour } from "../plotter/svg-lines.js";
import { pencil } from "../simulation/pencil.js";
import { LIGHT_WORDS, PAPER_WORDS } from "./pen-calls.js";
import { DEFAULT_SETTINGS } from "./settings.js";

export const PAPER_KEYS = [...new Set(Object.values(PAPER_WORDS))];
export const LIGHT_KEYS = Object.values(LIGHT_WORDS);

const STARTS = {
  "fountain-pen": "Royal blue", rollerball: "Rollerball, black", gel: "Gel, pink", "felt-tip": "Felt tip, green", highlighter: "Highlighter, yellow", "embossing-tool": "Embossing tool",
  water: "Water brush", smudge: "Smudge", blow: "Blow", pencil: "Pencil, HB", "coloured-pencil": "Pencil, red", crayon: "Crayon, red", eraser: "Eraser",
};
/** The width of each kind of pen for a file, which only says how wide a line looks. */
export const PEN_CHOICES = [
  { id: "rollerball", label: "Rollerball", width: 0.5 },
  { id: "fountain-pen", label: "Fountain pen", width: 0.4 },
  { id: "gel", label: "Gel pen", width: 0.45 },
  { id: "felt-tip", label: "Felt tip", width: 0.6 },
  { id: "highlighter", label: "Highlighter", width: 3 },
  { id: "pencil", label: "Pencil", width: 0.5 },
  { id: "coloured-pencil", label: "Coloured pencil", width: 0.8 },
  { id: "crayon", label: "Crayon", width: 3 },
  { id: "embossing-tool", label: "Embossing tool", width: 1 },
];
/** What a sketch can take up. A file has only lines, so its layers are for pens. */
export const SKETCH_CHOICES = [...PEN_CHOICES, { id: "water", label: "Water brush" }, { id: "eraser", label: "Eraser" }, { id: "smudge", label: "Smudge" }, { id: "blow", label: "Blow" }];
const STEADY = { stub: 0, flex: 0, skipping: 0, pressureVariation: 0, downstrokes: 0, sheen: 0, shimmer: 0, smearing: 0 };

export function dressPen(pen) {
  const preset = PEN_PRESETS.find(({ name }) => name === STARTS[pen.pen]);
  const values = Object.fromEntries(PEN_PRESET_KEYS.map((key) => [key, preset.values[key] ?? DEFAULT_SETTINGS[key]]));
  const dressed = { ...values, ...STEADY, ...pen, highlightWords: false };

  if (isWetKind(pen.pen)) {
    Object.assign(dressed, { wetTool: "none", wetRadius: pen.wetRadius ?? DEFAULT_SETTINGS.wetRadius, wetStrength: pen.wetStrength ?? DEFAULT_SETTINGS.wetStrength });
  }

  if (pen.pen === "highlighter") {
    dressed.highlightWidth = dressed.nibWidth;
    dressed.highlightColor = dressed.inkColor;
  }

  if (pen.pen === "pencil") {
    dressed.inkColor = pencil.colourOf(dressed);
  }

  return dressed;
}

/**
 * The paper and the light of a sketch with all their settings. What it says nothing about is as on the page, and left out here,
 * unless it is asked for.
 */
export function dressLook(said = {}, { paper = PAPER_KEYS.some((key) => key in said), light = LIGHT_KEYS.some((key) => key in said) } = {}) {
  const dress = (keys) => Object.fromEntries(keys.map((key) => [key, said[key] ?? DEFAULT_SETTINGS[key]]));

  return { ...(paper && { ...dress(PAPER_KEYS), surface: "paper" }), ...(light && dress(LIGHT_KEYS)) };
}

/** Any colour a browser knows, as #rrggbb. */
export function createColourFinder(context = document.createElement("canvas").getContext("2d")) {
  return (name) => {
    const [one, other] = ["#000000", "#ffffff"].map((before) => {
      context.fillStyle = before;
      context.fillStyle = String(name);
      return context.fillStyle;
    });

    // A name it does not know changes nothing.
    return one === other ? readColour(one) ?? undefined : undefined;
  };
}

/** Checks what a sketch or a file gave, and gives its pens all their settings. */
export function preparePlot(raw, findColour = createColourFinder()) {
  const pens = Array.isArray(raw?.pens) ? raw.pens : [];
  const readColours = (settings) => {
    const copy = { ...settings };

    for (const key of ["inkColor", "sheenColor", "thickColor", "paperColor"]) {
      if (typeof copy[key] === "string") {
        const colour = readColour(copy[key]) ?? findColour(copy[key].slice(0, 80));

        if (!colour) {
          throw new Error(`there is no colour called "${copy[key].slice(0, 80)}"`);
        }

        copy[key] = colour;
      }
    }

    return copy;
  };
  const plot = checkPlot({ ...raw, look: readColours(raw?.look), pens: pens.map(readColours) });

  return { ...plot, said: plot.look, look: dressLook(plot.look), pens: plot.pens.map(dressPen) };
}

/** A file as a plot, with the pens chosen for its layers. A layer whose pen is off is left out. */
export function plotFromLayers({ width, height, layers }, choices) {
  const pens = [];
  const lines = [];

  layers.forEach((layer, index) => {
    const { on, ...pen } = choices[index];

    if (on) {
      pens.push(pen);
      layer.lines.forEach((line) => lines.push({ ...line, pen: pens.length - 1 }));
    }
  });

  return { width, height, pens, lines };
}
