import { PAPER_PRESETS, PAPER_PRESET_KEYS } from "../presets/paper-presets.js";
import { PEN_PRESETS, PEN_PRESET_KEYS } from "../presets/pen-presets.js";
import { CONTROL_GROUPS, formatValue } from "./control-groups.js";
import { customPaperFromSettings, loadCustomPapers, saveCustomPapers } from "./custom-papers.js";
import { customPenFromSettings, loadCustomPens, saveCustomPens } from "./custom-pens.js";
import { drawPaperPresetPreview } from "./paper-preset-preview.js";
import { drawPenPresetPreview } from "./pen-preset-preview.js";
import { showSettingExample } from "./setting-example.js";
import { createSettingHelp } from "./setting-help.js";
import { DEFAULT_SETTINGS } from "./settings.js";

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

function createRow(control, settings, onChange) {
  const row = createElement("div", `control control-${control.type ?? "range"}`);
  const name = createElement("span", "control-name");
  const label = createElement("label", "", control.label);
  label.htmlFor = control.key;
  name.append(label, createSettingHelp(control.label, control.hint, () => showSettingExample(control, settings)));
  row.append(name);

  if (control.type === "color") {
    const input = createElement("input");
    input.type = "color";
    input.id = control.key;
    input.addEventListener("input", () => onChange(control.key, input.value));
    row.append(input);

    return { row, refresh: () => (input.value = settings[control.key]) };
  }

  if (control.type === "toggle") {
    const input = createElement("input");
    input.type = "checkbox";
    input.id = control.key;
    input.addEventListener("change", () => onChange(control.key, input.checked));
    row.append(input);

    return { row, refresh: () => (input.checked = settings[control.key]) };
  }

  if (control.type === "choice") {
    const select = createElement("select");
    select.id = control.key;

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
  input.id = control.key;
  output.htmlFor = control.key;
  input.min = control.min;
  input.max = control.max;
  input.step = control.step;
  input.addEventListener("input", () => onChange(control.key, Number(input.value)));
  row.append(output, input);

  function refresh() {
    const value = settings[control.key];
    const filled = ((value - control.min) / (control.max - control.min)) * 100;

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

const PEN_GROUPS = [
  ["fountain-pen", "Fountain pens"],
  ["rollerball", "Rollerballs"],
  ["gel", "Gel pens"],
  ["highlighter", "Highlighters"],
  ["embossing-tool", "Embossing tool"],
  ["wet", "Wet tools"],
];

/** Pens grouped into collapsible type menus, each holding the same two-column tiles as before. */
function createPenPresets(element, { presets, keys, settings, paintSwatch, onChoose }) {
  const fixedButtons = [];
  const customButtons = [];
  const groups = new Map();
  let customPens = loadCustomPens();
  let customGroup = null;
  let openedActive = false;

  for (const [pen, label] of PEN_GROUPS) {
    const matching = presets.filter((preset) => {
      const values = { ...DEFAULT_SETTINGS, ...preset.values };
      return ((values.pen === "smudge" || (values.wetTool && values.wetTool !== "none")) ? "wet" : values.pen) === pen;
    });

    if (matching.length === 0) {
      continue;
    }

    const details = createElement("details", "preset-group");
    const summary = createElement("summary", "", label);
    const grid = createElement("div", "presets");

    details.append(summary, grid);
    element.append(details);
    groups.set(pen, details);

    for (const preset of matching) {
      const { button, values } = createPresetButton(preset, presets.indexOf(preset), { paintSwatch, onChoose });

      grid.append(button);
      fixedButtons.push({ button, values, details });
    }
  }

  function createCustomTile(pen, index) {
    const { button, values } = createPresetButton(pen, 100 + index, { paintSwatch, onChoose });
    const tile = createElement("div", "custom-preset-tile");
    const remove = createElement("button", "preset-remove", "×");

    remove.type = "button";
    remove.title = `Delete ${pen.name}`;
    remove.setAttribute("aria-label", `Delete custom pen ${pen.name}`);
    remove.addEventListener("click", () => {
      customPens = customPens.filter((entry) => entry.name !== pen.name);
      saveCustomPens(customPens);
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

    if (customPens.length === 0) {
      return;
    }

    customGroup = createElement("details", "preset-group");
    const summary = createElement("summary", "", "Custom pens");
    const grid = createElement("div", "presets");

    customGroup.append(summary, grid);
    element.prepend(customGroup);

    for (const [index, pen] of customPens.entries()) {
      const entry = createCustomTile(pen, index);

      grid.append(entry.tile);
      customButtons.push(entry);
    }
  }

  function refresh() {
    const entries = [...customButtons, ...fixedButtons];
    let active = null;

    for (const entry of entries) {
      if (!active && keys.every((key) => settings[key] === entry.values[key])) {
        active = entry;
      }
    }

    for (const entry of entries) {
      entry.button.setAttribute("aria-pressed", String(entry === active));
    }

    if (!openedActive) {
      for (const details of groups.values()) {
        details.open = details === active?.details;
      }

      if (customGroup) {
        customGroup.open = customGroup === active?.details;
      }

      openedActive = true;
    }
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

    if (customGroup) {
      customGroup.open = true;
    }

    refresh();

    return { updated };
  }

  renderCustom();

  return { refresh, saveCurrent };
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

  renderCustom();

  return { refresh, saveCurrent };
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

function createPresetSaver(container, { noun, label, placeholder, onSave }) {
  const heading = container.previousElementSibling;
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
  heading.append(trigger, form);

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

/** Builds the panel from the settings table, so a new setting only needs a new table row. */
export function createControlPanel({
  pensElement,
  penSettingsElement = pensElement,
  papersElement,
  paperSettingsElement = groupsElement,
  handSettingsElement = groupsElement,
  groupsElement,
  settings,
  onChange,
  onPen,
  onPaper,
}) {
  const rows = new Map();
  const penPresets = createPenPresets(pensElement, { presets: PEN_PRESETS, keys: PEN_PRESET_KEYS, settings, paintSwatch: paintPenSwatch, onChoose: onPen });
  const paperPresets = createPaperPresets(papersElement, {
    presets: PAPER_PRESETS,
    keys: PAPER_PRESET_KEYS,
    settings,
    isShown: () => settings.surface === "paper",
    paintSwatch: paintPaperSwatch,
    onChoose: onPaper,
  });
  const refreshPens = penPresets.refresh;
  const refreshPapers = paperPresets.refresh;

  for (const group of CONTROL_GROUPS) {
    const target = group.pen ? penSettingsElement : group.paper ? paperSettingsElement : group.hand ? handSettingsElement : groupsElement;
    const details = createElement("details", "ma-details setting-group");

    if (group.id) {
      details.id = group.id;
    }

    details.append(createElement("summary", "", group.title === "Renderer" ? "Renderer and quality" : group.title));

    for (const control of group.controls) {
      if (control.key === "pen") {
        continue;
      }

      const entry = createRow(control, settings, onChange);
      rows.set(control.key, entry);
      details.append(entry.row);
    }

    if (group.title === "Renderer") {
      const quality = document.getElementById("quality-settings");

      if (quality) {
        for (const child of [...quality.children]) {
          if (child.tagName !== "SUMMARY") {
            details.append(child);
          }
        }

        quality.remove();
      }
    }

    target.append(details);
  }

  createPresetSaver(penSettingsElement, {
    noun: "pen",
    label: "Save pen",
    placeholder: "Custom pen name",
    onSave: (name) => penPresets.saveCurrent(name, settings),
  });
  createPresetSaver(paperSettingsElement, {
    noun: "paper",
    label: "Save paper",
    placeholder: "Custom paper name",
    onSave: (name) => paperPresets.saveCurrent(name, settings),
  });

  function refresh() {
    for (const entry of rows.values()) {
      entry.refresh();
    }

    refreshPens();
    refreshPapers();
  }

  function refreshOne(key) {
    rows.get(key)?.refresh();
    refreshPens();
    refreshPapers();
  }

  refresh();

  return { refresh, refreshOne };
}
