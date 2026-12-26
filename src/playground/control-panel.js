import { PAPER_PRESETS, PAPER_PRESET_KEYS } from "../presets/paper-presets.js";
import { PEN_PRESETS, PEN_PRESET_KEYS } from "../presets/pen-presets.js";
import { CONTROL_GROUPS, formatValue } from "./control-groups.js";
import { customPaperFromSettings, loadCustomPapers, readPaper, saveCustomPapers } from "./custom-papers.js";
import { customPenFromSettings, loadCustomPens, readPen, saveCustomPens } from "./custom-pens.js";
import { addPresets } from "./everything-file.js";
import { drawPaperPresetPreview } from "./paper-preset-preview.js";
import { drawPenPresetPreview } from "./pen-preset-preview.js";
import { showSettingExample } from "./setting-example.js";
import { createSettingHelp } from "./setting-help.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { toolIdOf } from "./tools.js";

function createElement(tag, className, text) {
  const element = document.createElement(tag);

  if (className) {
    element.className = className;
  }

  if (text) {
    element.textContent = text;
  }

  return element;
}

/** A setting with its name, its [?] and what changes it. `prefix` keeps the ids of a second set apart. */
export function createSettingRow(control, settings, onChange, prefix = "") {
  const id = prefix + control.key;
  const row = createElement("div", `control control-${control.type ?? "range"}`);
  const name = createElement("span", "control-name");
  const label = createElement("label", "", control.label);
  label.htmlFor = id;
  name.append(label, createSettingHelp(control.label, control.hint, () => showSettingExample(control, settings)));
  row.append(name);

  if (control.type === "color") {
    const input = createElement("input");
    input.type = "color";
    input.id = id;
    input.addEventListener("input", () => onChange(control.key, input.value));
    row.append(input);

    return { row, refresh: () => (input.value = settings[control.key]) };
  }

  if (control.type === "toggle") {
    const input = createElement("input");
    input.type = "checkbox";
    input.id = id;
    input.addEventListener("change", () => onChange(control.key, input.checked));
    row.append(input);

    return { row, refresh: () => (input.checked = settings[control.key]) };
  }

  if (control.type === "choice") {
    const select = createElement("select");
    select.id = id;

    for (const [value, label] of control.options) {
      select.append(new Option(label, value));
    }

    select.addEventListener("change", () => onChange(control.key, select.value));
    row.append(select);

    return { row, refresh: () => (select.value = settings[control.key]) };
  }

  const output = createElement("output");
  const input = createElement("input");
  input.type = "range";
  input.id = id;
  output.htmlFor = id;
  input.min = control.min;
  input.max = control.max;
  input.step = control.step;
  input.addEventListener("input", () => onChange(control.key, Number(input.value)));
  row.append(output, input);

  function refresh() {
    const value = settings[control.key];
    const max = ["highlighter", "crayon"].includes(settings.pen) ? control.bandMax ?? control.max : control.max;
    const filled = Math.min(100, ((value - control.min) / (max - control.min)) * 100);

    input.max = max;
    input.value = value;
    input.style.setProperty("--filled", `${filled}%`);
    output.textContent = formatValue(control, value);
  }

  return { row, refresh };
}

/** Creates one preset tile, keeping its merged settings and button together for refresh. */
function createPresetButton(preset, index, { paintSwatch, onChoose }) {
  const values = { ...DEFAULT_SETTINGS, ...preset.values };
  const button = createElement("button", "preset ma-filter");
  const swatch = createElement("i");
  const name = createElement("span", "preset-name", preset.name);

  button.type = "button";
  // The tile keeps one line: the visible name may be cut with an ellipsis, so the full one is its title.
  button.title = preset.name;
  paintSwatch(swatch, values, index);
  button.append(swatch, name);
  button.addEventListener("click", () => onChoose(preset));

  return { button, values };
}

/** Adds a button for each preset, and marks the one whose settings are all in use. */
function createPresets(element, { presets, keys, settings, isShown = () => true, paintSwatch, onChoose }) {
  const buttons = [];

  for (const [index, preset] of presets.entries()) {
    const { button, values } = createPresetButton(preset, index, { paintSwatch, onChoose });

    element.append(button);
    buttons.push({ button, values });
  }

  return function refresh() {
    for (const { button, values } of buttons) {
      button.setAttribute("aria-pressed", String(isShown() && keys.every((key) => settings[key] === values[key])));
    }
  };
}

