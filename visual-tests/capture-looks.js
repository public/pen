// Saves the same writing in every look, and prints how much dye each leaves, to compare two versions.
// Usage in the page, at 127.0.0.1: (await import("/visual-tests/capture-looks.js")).captureLooks("looks-new")
// For an old version, open /visual-tests/versions/<version>/ first. The second argument changes the settings of every look.

import { keepOwnSettings, renderLines, waitForRoom } from "./capture.js";
import { loadFromPage } from "./load-version.js";

const { DEFAULT_SETTINGS, LOOKS } = await loadFromPage("settings");

const RECEIVER = "http://localhost:4748";
const TEXT = "The quick brown fox jumps over the lazy dog while seven big wizards mix pale ink";

export async function captureLooks(roundName, changes = {}) {
  const ownSettings = { ...localStorage };
  const dye = {};

  await waitForRoom();

  for (const { name, values } of LOOKS) {
    // A dry pen only dents the paper.
    if (values.flow === 0) {
      continue;
    }

    const canvas = renderLines("scan-smooth-white", { ...DEFAULT_SETTINGS, ...values, letters: "own", text: TEXT, loop: false, quality: "high", ...changes });
    const picture = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.97));
    const fileName = name.toLowerCase().replaceAll(/[^a-z]+/g, "-");
    const { ok } = await fetch(`${RECEIVER}/rounds/${roundName}/${fileName}`, { method: "POST", body: picture });

    if (!ok) {
      throw new Error(`The receiver did not save ${name}`);
    }

    dye[name] = window.penPlayground.playground.simulation.measureDye();
  }

  keepOwnSettings(ownSettings);

  return dye;
}
