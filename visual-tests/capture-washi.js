// Writing on washi, close up, from a hand's width away and at twice life size.
// Usage in the page: (await import("./visual-tests/capture-washi.js")).captureWashi("washi-1", { strands: 0.2 })

import { keepOwnSettings, renderHandwriting, renderShot, waitForRoom } from "./capture.js";
import { loadFromPage } from "./load-version.js";
import { drawRuler } from "./ruler.js";

const RECEIVER = "http://localhost:4748";
const { LOOKS } = await loadFromPage("settings");
const WASHI = LOOKS.find(({ name }) => name.startsWith("Washi")).values;
const NOTEPAD = LOOKS.find(({ name }) => name === "Cheap notepad").values;

/** moved: mm from where the shot normally looks. */
function renderClose(changes, moved) {
  const { playground } = window.penPlayground;
  let picture = renderShot("royal-blue-dry", changes);

  if (moved) {
    const { x, y } = playground.shownView;

    playground.shownView = { ...playground.limitView({ x: x + moved.x, y: y + moved.y }, changes.zoom), zoom: changes.zoom };
    playground.redrawAll = true;
    playground.draw();
    picture = document.createElement("canvas");
    picture.width = playground.canvas.width;
    picture.height = playground.canvas.height;
    picture.getContext("2d").drawImage(playground.canvas, 0, 0);
  }

  const { page, canvas, shownView } = playground;

  return drawRuler(picture, (canvas.width * shownView.zoom) / page.width);
}

const PICTURES = {
  close: (washi) => renderClose({ ...washi, zoom: 7 }),
  "edges-washi": (washi) => renderClose({ ...washi, zoom: 9 }, { x: 1.5, y: -1 }),
  "edges-notepad": (_, { whiskers = 0.25 }) => renderClose({ ...NOTEPAD, whiskers, text: "Wet ink on cheap paper", zoom: 9 }, { x: -2.5, y: 0 }),
  "reading-notepad": (_, { whiskers = 0.25 }) => renderHandwriting("royal-blue-dry", "double", { ...NOTEPAD, whiskers, letterSize: 4 }),
  "near-notepad": (_, { whiskers = 0.25 }) => renderClose({ ...NOTEPAD, whiskers, text: "Wet ink on cheap paper", zoom: 4 }, { x: -2.5, y: 0 }),
  // The fibres show best in low light.
  "fibres-washi": (washi) => renderClose({ ...washi, whiskers: 0, zoom: 14, lightElevation: 25 }, { x: 1.5, y: -1 }),
  "fibres-copy": () => renderClose({ zoom: 14, lightElevation: 25 }, { x: 1.5, y: -5 }),
  "edges-copy": () => renderClose({ zoom: 9 }, { x: 1.5, y: -5 }),
  crossing: (washi) => renderClose({ ...washi, zoom: 8 }, { x: 13.8, y: 3 }),
  "low-light": (washi) => renderClose({ ...washi, zoom: 5, lightElevation: 22 }),
  page: (washi) => renderClose({ ...washi, zoom: 2 }),
  reading: (washi) => renderHandwriting("royal-blue-dry", "double", { ...washi, letterSize: 3 }),
  "reading-burgundy": (washi) => renderHandwriting("royal-blue-dry", "double", { ...washi, letterSize: 4, inkColor: "#7c1233", text: "Dear Anna, the rain stopped." }),
  "reading-low-light": (washi) => renderHandwriting("royal-blue-dry", "double", { ...washi, letterSize: 3.5, lightElevation: 25, text: "Walked along the river until lunch." }),
  "reading-grey": (washi) => renderHandwriting("royal-blue-dry", "double", { ...washi, letterSize: 4, paperColor: "#d3cec4", inkColor: "#1d4f8c", text: "Nobody minded at all." }),
  "held-up": (washi) => renderClose({ ...washi, zoom: 2, backlight: 1, brightness: 0.08, fill: 0.2 }),
};

export async function captureWashi(round, changes = {}, only = Object.keys(PICTURES)) {
  const ownSettings = { ...localStorage };
  const washi = { ...WASHI, ...changes };
  const report = [];

  await waitForRoom();

  for (const name of only) {
    const picture = PICTURES[name](washi, changes);
    const blob = await new Promise((resolve) => picture.toBlob(resolve, "image/jpeg", 0.95));
    const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${name}`, { method: "POST", body: blob });

    report.push(`${name}: ${ok ? "saved" : "NOT SAVED"} ${picture.width}x${picture.height}`);
  }

  keepOwnSettings(ownSettings);
  report.push(`GL error ${window.penPlayground.playground.gl.getError()}`);

  return report.join("\n");
}