/** A tile for every pen, of which only those of the tool in use show. */
function createPenPresets(element, { presets, keys, settings, paintSwatch, onChoose }) {
  const fixed = presets.map((preset, index) => createTile(preset, index));
  let customPens = loadCustomPens();
  let custom = [];
  let shownTool = null;

  element.append(...fixed.map(({ tile }) => tile));

  function createTile(preset, index) {
    const { button, values } = createPresetButton(preset, index, { paintSwatch, onChoose });

    return { tile: button, button, values, tool: toolIdOf(values) };
  }

  function createCustomTile(pen, index) {
    const entry = createTile(pen, 100 + index);
    const tile = createElement("div", "custom-preset-tile");
    const remove = createElement("button", "preset-remove", "×");

    remove.type = "button";
    remove.title = `Delete ${pen.name}`;
    remove.setAttribute("aria-label", `Delete custom pen ${pen.name}`);
    remove.addEventListener("click", () => {
      customPens = customPens.filter((other) => other.name !== pen.name);
      saveCustomPens(customPens);
      renderCustom();
    });
    tile.append(entry.button, remove);

    return { ...entry, tile };
  }

  function renderCustom() {
    for (const { tile } of custom) {
      tile.remove();
    }

    custom = customPens.map(createCustomTile);
    element.append(...custom.map(({ tile }) => tile));
    showTool(shownTool);
  }

  function refresh() {
    const entries = [...custom, ...fixed];
    const active = entries.find(({ values }) => keys.every((key) => settings[key] === values[key]));

    for (const entry of entries) {
      entry.button.setAttribute("aria-pressed", String(entry === active));
    }
  }

  /** One preset is no choice, so it needs no tile. */
  function showTool(id) {
    const entries = [...fixed, ...custom];
    const own = entries.filter(({ tool }) => tool === id);

    shownTool = id;

    for (const { tile, tool } of entries) {
      tile.hidden = tool !== id;
    }

    element.hidden = own.length < 2;
    refresh();
  }

  function saveCurrent(name, currentSettings) {
    const pen = customPenFromSettings(name, currentSettings);

    if (!pen.name) {
      return null;
    }

    const existing = customPens.findIndex((entry) => entry.name === pen.name);
    const updated = existing >= 0;

    if (updated) {
      customPens[existing] = pen;
    } else {
      customPens.push(pen);
    }

    saveCustomPens(customPens);
    renderCustom();

    return { updated };
  }

  /** Adds those of a file, and gives back how many. */
  function bringIn(raw) {
    const pens = addPresets(customPens, raw.map(readPen).filter(Boolean));
    const added = pens.length - customPens.length;

    if (added > 0) {
      if (!saveCustomPens(pens)) {
        throw new Error("this browser has no room for the pens");
      }

      customPens = pens;
      renderCustom();
    }

    return added;
  }

  renderCustom();

  return { refresh, saveCurrent, showTool, bringIn, list: () => [...presets, ...customPens], listOwn: () => customPens };
}

