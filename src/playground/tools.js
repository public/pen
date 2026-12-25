/** The nine tools of the rail. A tool is a kind of pen, a wet tool, or the hand that writes a text, and each remembers how you left it. */
import { PEN_PRESETS, PEN_PRESET_KEYS } from "../presets/pen-presets.js";
import { nameNib } from "../simulation/felt-nib.js";
import { DEFAULT_SETTINGS } from "./settings.js";

const STORAGE_KEY = "pen-playground-tools";

/** `main` are the settings that stay in view. The rest are under "All nib and ink settings". `starts` names the preset it starts with. */
export const TOOLS = [
  { id: "fountain-pen", label: "Fountain", title: "Fountain pen", starts: "Royal blue", main: ["nibWidth", "flex", "flow", "inkColor"] },
  { id: "rollerball", label: "Rollerball", title: "Rollerball", starts: "Rollerball, black", main: ["nibWidth", "flow", "inkColor"] },
  { id: "gel", label: "Gel pen", title: "Gel pen", starts: "Gel, pink", main: ["nibWidth", "opacity", "inkColor"] },
  { id: "felt-tip", label: "Felt tip", title: "Felt tip", starts: "Felt tip, green", main: ["nibWidth", "tipThickness", "corners", "fluorescence", "inkColor"] },
  { id: "embossing-tool", label: "Embossing", title: "Embossing tool", starts: "Embossing tool", main: ["nibWidth", "impression"], note: "Presses a groove without ink. Low light shows it best." },
  { id: "handwriting", label: "Handwriting", title: "Handwriting", starts: "Royal blue", main: ["letters", "letterSize", "slant"], note: "Writes your words on the page with a simulated hand." },
  { id: "water", label: "Water brush", title: "Water brush", starts: "Water brush", main: ["wetRadius", "wetStrength"], wet: true, note: "Wets the paper and loosens the ink already there." },
  { id: "smudge", label: "Smudge", title: "Smudge", starts: "Smudge", main: ["wetRadius", "wetStrength"], wet: true, note: "Drags ink along with it." },
  { id: "blow", label: "Blow", title: "Blow", starts: "Blow", main: ["wetRadius", "wetStrength"], wet: true, note: "Pushes wet ink across the paper." },
];

export function findToolById(id) {
  return TOOLS.find((tool) => tool.id === id) ?? TOOLS[0];
}

/** Which tool these settings are. Handwriting has no pen of its own, so it is never the answer. */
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
