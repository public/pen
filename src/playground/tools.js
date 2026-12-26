/** The tools. A tool is a kind of pen, a wet tool, or the hand that writes a text, and each remembers how you left it. */
import { PEN_PRESETS, PEN_PRESET_KEYS } from "../presets/pen-presets.js";
import { nameNib } from "../simulation/felt-nib.js";
import { DEFAULT_SETTINGS } from "./settings.js";

const STORAGE_KEY = "pen-playground-tools";
/** What Text keeps of its own when it takes up another pen: how the hand writes. */
export const HAND_KEYS = ["slant", "pace", "letterSize", "highlightWords", "highlightColor", "highlightWidth"];
/** Text is written with the last of these that you used. The others leave no ink, or a band too broad for letters. */
const WRITING_PENS = ["fountain-pen", "rollerball", "gel", "felt-tip", "pencil", "coloured-pencil"];

/**
 * `main` are the settings that stay in view. The rest are under "All nib and ink settings". `starts` names the preset it starts with, and `uses`
 * lists all nib and ink settings of a tool that has few of them. `within` is the tool
 * whose presets it is kept with, instead of a place of its own on the rail.
 */
export const TOOLS = [
  { id: "fountain-pen", label: "Fountain", title: "Fountain pen", starts: "Royal blue", main: ["nibWidth", "flex", "flow", "inkColor"] },
  { id: "rollerball", label: "Rollerball", title: "Rollerball", starts: "Rollerball, black", main: ["nibWidth", "flow", "inkColor"] },
  { id: "gel", label: "Gel pen", title: "Gel pen", starts: "Gel, pink", main: ["nibWidth", "opacity", "inkColor"] },
  { id: "felt-tip", label: "Felt tip", title: "Felt tip", starts: "Felt tip, green", main: ["nibWidth", "tipThickness", "corners", "fluorescence", "inkColor"] },
  { id: "pencil", label: "Pencil", title: "Pencil", starts: "Pencil, HB", main: ["lead", "nibWidth"], uses: ["lead", "nibWidth", "impression"], note: "Press harder or go over it again for darker graphite." },
  { id: "coloured-pencil", within: "pencil", label: "Coloured", title: "Coloured pencil", starts: "Pencil, red", main: ["nibWidth", "inkColor"], uses: ["nibWidth", "inkColor", "impression"], note: "Its clear wax lets the colours under it through, so they mix." },
  { id: "crayon", label: "Crayon", title: "Crayon", starts: "Crayon, red", main: ["wax", "nibWidth", "inkColor"], uses: ["wax", "nibWidth", "inkColor"], note: "Catches on the grain of the paper. Press harder to fill it." },
  { id: "embossing-tool", label: "Embossing", title: "Embossing tool", starts: "Embossing tool", main: ["nibWidth", "impression"], note: "Presses a groove without ink. Low light shows it best." },
  { id: "eraser", within: "pencil", label: "Eraser", title: "Eraser", starts: "Eraser", main: ["wetRadius", "wetStrength"], wet: true, note: "Rubs out pencil, only thins crayon and coloured pencil, and leaves ink alone. Press harder to reach the hollows." },
  { id: "handwriting", label: "Text", title: "Text", starts: "Royal blue", main: ["letters", "letterSize", "slant"], note: "Writes your words on the page with a simulated hand." },
  { id: "water", label: "Water brush", title: "Water brush", starts: "Water brush", main: ["wetRadius", "wetStrength"], wet: true, note: "Wets the paper, and loosens the ink and pencil already there." },
  { id: "smudge", label: "Smudge", title: "Smudge", starts: "Smudge", main: ["wetRadius", "wetStrength"], wet: true, note: "Picks up ink, pencil and wax on a finger, and leaves streaks of it further on." },
  { id: "blow", label: "Blow", title: "Blow", starts: "Blow", main: ["wetRadius", "wetStrength"], wet: true, note: "Pushes ink across the paper, furthest while it is wet." },
];

export function findToolById(id) {
  return TOOLS.find((tool) => tool.id === id) ?? TOOLS[0];
}

/** The tool whose button on the rail stands for this one. */
export function findRailId(id) {
  return findToolById(id).within ?? id;
}

/** This tool and those that share its button on the rail, starting with the one that the button is named after. */
export function listFamily(id) {
  const railId = findRailId(id);

  return TOOLS.filter((tool) => findRailId(tool.id) === railId).sort((one, other) => Number(other.id === railId) - Number(one.id === railId));
}

/** Which tool these settings are. Text has no pen of its own, so it is never the answer. */
export function toolIdOf({ pen, wetTool }) {
  if (pen === "highlighter" && wetTool !== "water" && wetTool !== "blow") {
    // A broad felt tip with ink that glows.
    return "felt-tip";
  }

  return wetTool === "water" || wetTool === "blow" ? wetTool : findToolById(pen).id;
}

function pickValues(settings) {
  return Object.fromEntries(PEN_PRESET_KEYS.map((key) => [key, settings[key]]));
}

/** Remembers the settings each tool was left with, in this browser. */
export class ToolMemory {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.kept = {};

    try {
      const kept = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "{}");

      for (const { id } of TOOLS) {
        // The felt tip used to be only a highlighter, and was kept under that name.
        const values = nameNib(kept?.[id] ?? (id === "felt-tip" ? kept?.highlighter : undefined));

        if (values && typeof values === "object") {
          this.kept[id] = Object.fromEntries(PEN_PRESET_KEYS.filter((key) => typeof values[key] === typeof DEFAULT_SETTINGS[key]).map((key) => [key, values[key]]));
        }
      }
    } catch {
      // Without storage each tool starts from its preset, and is remembered for this visit.
    }
  }

  keep(id, settings) {
    this.kept[id] = pickValues(settings);

    if (WRITING_PENS.includes(id) && WRITING_PENS.includes(settings.pen)) {
      const hand = this.recall("handwriting");

      this.kept.handwriting = { ...this.kept[id], ...Object.fromEntries(HAND_KEYS.map((key) => [key, hand[key]])) };
    }

    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.kept));
    } catch {
      // The tools still work.
    }
  }

  /** How this tool was left, or how it starts. */
  recall(id) {
    const preset = PEN_PRESETS.find(({ name }) => name === findToolById(id).starts);
    const values = pickValues({ ...DEFAULT_SETTINGS, ...preset.values, ...this.kept[id] });

    // What was kept may come from another version, and must still be this tool.
    if (id !== "handwriting" && toolIdOf(values) !== id) {
      return pickValues({ ...DEFAULT_SETTINGS, ...preset.values });
    }

    return values;
  }
}
