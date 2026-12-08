import { createSettingHelp } from "./setting-help.js";
import { CONTROL_GROUPS, DEFAULT_SETTINGS, LOOKS } from "./settings.js";

function formatValue(control, value) {
  const decimals = control.step >= 1 ? 0 : control.step >= 0.1 ? 1 : control.step >= 0.01 ? 2 : 3;
  const number = value.toFixed(decimals);

  return control.unit ? `${number}${control.unit === "°" || control.unit === "×" ? "" : " "}${control.unit}` : number;
}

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
  name.append(label, createSettingHelp(control.label, control.hint));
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

/** Builds the panel from the settings table, so a new setting only needs a new table row. */
export function createControlPanel({ looksElement, groupsElement, settings, onChange, onLook }) {
  const rows = new Map();

  for (const look of LOOKS) {
    const button = createElement("button", "look");
    const swatch = createElement("i");
    button.type = "button";
    swatch.style.background = look.values.highlight ? (look.values.highlightColor ?? DEFAULT_SETTINGS.highlightColor) : (look.values.inkColor ?? DEFAULT_SETTINGS.inkColor);
    swatch.style.borderColor = look.values.sheen > 0.5 ? look.values.sheenColor : "transparent";
    button.append(swatch, look.name);
    button.addEventListener("click", () => onLook(look));
    looksElement.append(button);
  }

  for (const group of CONTROL_GROUPS) {
    const details = createElement("details");
    details.open = group.open;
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
  }

  function refreshOne(key) {
    rows.get(key)?.refresh();
  }

  refresh();

  return { refresh, refreshOne };
}
