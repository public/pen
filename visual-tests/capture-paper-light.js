// Writing on sheets lit from behind or from the front, some with writing on the back, close up and at twice life size.
// Usage in the page: (await import("./visual-tests/capture-paper-light.js")).capturePaperLight("backlit-before", "behind")

import { keepOwnSettings, renderHandwriting, renderShot, waitForRoom } from "./capture.js";
import { drawRuler } from "./ruler.js";

const RECEIVER = "http://localhost:4748";
const { DEFAULT_SETTINGS } = await import(new URL("src/settings.js", document.baseURI));
const HELD_UP = { backlight: 1, brightness: 0.08, fill: 0.2 };
const LIT_FROM_BOTH_SIDES = { backlight: 0.4, brightness: 0.45, fill: 0.5 };
const FROM_THE_FRONT = { backlight: 0, brightness: DEFAULT_SETTINGS.brightness, fill: DEFAULT_SETTINGS.fill };

function renderClose(shot, light = {}) {
  const picture = renderShot(shot, light);
  const { page, canvas, shownView } = window.penPlayground.playground;

  return drawRuler(picture, (canvas.width * shownView.zoom) / page.width);
}

const PICTURES = {
  behind: {
    "royal-blue": () => renderClose("royal-blue-dry", HELD_UP),
    "royal-blue-both-sides": () => renderClose("royal-blue-dry", LIT_FROM_BOTH_SIDES),
    burgundy: () => renderClose("burgundy-dry", HELD_UP),
    laid: () => renderClose("backlit-laid", HELD_UP),
    notepad: () => renderClose("backlit-notepad", HELD_UP),
    "reading-royal-blue": () => renderHandwriting("royal-blue-dry", "double", HELD_UP),
    "reading-laid": () => renderHandwriting("backlit-laid", "double", HELD_UP),
    "reading-notepad": () => renderHandwriting("backlit-notepad", "double", HELD_UP),
  },
  // Versions without the setting draw a page with nothing on its back.
  back: {
    "royal-blue": () => renderClose("royal-blue-dry", { writtenBehind: true, zoom: 3 }),
    burgundy: () => renderClose("burgundy-dry", { writtenBehind: true, zoom: 3 }),
    laid: () => renderClose("backlit-laid", { ...FROM_THE_FRONT, writtenBehind: true, zoom: 3 }),
    "held-up": () => renderClose("royal-blue-dry", { ...HELD_UP, writtenBehind: true, zoom: 3 }),
    "reading-royal-blue": () => renderHandwriting("royal-blue-dry", "double", { writtenBehind: true }),
    "reading-teal": () => renderHandwriting("teal-sheen-dry", "double", { writtenBehind: true }),
    "reading-notepad": () => renderHandwriting("backlit-notepad", "double", { ...FROM_THE_FRONT, writtenBehind: true }),
    "reading-burgundy": () => renderHandwriting("burgundy-dry", "double", { writtenBehind: true }),
  },
  front: {
    "royal-blue": () => renderClose("royal-blue-dry"),
    "royal-blue-low-light": () => renderClose("royal-blue-dry", { lightElevation: 18 }),
    "royal-blue-wet": () => renderClose("royal-blue-wet"),
    burgundy: () => renderClose("burgundy-dry"),
    "reading-royal-blue": () => renderHandwriting("royal-blue-dry", "double"),
    "reading-burgundy": () => renderHandwriting("burgundy-dry", "double"),
    "reading-teal": () => renderHandwriting("teal-sheen-dry", "double"),
  },
};

export async function capturePaperLight(round, side) {
  const ownSettings = { ...localStorage };
  const report = [];

  await waitForRoom();

  for (const [name, render] of Object.entries(PICTURES[side])) {
    const picture = render();
    const blob = await new Promise((resolve) => picture.toBlob(resolve, "image/jpeg", 0.95));
    const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${name}`, { method: "POST", body: blob });

    report.push(`${name}: ${ok ? "saved" : "NOT SAVED"} ${picture.width}x${picture.height}`);
  }

  keepOwnSettings(ownSettings);
  report.push(`GL error ${window.penPlayground.playground.gl.getError()}`);

  return report.join("\n");
}
