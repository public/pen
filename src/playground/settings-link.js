import { EXAMPLE_GROUPS, findExample } from "../hand/examples.js";
import { PAPER_PRESETS, PAPER_PRESET_KEYS } from "../presets/paper-presets.js";
import { PEN_PRESETS, PEN_PRESET_KEYS } from "../presets/pen-presets.js";
import { CONTROL_GROUPS } from "./control-groups.js";
import { OLDER_HIGHLIGHTER_PENS, updateOlderSettings } from "./older-highlighter.js";
import { HIGHLIGHTER_TIP } from "../simulation/felt-nib.js";
import { DEFAULT_SETTINGS, saveSettings, saveUnsaved } from "./settings.js";
import { LEGACY_VIEWS } from "./views.js";

const LONGEST_TEXT = 400;
const SPEEDS = [0.25, 0.5, 1, 2, 4, 8];
const COLOR = /^[0-9a-f]{6}$/i;

/** In a link, "pen" is a preset, so the setting of that name needs another. */
const NAMES_IN_LINK = { pen: "penType" };

/** What this name in a link stood for before there was an embossing tool. */
const DRY_PEN = { values: { flow: 0, inkColor: "#d9d4c6", nibWidth: 0.5, flex: 0.1, skipping: 0, pressure: 0.85, impression: 2.4, letterSize: 6 } };

const CONTROLS = [
  ...CONTROL_GROUPS.flatMap(({ controls }) => controls),
  { key: "wetTool", type: "choice", options: [["none", "Pen"], ["water", "Water brush"], ["blow", "Blow"]] },
  { key: "highlightWords", type: "toggle" },
  { key: "highlightColor", type: "color" },
  { key: "speed", type: "speed" },
  { key: "loop", type: "toggle" },
  { key: "calligraphy", type: "toggle" },
  { key: "zoom", min: 1, max: 16 },
  { key: "follow", type: "toggle" },
];
const CONTROL_KEYS = new Set(CONTROLS.map(({ key }) => key));

function nameInLink(key) {
  return NAMES_IN_LINK[key] ?? key;
}

