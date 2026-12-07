// Saves dried writing on the three scans' papers, for measure-rims.py (round <round>-rim) and measure-borders.py (<round>-0 to -2).
// Usage in the page, at 127.0.0.1: (await import("/visual-tests/capture-dried.js")).captureDried("rims-1", "slow", { dryingTime: 15 })

import { keepOwnSettings, renderLines, waitForRoom } from "./capture.js";
import { describeSettings } from "./fit-to-scan.js";

const RECEIVER = "http://localhost:4748";
// Borders are rare, so it takes several texts to count them.
const TEXTS = [
  "The quick brown fox jumps over the lazy dog while seven big wizards mix very pale ink and hope nobody minds the mess",
  "Please remember to water the plants on Tuesday and leave the spare key under the blue pot beside the kitchen door for me",
  "Every morning the old ferry crossed the quiet harbour with eleven passengers and a box of warm bread for the market",
];
const WIDE_LINES = { inkColor: "#91507f", nibWidth: 0.68, letterSize: 5, text: "The quick brown fox jumps over the lazy dog while" };

async function savePicture(canvas, path) {
  const picture = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.97));
  const { ok } = await fetch(`${RECEIVER}/rounds/${path}`, { method: "POST", body: picture });

  if (!ok) {
    throw new Error(`The receiver did not save ${path}`);
  }
}

export async function captureDried(fit, round, changes = {}) {
  const ownSettings = { ...localStorage };
  const { shared, papers } = await (await fetch(`/visual-tests/fits/${fit}.json`, { cache: "no-store" })).json();

  await waitForRoom();

  for (const [paper, values] of Object.entries(papers)) {
    const settings = { ...describeSettings(shared, values), strength: 0.87, ...changes };

    await savePicture(renderLines(paper, { ...settings, ...WIDE_LINES }), `${round}-rim/${paper}`);

    for (const [index, text] of TEXTS.entries()) {
      await savePicture(renderLines(paper, { ...settings, inkColor: "#7a73e0", letterSize: 3.1, text }), `${round}-${index}/${paper}`);
    }
  }

  keepOwnSettings(ownSettings);
}
