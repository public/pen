/** Custom pens kept in this browser, so that a tuned pen can be chosen again after a reload. */
import { PEN_PRESET_KEYS } from "../presets/pen-presets.js";
import { nameNib } from "../simulation/felt-nib.js";
import { DEFAULT_SETTINGS } from "./settings.js";

const STORAGE_KEY = "pen-playground-custom-pens";
const LONGEST_NAME = 40;

/** One from storage or a file, with only what a pen can have, or null. */
export function readPen(raw) {
  if (!raw || typeof raw.name !== "string" || !raw.values || typeof raw.values !== "object") {
    return null;
  }

  const name = raw.name.trim().slice(0, LONGEST_NAME);

  if (!name) {
    return null;
  }

  const values = {};

  for (const key of PEN_PRESET_KEYS) {
    if (raw.values[key] !== undefined && typeof raw.values[key] === typeof DEFAULT_SETTINGS[key]) {
      values[key] = raw.values[key];
    }
  }

  if (values.pen === "highlighter" && typeof values.highlightColor === "string" && values.inkColor === "#17171c") {
    values.inkColor = values.highlightColor;
  }

  return { name, values: nameNib(values) };
}

export function loadCustomPens() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");

    if (!Array.isArray(stored)) {
      return [];
    }

    return stored.map(readPen).filter(Boolean);
  } catch {
    return [];
  }
}

/** Says whether they are stored. */
export function saveCustomPens(pens) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pens));

    return true;
  } catch {
    // Storage can be blocked; custom pens still work for this visit.
    return false;
  }
}

/** A pen preset holding the current pen's own settings, with its type, colour and feel intact. */
export function customPenFromSettings(name, settings) {
  const values = Object.fromEntries(PEN_PRESET_KEYS.map((key) => [key, settings[key]]));

  return { name: name.trim().slice(0, LONGEST_NAME), values };
}
