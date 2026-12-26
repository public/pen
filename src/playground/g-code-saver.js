/** The part of the plotter that saves G-code. What you set for your machine is kept in this browser. */
import { MACHINES, USUAL_SETTLING, USUAL_TRAVEL_SPEED, writeGCode } from "../export/g-code.js";

const STORAGE_KEY = "pen-g-code";
const USUAL = { machine: MACHINES[0].id, penUp: MACHINES[0].penUp, penDown: MACHINES[0].penDown, travelSpeed: USUAL_TRAVEL_SPEED, settling: USUAL_SETTLING, start: "", end: "" };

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

/** `prepare` gives what is to be written as { plot, name, speed }, or null if there is nothing. */
export function connectGCode(element, { prepare, save, say }) {
  const fields = Object.fromEntries(Object.keys(USUAL).map((key) => [key, element.querySelector(`[data-g-code="${key}"]`)]));
  let settings = { ...USUAL };

  try {
    settings = readMachine(localStorage.getItem(STORAGE_KEY));
  } catch {
    // Without storage it starts from the usual settings each time.
  }

  function show() {
    for (const [key, field] of Object.entries(fields)) {
      field.value = settings[key];
    }
  }

  function keep() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // It still counts for as long as the page is open.
    }
  }

  fields.machine.append(...MACHINES.map(({ id, label }) => new Option(label, id)));
  show();

  for (const [key, field] of Object.entries(fields)) {
    field.addEventListener("change", () => {
      if (key === "machine") {
        const { penUp, penDown } = MACHINES.find(({ id }) => id === field.value);

        settings = { ...settings, machine: field.value, penUp, penDown };
      } else if (typeof USUAL[key] !== "number") {
        settings = { ...settings, [key]: field.value };
      } else if (field.value !== "" && field.validity.valid) {
        settings = { ...settings, [key]: Number(field.value) };
      }

      show();
      keep();
    });
  }

  element.querySelector('[data-g-code="save"]').addEventListener("click", async () => {
    try {
      const ready = await prepare();

      if (ready) {
        const { plot, name, speed } = ready;

        await save(`${name}.gcode`, new Blob([writeGCode(plot, { ...settings, name, speed })], { type: "text/plain" }));
      }
    } catch (error) {
      console.error(error);
      say(`The G-code could not be saved: ${error.message}.`, true);
    }
  });
}