function namePreset({ name, nameInLink }) {
  return nameInLink ?? name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

/** The pen of a link that names none, which is the one with nothing but default settings. */
const DEFAULT_PEN = PEN_PRESETS.find(({ values }) => Object.keys(values).length === 0);

function readPreset({ values }, keys) {
  return Object.fromEntries(keys.map((key) => [key, values[key] ?? DEFAULT_SETTINGS[key]]));
}

/** The preset that leaves least to spell out. What has no control can only come from a preset, so that decides first. */
function findNearestPreset(presets, keys, settings) {
  let nearest = presets[0];
  let fewest = Infinity;

  for (const preset of presets) {
    const values = readPreset(preset, keys);
    let differences = 0;

    for (const key of keys) {
      if (values[key] !== settings[key]) {
        differences += CONTROL_KEYS.has(key) ? 1 : keys.length;
      }
    }

    if (differences < fewest) {
      nearest = preset;
      fewest = differences;
    }
  }

  return nearest;
}

/** The settings that these presets give. An example picks up its own nib and hand when it is drawn. */
function combine(content, pen, paper) {
  return { ...DEFAULT_SETTINGS, ...content, ...readPreset(pen, PEN_PRESET_KEYS), ...readPreset(paper, PAPER_PRESET_KEYS), ownPen: {} };
}

function writeValue(value) {
  if (typeof value === "number") {
    return String(Number(value.toPrecision(4)));
  }

  return String(value).replace("#", "");
}

/** The value a link gives for a setting, or undefined if it is not one the control could be set to. */
function readValue({ type, min, max, bandMax = max, options }, written) {
  if (type === "toggle") {
    return written === "true" || written === "false" ? written === "true" : undefined;
  }

  if (type === "speed") {
    return SPEEDS.includes(Number(written)) ? Number(written) : undefined;
  }

  if (type === "color") {
    return COLOR.test(written) ? `#${written.toLowerCase()}` : undefined;
  }

  if (type === "choice") {
    return options.some(([value]) => value === written) ? written : undefined;
  }

  const number = written.trim() === "" ? NaN : Number(written);

  return Number.isFinite(number) ? Math.min(bandMax, Math.max(min, number)) : undefined;
}

/**
 * Describes what is being written or drawn, the pen, the paper and everything else that differs from them, such as
 * "write=Hello&pen=gel-pink&slant=20". Quality is left out, because it depends on the computer.
 */
export function describeInLink(settings) {
  const { content, text, sketch } = settings;
  const parameters = new URLSearchParams();

  if (content === "sketch") {
    parameters.set("example", findExample(sketch).id);
  } else if (content === "freehand") {
    parameters.set("draw", "");
  } else {
    parameters.set("write", text);
  }

  const pen = findNearestPreset(PEN_PRESETS, PEN_PRESET_KEYS, { ...settings, ...settings.ownPen });
  const paper = findNearestPreset(PAPER_PRESETS, PAPER_PRESET_KEYS, settings);
  const expected = combine({ content, sketch }, pen, paper);

  if (pen !== DEFAULT_PEN) {
    parameters.set("pen", namePreset(pen));
  }

  if (paper !== PAPER_PRESETS[0]) {
    parameters.set("paper", namePreset(paper));
  }

  for (const { key } of CONTROLS) {
    // Without its tip, a highlighter in a link is an older one.
    if (writeValue(settings[key]) !== writeValue(expected[key]) || (key === "tipThickness" && settings.pen === "highlighter" && expected.pen !== "highlighter")) {
      parameters.set(nameInLink(key), writeValue(settings[key]));
    }
  }

  // Chat apps leave a full stop at the end out of the link.
  return parameters.toString().replace(/\.$/, "%2E");
}

/** The settings a link asks for, with the usual ones for all it leaves out, or null if it asks for nothing. */
export function readLink(link) {
  const parameters = new URLSearchParams(link.replace(/^#/, ""));
  const example = EXAMPLE_GROUPS.flatMap(({ examples }) => examples).find(({ id }) => id === parameters.get("example"));
  const olderPen = Object.hasOwn(OLDER_HIGHLIGHTER_PENS, parameters.get("pen")) ? OLDER_HIGHLIGHTER_PENS[parameters.get("pen")] : undefined;
  const dryPen = parameters.get("pen") === "dry-pen-dents-only" ? DRY_PEN : undefined;
  const pen = olderPen ?? dryPen ?? PEN_PRESETS.find((preset) => namePreset(preset) === parameters.get("pen"));
  const highlight = parameters.has("highlight") ? parameters.get("highlight") === "true" : olderPen !== undefined;
  const paper = PAPER_PRESETS.find((preset) => namePreset(preset) === parameters.get("paper"));
  const content = {};
  const changes = {};

  if (example) {
    Object.assign(content, { content: "sketch", sketch: example.id });
  } else if (parameters.has("write")) {
    Object.assign(content, { content: "text", text: parameters.get("write").slice(0, LONGEST_TEXT) });
  } else if (parameters.has("draw")) {
    content.content = "freehand";
  }

  for (const control of CONTROLS) {
    const written = parameters.get(nameInLink(control.key));
    const value = written === null ? undefined : readValue(control, written);

    if (value !== undefined) {
      changes[control.key] = value;
    }
  }

  if (changes.pen === "highlighter" && changes.tipThickness === undefined) {
    Object.assign(changes, HIGHLIGHTER_TIP);
  }

  // Links from before the one follow view could still name the fixed ones. An explicit zoom or follow
  // alongside the old name wins; otherwise the name says both.
  const older = LEGACY_VIEWS[String(parameters.get("view") ?? "").trim().toLowerCase()];

  if (older) {
    if (!parameters.has("zoom")) {
      changes.zoom = older.zoom;
    }

    if (!parameters.has("follow")) {
      changes.follow = older.follow;
    }
  }

  if (!pen && !paper && !highlight && !Object.keys(content).length && !Object.keys(changes).length) {
    return null;
  }

  return updateOlderSettings({ ...combine(content, pen ?? DEFAULT_PEN, paper ?? PAPER_PRESETS[0]), ...changes, highlight });
}

/** The sketch that a link opens the Sketch screen with, "" if it does not say which, or null if it is not a link to there. */
export function readSketch(link) {
  return new URLSearchParams(link.replace(/^#/, "")).get("sketch");
}

/** A link to the Sketch screen, with `page` on the sheet behind it. */
export function linkSketch(sketch, page) {
  return sketch === null ? page : [sketch ? `sketch=${encodeURIComponent(sketch)}` : "sketch", page].filter(Boolean).join("&");
}

/** Whether a link names this setting, rather than leaving it to the viewer. */
function linkNamesSetting(link, key) {
  return new URLSearchParams(link.replace(/^#/, "")).has(nameInLink(key));
}

/** What to start with: the link if there is one, or else what this browser remembers. */
export function chooseSettings(remembered, link) {
  const linked = readLink(link);

  if (!linked) {
    return remembered;
  }

  // The renderer belongs to the viewer, unless the link asks for one.
  if (!linkNamesSetting(link, "renderer")) {
    linked.renderer = remembered.renderer;
  }

  // After a reload the link says what is remembered, which also holds your own pen from before an example.
  if (describeInLink(linked) === describeInLink(remembered)) {
    return remembered;
  }

  return { ...linked, quality: remembered.quality, undoBuffer: remembered.undoBuffer };
}

/**
 * Saves these settings and puts them in the address before a reload, so that the reload cannot take an older
 * link instead. The two steps are given so that this can be tested without a browser.
 */
export function rememberForReload(settings, {
  save = (chosen) => {
    saveSettings(chosen);
    saveUnsaved();
  },
  show = (hash) => {
    const address = new URL(location.href);

    address.hash = hash;
    history.replaceState(history.state, "", address.href);
  },
} = {}) {
  save(settings);

  const link = describeInLink(settings);

  show(link === describeInLink(DEFAULT_SETTINGS) ? "" : `#${link}`);
}

/** Keeps the address up to date, so that it can be copied at any time, and follows links opened while the page is. */
export class SettingsLink {
  /**
   * `readContent` says what is on the sheet: a text, an example or a drawing, which no link can hold. `sketches` is the
   * Sketch screen: `nameInLink` says what is open there, and `openLinked` opens or leaves it.
   */
  constructor(settings, onOpen, readContent = () => ({}), sketches = { nameInLink: () => null, openLinked() {} }) {
    this.settings = settings;
    this.sketches = sketches;
    this.readContent = readContent;
    this.inFrame = window.top !== window;
    this.shown = this.describe();

    // A plain address stays plain until something differs from what everyone gets.
    if (location.hash || this.shown !== describeInLink(DEFAULT_SETTINGS)) {
      this.showInAddress();
    }

    window.addEventListener("hashchange", () => {
      if (!location.hash || location.hash.slice(1) === this.shown) {
        return;
      }

      const chosen = chooseSettings({ ...settings, ...this.readContent() }, location.hash), sketch = readSketch(location.hash);

      // The address only follows what is on the sheet, unless it names something else. The Sketch screen leaves the sheet as it is.
      if (sketch === null ? linkSketch(null, this.describePage()) !== location.hash.slice(1) : readLink(location.hash) && describeInLink(chosen) !== this.describePage()) {
        onOpen({ ...chosen, quality: settings.quality });
      }

      sketches.openLinked(sketch);
      this.update();
    });
  }

  describePage() {
    return describeInLink({ ...this.settings, ...this.readContent() });
  }

  describe() {
    return linkSketch(this.sketches.nameInLink(), this.describePage());
  }

  /** The address of a page inside a frame is not one to share, so a link from there leads to the public page. */
  get address() {
    const page = this.inFrame ? document.querySelector('meta[property="og:url"]').content : location.href.split("#")[0];

    return `${page}#${this.describe()}`;
  }

  showInAddress() {
    if (!this.inFrame) {
      history.replaceState(history.state, "", `#${this.shown}`);
    }
  }

  update() {
    const link = this.describe();

    if (link !== this.shown) {
      this.shown = link;
      this.showInAddress();
    }
  }
}
