/** What you set for your machine in the Export dialog. It is kept in this browser. */
import { MACHINES, USUAL_SETTLING, USUAL_TRAVEL_SPEED } from "../export/g-code.js";
import { USUAL_SPEED } from "../plotter/plotter-motion.js";

const STORAGE_KEY = "pen-g-code";
const USUAL = { machine: MACHINES[0].id, penUp: MACHINES[0].penUp, penDown: MACHINES[0].penDown, drawSpeed: USUAL_SPEED, shortens: false, travelSpeed: USUAL_TRAVEL_SPEED, settling: USUAL_SETTLING, start: "", end: "" };

/** Settings from storage, with the usual ones for whatever is missing or broken. */
export function readMachine(text) {
  let kept = null;

  try {
    kept = JSON.parse(text);
  } catch {
    // Broken storage counts as empty.
  }

  const settings = Object.fromEntries(Object.entries(USUAL).map(([key, usual]) => {
    const value = kept?.[key];

    return [key, typeof value === typeof usual && (typeof value !== "number" || (Number.isFinite(value) && value >= 0)) ? value : usual];
  }));

  return MACHINES.some(({ id }) => id === settings.machine) ? settings : { ...USUAL };
}

/** Fills in the fields in `element`, and keeps what is changed there. `read` gives the settings as they are. */
export function connectGCodeSettings(element) {
  const fields = Object.fromEntries(Object.keys(USUAL).map((key) => [key, element.querySelector(`[data-g-code="${key}"]`)]));
  let settings = { ...USUAL };

  try {
    settings = readMachine(localStorage.getItem(STORAGE_KEY));
  } catch {
    // Without storage it starts from the usual settings each time.
  }

  function show() {
    for (const [key, field] of Object.entries(fields)) {
      if (typeof USUAL[key] === "boolean") {
        field.checked = settings[key];
      } else {
        field.value = settings[key];
      }
    }
  }

  function change(key, field) {
    if (key === "machine") {
      const { penUp, penDown } = MACHINES.find(({ id }) => id === field.value);

      return { machine: field.value, penUp, penDown };
    }

    if (typeof USUAL[key] === "boolean") {
      return { [key]: field.checked };
    }

    if (typeof USUAL[key] === "number") {
      return field.value !== "" && field.validity.valid ? { [key]: Number(field.value) } : {};
    }

    return { [key]: field.value };
  }

  fields.machine.append(...MACHINES.map(({ id, label }) => new Option(label, id)));

  for (const [key, field] of Object.entries(fields)) {
    field.addEventListener("change", () => {
      settings = { ...settings, ...change(key, field) };
      show();

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      } catch {
        // It still counts for as long as the page is open.
      }
    });
  }

  return { show, read: () => settings };
}
