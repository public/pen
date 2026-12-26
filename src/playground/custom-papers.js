/** Custom papers kept in this browser, so that a tuned sheet can be chosen again after a reload. */
import { PAPER_PRESET_KEYS } from "../presets/paper-presets.js";
import { DEFAULT_SETTINGS } from "./settings.js";

const STORAGE_KEY = "pen-playground-custom-papers";
const LONGEST_NAME = 40;

/** One from storage or a file, with only what a paper can have, or null. */
export function readPaper(raw) {
  if (!raw || typeof raw.name !== "string" || !raw.values || typeof raw.values !== "object") {
    return null;
  }

  const name = raw.name.trim().slice(0, LONGEST_NAME);

  if (!name) {
    return null;
  }

  const values = {};

  for (const key of PAPER_PRESET_KEYS) {
    if (raw.values[key] !== undefined && typeof raw.values[key] === typeof DEFAULT_SETTINGS[key]) {
      values[key] = raw.values[key];
    }
  }

  return { name, values };
}

export function loadCustomPapers() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");

    if (!Array.isArray(stored)) {
      return [];
    }

    return stored.map(readPaper).filter(Boolean);
  } catch {
    return [];
  }
}

/** Says whether they are stored. */
export function saveCustomPapers(papers) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(papers));

    return true;
  } catch {
    // Storage can be blocked; custom papers still work for this visit.
    return false;
  }
}

/** A paper preset holding the current sheet's own settings, colour and texture included. */
export function customPaperFromSettings(name, settings) {
  const values = Object.fromEntries(PAPER_PRESET_KEYS.map((key) => [key, settings[key]]));

  return { name: name.trim().slice(0, LONGEST_NAME), values };
}