/** Paper presets with a collapsible custom-papers group above the built-in sheets. */
function createPaperPresets(element, { presets, keys, settings, isShown = () => true, paintSwatch, onChoose }) {
  const fixedButtons = [];
  const customButtons = [];
  let customPapers = loadCustomPapers();
  let customGroup = null;
  let openedActive = false;
  const grid = createElement("div", "presets");

  element.append(grid);

  for (const [index, preset] of presets.entries()) {
    const { button, values } = createPresetButton(preset, index, { paintSwatch, onChoose });

    grid.append(button);
    fixedButtons.push({ button, values, details: null });
  }

  function createCustomTile(paper, index) {
    const { button, values } = createPresetButton(paper, 100 + index, { paintSwatch, onChoose });
    const tile = createElement("div", "custom-preset-tile");
    const remove = createElement("button", "preset-remove", "×");

    remove.type = "button";
    remove.title = `Delete ${paper.name}`;
    remove.setAttribute("aria-label", `Delete custom paper ${paper.name}`);
    remove.addEventListener("click", () => {
      customPapers = customPapers.filter((entry) => entry.name !== paper.name);
      saveCustomPapers(customPapers);
      renderCustom();
      refresh();
    });
    tile.append(button, remove);

    return { tile, button, values, details: customGroup };
  }

  function renderCustom() {
    customGroup?.remove();
    customGroup = null;
    customButtons.length = 0;

    if (customPapers.length === 0) {
      return;
    }

    customGroup = createElement("details", "preset-group");
    const summary = createElement("summary", "", "Custom papers");
    const customGrid = createElement("div", "presets");

    customGroup.append(summary, customGrid);
    element.prepend(customGroup);

    for (const [index, paper] of customPapers.entries()) {
      const entry = createCustomTile(paper, index);

      customGrid.append(entry.tile);
      customButtons.push(entry);
    }
  }

  function refresh() {
    const entries = [...customButtons, ...fixedButtons];
    let active = null;

    for (const entry of entries) {
      if (!active && isShown() && keys.every((key) => settings[key] === entry.values[key])) {
        active = entry;
      }
    }

    for (const entry of entries) {
      entry.button.setAttribute("aria-pressed", String(entry === active));
    }

    if (!openedActive) {
      if (customGroup) {
        customGroup.open = customGroup === active?.details;
      }

      openedActive = true;
    }
  }

  function saveCurrent(name, currentSettings) {
    const paper = customPaperFromSettings(name, currentSettings);

    if (!paper.name) {
      return null;
    }

    const existing = customPapers.findIndex((entry) => entry.name === paper.name);
    const updated = existing >= 0;

    if (updated) {
      customPapers[existing] = paper;
    } else {
      customPapers.push(paper);
    }

    saveCustomPapers(customPapers);
    renderCustom();

    if (customGroup) {
      customGroup.open = true;
    }

    refresh();

    return { updated };
  }

  /** Adds those of a file, and gives back how many. */
  function bringIn(raw) {
    const papers = addPresets(customPapers, raw.map(readPaper).filter(Boolean));
    const added = papers.length - customPapers.length;

    if (added > 0) {
      if (!saveCustomPapers(papers)) {
        throw new Error("this browser has no room for the papers");
      }

      customPapers = papers;
      renderCustom();
      refresh();
    }

    return added;
  }

  renderCustom();

  return { refresh, saveCurrent, bringIn, listOwn: () => customPapers };
}

function paintPenSwatch(swatch, values, index) {
  const preview = drawPenPresetPreview(values, index + 1);

  swatch.style.backgroundColor = preview.surface;
  swatch.style.backgroundImage = `url("${preview.dataUrl}")`;
}

function paintPaperSwatch(swatch, values, index) {
  const preview = drawPaperPresetPreview(values, index + 1);

  swatch.style.backgroundColor = values.paperColor;
  swatch.style.backgroundImage = `url("${preview.dataUrl}")`;
}

function createPresetSaver(place, { noun, label, placeholder, onSave }) {
  const trigger = createElement("button", "ma-quiet panel-save", label);
  const form = createElement("div", "preset-save-form");
  const nameInput = createElement("input");
  const confirmButton = createElement("button", "ma-quiet", "Save");
  const cancelButton = createElement("button", "ma-quiet", "Cancel");
  const note = createElement("p", "note custom-preset-note");

  trigger.type = "button";
  trigger.setAttribute("aria-expanded", "false");
  form.hidden = true;
  nameInput.type = "text";
  nameInput.maxLength = 40;
  nameInput.placeholder = placeholder;
  nameInput.setAttribute("aria-label", placeholder);
  confirmButton.type = "button";
  cancelButton.type = "button";
  note.setAttribute("role", "status");
  note.hidden = true;
  form.append(nameInput, confirmButton, cancelButton, note);
  place.append(trigger, form);

  function say(text) {
    note.textContent = text;
    note.hidden = !text;
  }

  function openForm() {
    form.hidden = false;
    trigger.hidden = true;
    trigger.setAttribute("aria-expanded", "true");
    nameInput.focus();
  }

  function closeForm() {
    form.hidden = true;
    trigger.hidden = false;
    trigger.setAttribute("aria-expanded", "false");
    say("");
  }

  function submit() {
    const name = nameInput.value.trim();

    if (!name) {
      say(`Give the ${noun} a name first.`);
      nameInput.focus();
      return;
    }

    const saved = onSave(name);

    if (!saved) {
      return;
    }

    nameInput.value = "";
    closeForm();
    trigger.textContent = "Saved";
    setTimeout(() => (trigger.textContent = label), 1600);
  }

  trigger.addEventListener("click", openForm);
  confirmButton.addEventListener("click", submit);
  cancelButton.addEventListener("click", closeForm);
  nameInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      submit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeForm();
      trigger.focus();
    }
  });
}

