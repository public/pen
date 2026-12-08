// Crossings and narrow joins close up.
// Usage in the page: (await import("./visual-tests/capture-corners.js")).captureCorners("corners-0")

import { keepOwnSettings, renderShot, waitForRoom } from "./capture.js";
import { loadFromPage } from "./load-version.js";
import { drawRuler } from "./ruler.js";

const RECEIVER = "http://localhost:4748";
const { LOOKS } = await loadFromPage("settings");

function findLook(name) {
  return LOOKS.find((look) => look.name.startsWith(name)).values;
}

/** The whole word close up. All of it is written before the picture is taken. */
function renderWord(look, changes) {
  const { playground, jumpTo } = window.penPlayground;

  renderShot("royal-blue-dry", { ...findLook(look), loop: false, ...changes });
  jumpTo(playground.performance.duration + (changes.drying ?? 40));
  playground.shownView = { ...playground.limitView({ x: changes.x ?? 0, y: changes.y ?? 0 }, changes.zoom), zoom: changes.zoom };
  playground.redrawAll = true;
  playground.draw();

  const picture = document.createElement("canvas");
  picture.width = playground.canvas.width;
  picture.height = playground.canvas.height;
  picture.getContext("2d").drawImage(playground.canvas, 0, 0);

  return drawRuler(picture, (picture.width * changes.zoom) / playground.page.width);
}

const PICTURES = {
  "corners-royal-blue": { look: "Royal blue", text: "xtk", letterSize: 4, zoom: 9 },
  "corners-notepad": { look: "Cheap notepad", text: "xtk", letterSize: 4, zoom: 9 },
  "corners-washi": { look: "Washi", text: "xtk", letterSize: 4, zoom: 9 },
  "corners-kettle": { look: "Royal blue", text: "kettle", letterSize: 3, zoom: 7 },
  "corners-notepad-kettle": { look: "Cheap notepad", text: "kettle", letterSize: 3, zoom: 7 },
  "corners-bubble": { look: "Royal blue", text: "bubble", letterSize: 3, zoom: 7 },
  "corners-gel": { look: "Gel, blue", text: "kettle", letterSize: 3, zoom: 7 },
  "corners-highlighter": { look: "Highlighter, yellow", text: "extra", letterSize: 4, zoom: 5 },
  "corners-teal": { look: "Teal", text: "extra", letterSize: 4, zoom: 6 },
  "corners-burgundy": { look: "Broad stub", text: "extra", letterSize: 5, zoom: 5 },
  "corners-reading": { look: "Royal blue", text: "fixed the extra kettle", letterSize: 3, zoom: 2.5 },
  "corners-notepad-reading": { look: "Cheap notepad", text: "fixed the extra kettle", letterSize: 3, zoom: 2.5 },
};

export async function captureCorners(round, changes = {}, only = Object.keys(PICTURES)) {
  const ownSettings = { ...localStorage };
  const report = [];

  await waitForRoom();

  for (const name of only) {
    const { look, ...shot } = PICTURES[name];
    const picture = renderWord(look, { ...shot, ...changes });
    const blob = await new Promise((resolve) => picture.toBlob(resolve, "image/jpeg", 0.95));
    const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${name}`, { method: "POST", body: blob });

    report.push(`${name}: ${ok ? "saved" : "NOT SAVED"} ${picture.width}x${picture.height}`);
  }

  keepOwnSettings(ownSettings);

  return report.join("\n");
}
