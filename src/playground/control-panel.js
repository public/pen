import { PAPER_PRESETS, PAPER_PRESET_KEYS } from "../presets/paper-presets.js";
import { PEN_PRESETS, PEN_PRESET_KEYS } from "../presets/pen-presets.js";
import { CONTROL_GROUPS, formatValue } from "./control-groups.js";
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

/** Adds a button for each preset, and marks the one whose settings are all in use. */
function createPresets(element, { presets, keys, settings, isShown = () => true, paintSwatch, onChoose }) {
  const buttons = [];

  for (const preset of presets) {
    const values = { ...DEFAULT_SETTINGS, ...preset.values };
    const button = createElement("button", "preset ma-filter");
    const swatch = createElement("i");
    const name = createElement("span", "preset-name", preset.name);

    button.type = "button";
    // The tile keeps one line: the visible name may be cut with an ellipsis, so the full one is its title.
    button.title = preset.name;
    paintSwatch(swatch, values);
    button.append(swatch, name);
    button.addEventListener("click", () => onChoose(preset));
    element.append(button);
    buttons.push({ button, values });
  }

  return function refresh() {
    for (const { button, values } of buttons) {
      button.setAttribute("aria-pressed", String(isShown() && keys.every((key) => settings[key] === values[key])));
    }
  };
}

function paintPenSwatch(swatch, values) {
  swatch.style.background = values.pen === "highlighter" ? values.highlightColor : values.inkColor;
  swatch.style.borderColor = values.sheen > 0.5 ? values.sheenColor : "transparent";
}

function paintPaperSwatch(swatch, values) {
  swatch.style.background = values.paperColor;
}

/** Builds the panel from the settings table, so a new setting only needs a new table row. */
export function createControlPanel({ pensElement, papersElement, groupsElement, settings, onChange, onPen, onPaper }) {
  const rows = new Map();

  const refreshPens = createPresets(pensElement, { presets: PEN_PRESETS, keys: PEN_PRESET_KEYS, settings, paintSwatch: paintPenSwatch, onChoose: onPen });
  const refreshPapers = createPresets(papersElement, {
    presets: PAPER_PRESETS,
    keys: PAPER_PRESET_KEYS,
    settings,
    isShown: () => settings.surface === "paper",
    paintSwatch: paintPaperSwatch,
    onChoose: onPaper,
  });

  for (const group of CONTROL_GROUPS) {
    const details = createElement("details", "ma-details setting-group");
    details.append(createElement("summary", "", group.title));

    for (const control of group.controls) {
      const entry = createRow(control, settings, onChange);
      rows.set(control.key, entry);
      details.append(entry.row);
    }

    groupsElement.append(details);
  }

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