/** These stay in view on the Paper tab, above the rest. */
const MAIN_PAPER = ["surface", "paperColor", "ruling"];

/**
 * Builds the panel from the settings table, so a new setting only needs a new table row. Every setting has one row, which
 * moves up into view while its tool is in use.
 */
export function createControlPanel({ elements, settings, onChange, onPen, onPaper }) {
  const rows = new Map();
  const groups = [];
  const penPresets = createPenPresets(elements.penPresets, { presets: PEN_PRESETS, keys: PEN_PRESET_KEYS, settings, paintSwatch: paintPenSwatch, onChoose: onPen });
  const paperPresets = createPaperPresets(elements.paperPresets, {
    presets: PAPER_PRESETS,
    keys: PAPER_PRESET_KEYS,
    settings,
    isShown: () => settings.surface === "paper",
    paintSwatch: paintPaperSwatch,
    onChoose: onPaper,
  });

  function findHome({ title, pen, paper, hand, light }) {
    if (light) {
      return elements.light;
    }

    if (title === "Renderer") {
      return elements.renderer;
    }

    return pen ? elements.penSettings : paper ? elements.paperSettings : hand ? elements.handSettings : elements.writingSettings;
  }

  for (const group of CONTROL_GROUPS) {
    const target = findHome(group);
    const plain = group.light || group.paper || group.title === "Renderer";
    const home = plain ? target : createElement("details", "ma-details setting-group");
    const keys = group.controls.map(({ key }) => key).filter((key) => key !== "pen");

    if (!plain) {
      home.append(createElement("summary", "", group.title));
      target.append(home);
    }

    for (const control of group.controls) {
      if (control.key !== "pen") {
        rows.set(control.key, createSettingRow(control, settings, onChange));
      }
    }

    home.prepend(...(plain ? keys.map((key) => rows.get(key).row) : []));
    groups.push({ home, keys, plain, isAboutPen: ["Nib", "Ink"].includes(group.title) });
  }

  elements.paperMain.append(...MAIN_PAPER.map((key) => rows.get(key).row));

  createPresetSaver(elements.savePen, {
    noun: "pen",
    label: "Save pen",
    placeholder: "Custom pen name",
    onSave: (name) => penPresets.saveCurrent(name, settings),
  });
  createPresetSaver(elements.savePaper, {
    noun: "paper",
    label: "Save paper",
    placeholder: "Custom paper name",
    onSave: (name) => paperPresets.saveCurrent(name, settings),
  });

  function refreshPresets() {
    penPresets.refresh();
    paperPresets.refresh();
  }

  /** Brings the main settings of a tool into view, and puts back those of the one before. */
  function showTool({ id, main, uses = null }) {
    for (const { home, keys, plain, isAboutPen } of groups) {
      if (plain) {
        continue;
      }

      const left = keys.filter((key) => !main.includes(key));

      home.append(...left.map((key) => rows.get(key).row));

      for (const key of keys) {
        rows.get(key).row.hidden = Boolean(isAboutPen && uses && !uses.includes(key));
      }

      home.hidden = left.every((key) => rows.get(key).row.hidden);
    }

    elements.main.replaceChildren(...main.map((key) => rows.get(key).row));
    penPresets.showTool(id);
  }

  function refresh() {
    for (const entry of rows.values()) {
      entry.refresh();
    }

    refreshPresets();
  }

  function refreshOne(key) {
    rows.get(key)?.refresh();
    refreshPresets();
  }

  refresh();

  return { refresh, refreshOne, showTool, listPens: penPresets.list, pens: penPresets, papers: paperPresets };
}
