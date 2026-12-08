// The same drawings from whichever version of the playground this is loaded into, to compare lines with and without finer waves.
// Usage in each version's page: (await import("/visual-tests/capture-hand-waves.js")).captureHandWaves("hand-waves-old")

import { keepOwnSettings, renderHandwriting, waitForRoom } from "./capture.js";
import { loadFromPage } from "./load-version.js";

const RECEIVER = "http://localhost:4748";
const { playground } = window.penPlayground;
const { findExample } = await loadFromPage("examples");

const SHOTS = {
  "reading-lighthouse": { sketch: "lighthouse", drawingLooseness: 0.35 },
  "reading-boat": { sketch: "boat", drawingLooseness: 0.35 },
  "reading-teacup": { sketch: "teacup", drawingLooseness: 0.35 },
  "reading-houses": { sketch: "houses", drawingLooseness: 0.35 },
  "reading-loose-lighthouse": { sketch: "lighthouse", drawingLooseness: 0.8 },
  "reading-loose-boat": { sketch: "boat", drawingLooseness: 0.8 },
  "reading-loose-face": { sketch: "face", drawingLooseness: 0.8 },
  "reading-loose-mountains": { sketch: "mountains", drawingLooseness: 0.8 },
};

export async function captureHandWaves(round, { only = Object.keys(SHOTS) } = {}) {
  const ownSettings = { ...localStorage };
  const report = [];

  await waitForRoom();

  for (const name of only) {
    const { sketch, drawingLooseness } = SHOTS[name];
    const picture = renderHandwriting("scan-cream", "drawing", { content: "sketch", sketch, ...findExample(sketch).pen, drawingLooseness });
    const body = await new Promise((resolve) => picture.toBlob(resolve, "image/jpeg", 0.95));
    const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${name}`, { method: "POST", body });

    if (!ok) {
      throw new Error(`The receiver did not save ${name}`);
    }

    const { drawingFluency, drawingLift, pace, nibWidth, tremor } = playground.settings;

    report.push({ name, drawingLooseness, drawingFluency, drawingLift, pace, nibWidth, tremor, duration: playground.performance.duration });
  }

  keepOwnSettings(ownSettings);

  return report;
}
