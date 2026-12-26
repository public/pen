/** Every setting of a pen in a sketch. What you change goes into its pen(…), and the rest of the code stays as it is. */
import { PEN_PRESETS } from "../presets/pen-presets.js";
import { CONTROL_GROUPS } from "./control-groups.js";
import { loadCustomPens } from "./custom-pens.js";
import { isWetKind } from "../plotter/plot.js";
import { PEN_WORDS, readPenOptions, WET_WORDS } from "./pen-calls.js";
import { dressPen, SKETCH_CHOICES } from "./plot-pens.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { describeComputed } from "./setup-editor.js";

const FOUNTAIN_ONLY = ["fountain-pen"];
const FELT = ["felt-tip", "highlighter"];
/** Settings that only some kinds of pen have. */
const ONLY_FOR = { stub: FOUNTAIN_ONLY, nibAngle: ["fountain-pen", ...FELT], tipThickness: FELT, flex: FOUNTAIN_ONLY, impression: ["fountain-pen", "rollerball", "gel"], smearing: FELT, opacity: ["gel"], lead: [], wax: [] };
/** Kinds that have these and nothing else. */
const HAS_ONLY = { "embossing-tool": ["nibWidth", "corners", "impression"], pencil: ["lead", "nibWidth", "impression"], "coloured-pencil": ["nibWidth", "inkColor", "impression"], crayon: ["wax", "nibWidth", "inkColor"] };
const EDITED = new Set(Object.values(PEN_WORDS));
const WET = Object.values(WET_WORDS);

export function hasSetting(kind, key) {
  if (isWetKind(kind)) {
    return WET.includes(key);
  }

  return EDITED.has(key) && (HAS_ONLY[kind]?.includes(key) ?? ONLY_FOR[key]?.includes(kind) ?? true);
}

/** What has to be said about a pen of this kind to make it like a preset. `said` are the settings that the code gives already. */
export function likePreset(values, said = []) {
  const wanted = { ...DEFAULT_SETTINGS, ...values };
  const usual = dressPen({ pen: wanted.pen });
  const band = wanted.pen === "highlighter" ? { nibWidth: wanted.highlightWidth, inkColor: wanted.highlightColor } : {};
  const all = { ...wanted, ...band };

  return Object.fromEntries([...EDITED].filter((key) => hasSetting(wanted.pen, key) && (all[key] !== usual[key] || said.includes(key))).map((key) => [key, all[key]]));
}

/** `pens` are those that this call made, as the sketch gave them, and `look` is the paper and light they are shown on. */
export function openPenEditor(setup, { call, pens, look, createSample, onDone }) {
  const [given] = pens;
  const several = pens.length > 1 ? `This line of code makes ${pens.length} pens. You see the first, and what you change is set for all of them.` : "";

  setup.open({
    title: "Pen",
    note: [several, describeComputed(readPenOptions(call.text).options)].filter(Boolean).join(" "),
    kinds: SKETCH_CHOICES,
    kindIsFixed: !call.kind && !/^pen\s*\(\s*\)/.test(call.text),
    groups: CONTROL_GROUPS.filter(({ title }) => ["Nib", "Ink", "Wet tools"].includes(title)).map(({ title, controls }) => ({ title, controls: controls.filter(({ key }) => EDITED.has(key) || WET.includes(key)) })),
    hasSetting,
    dress: (changes) => ({ pen: dressPen({ ...given, ...changes }), look }),
    listPresets: (kind) => (isWetKind(kind) ? [] : [...PEN_PRESETS, ...loadCustomPens()]
      .filter(({ values }) => (values.pen ?? DEFAULT_SETTINGS.pen) === kind && (values.wetTool ?? DEFAULT_SETTINGS.wetTool) === "none"))
      .map(({ name, values }) => ({
        name,
        picture: createSample({ ...DEFAULT_SETTINGS, ...values }),
        // What was changed before gives way, but not the kind of pen.
        use: ({ pen }) => ({ ...(pen && { pen }), ...likePreset(values, Object.keys(given)) }),
      })),
    onDone({ pen = null, ...values }, kind) {
      // Only what this kind of pen has.
      onDone({ kind: pen, values: Object.fromEntries(Object.entries(values).filter(([key]) => hasSetting(kind, key))) });
    },
  });
}
