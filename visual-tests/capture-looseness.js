// The same drawings at the default looseness and at a higher one. Each pair shares a seed, so the same errors grow larger.
// Usage in the page: (await import("/visual-tests/capture-looseness.js")).captureLooseness("looseness")

import { keepOwnSettings, renderHandwriting, waitForRoom } from "./capture.js";
import { loadFromPage } from "./load-version.js";

const RECEIVER = "http://localhost:4748";
const USUAL = 0.35;
const { playground } = window.penPlayground;
const { findExample } = await loadFromPage("examples");

const SKETCHES = ["teacup", "cat", "houses", "lighthouse"];
// A seed of its own for each comparison, so the usual drawing is never seen twice.
const COMPARISONS = [
  { looser: 0.6, seed: 7 },
  { looser: 0.8, seed: 12 },
];

export async function captureLooseness(round) {
  const ownSettings = { ...localStorage };
  const ownSeed = playground.seed;
  const report = [];

  await waitForRoom();

  for (const { looser, seed } of COMPARISONS) {
    for (const sketch of SKETCHES) {
      for (const [side, drawingLooseness] of [["usual", USUAL], ["looser", looser]]) {
        const name = `reading-${looser * 100}-${sketch}`;

        playground.seed = seed;

        const picture = renderHandwriting("scan-cream", "drawing", { content: "sketch", sketch, ...findExample(sketch).pen, drawingLooseness });
        const body = await new Promise((resolve) => picture.toBlob(resolve, "image/jpeg", 0.95));
        const { ok } = await fetch(`${RECEIVER}/rounds/${round}-${side}/${name}`, { method: "POST", body });

        if (!ok) {
          throw new Error(`The receiver did not save ${name}`);
        }

        const { drawingFluency, drawingLift, pace, nibWidth } = playground.settings;

        report.push({ name, side, seed: playground.seed, looseness: playground.settings.drawingLooseness, drawingFluency, drawingLift, pace, nibWidth });
      }
    }
  }

  playground.seed = ownSeed;
  keepOwnSettings(ownSettings);

  return report;
}
