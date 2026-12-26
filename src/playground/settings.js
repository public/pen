import { DEFAULT_PARAMETERS } from "../presets/default-parameters.js";
import { nameNib } from "../simulation/felt-nib.js";
import { updateOlderSettings } from "./older-highlighter.js";
import { updateOlderView } from "./views.js";

/** Every parameter of the model, and what the playground itself remembers. */
export const DEFAULT_SETTINGS = {
  ...DEFAULT_PARAMETERS,

  // What a link asks for. A sheet of your own, "freehand", unless it names a text or an example.
  content: "freehand",
  text: "The ink is still wet where the pen slowed down.",
  // The words of the text tool are all there after a click, without the pen being seen to write them.
  writesAtOnce: true,
  sketch: "sprig",
  // Your own nib and hand, kept while an example uses its own.
  ownPen: {},
  speed: 1,
  loop: false,
  // Wet tools for the Yours/freehand mode. Water adds water and rewets dye; it adds no pigment.
  wetTool: "none",
  wetRadius: 5,
  wetStrength: 1,
  // How pointer pressure and stylus orientation are shaped while drawing by hand.
  pressureGain: 1,
  pressureSoftness: 0,
  pressureInvert: false,
  pressureMin: 0,
  pressureMax: 1,
  // A time constant in seconds. Never call this pressureSmoothing again: values stored under that name, in browsers,
  // drawings and links, were chosen while the smoothing ran backwards, and would now lag strongly.
  pressureLag: 0.01,
  speedPressure: 0,
  strokeTurn: 0,
  orientationSmoothing: 0.7,
  // Tidies the lines you draw yourself, and presses for you.
  calligraphy: false,
  calligraphySmoothing: 4,
  calligraphySwell: 1,
  calligraphyTurning: 1,
  calligraphyTrailing: 0.65,

  zoom: 1,
  follow: false,

  quality: "auto",
  // Undo history budget in GB, or "auto" to follow the quality level's graphics memory estimate.
  undoBuffer: "auto",
  // Which backend draws the ink: "webgl", "webgpu", "svg", or "auto" (the first of WebGPU, WebGL and SVG that works).
  renderer: "auto",
};

const STORAGE_KEY = "pen-playground-settings";

export function loadSettings() {
  try {
    const saved = nameNib(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}"));
    const settings = { ...DEFAULT_SETTINGS };

    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      if (typeof saved[key] === typeof DEFAULT_SETTINGS[key]) {
        settings[key] = saved[key];
      }
    }

    // Older smudge settings stored it as a separate tool; it is now a pen preset.
    if (settings.wetTool === "smudge") {
      settings.pen = "smudge";
      settings.wetTool = "none";
    }

    // Older highlighter settings kept their own colour and a dark placeholder as the pen ink.
    if (saved.pen === "highlighter" && typeof saved.highlightColor === "string" && settings.inkColor === "#17171c") {
      settings.inkColor = saved.highlightColor;
    }

    // Drawings used to share these with handwriting, so keep any you had changed.
    for (const [shared, drawing] of [["looseness", "drawingLooseness"], ["fluency", "drawingFluency"], ["downstrokes", "drawingDownstrokes"]]) {
      if (saved[drawing] === undefined && settings[shared] !== DEFAULT_SETTINGS[shared]) {
        settings[drawing] = settings[shared];
      }
    }

    // `view` was not one of today's settings, so it has to be carried over to be read as the old view it names.
    return updateOlderView(updateOlderSettings({ ...settings, highlight: saved.highlight, view: saved.view }));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Sliders and the wheel change settings many times a second, so they are stored once that pauses. */
const SAVE_AFTER_MS = 300;

let unsaved = null;
let saveTimer = null;

/** Stores the settings as they are after a moment. */
export function saveSettings(settings) {
  unsaved = settings;
  saveTimer ??= setTimeout(saveUnsaved, SAVE_AFTER_MS);
}

/** Stores at once what still waits. For when the page may be about to go. */
export function saveUnsaved() {
  clearTimeout(saveTimer);
  saveTimer = null;

  if (unsaved) {
    const settings = unsaved;

    unsaved = null;

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Storage can be blocked; the playground works without it.
    }
  }
}
