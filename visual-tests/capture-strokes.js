// Saves a picture of separate strokes written at scan size with a fit's settings, to see tone steps and pooled ends.
// Usage in the page, at 127.0.0.1: (await import("/visual-tests/capture-strokes.js")).captureStrokes("new-film-1-refined", { recedingAngle: 10 }, "retreat-10")

import { keepOwnSettings, renderLines, waitForRoom } from "./capture.js";
import { captureFit } from "./capture-fit.js";
import { describeSettings } from "./fit-to-scan.js";

const RECEIVER = "http://localhost:4748";

const SEPARATE_LETTERS = { joined: false, text: "SERENITY", letterSize: 3.1 };

export async function captureStrokes(fit, changes, roundName) {
  await captureFit(fit, changes, `${roundName}-joined`);
  await captureFit(fit, { ...SEPARATE_LETTERS, ...changes }, `${roundName}-capitals`);
}

// Every letter at least once, so that tone by height does not hang on a few shapes.
const LINES = {
  joined: { text: "The quick brown fox jumps over the lazy dog while seven big wizards mix very pale ink and hope nobody minds the mess", letterSize: 3.1 },
  print: { joined: false, text: "The quick brown fox jumps over the lazy dog while seven big wizards mix very pale ink and hope nobody minds", letterSize: 3.1 },
  capitals: { joined: false, text: "THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG WHILE SEVEN BIG WIZARDS MIX PALE INK", letterSize: 3.1 },
};

/** Several lines in three hands for measure-pooling.py, in rounds <round>-lines-joined, -print and -capitals. */
export async function captureLines(fit, changes, roundName) {
  const ownSettings = { ...localStorage };
  const { shared, papers } = await (await fetch(`/visual-tests/fits/${fit}.json`, { cache: "no-store" })).json();

  await waitForRoom();

  for (const [paper, values] of Object.entries(papers)) {
    for (const [hand, writing] of Object.entries(LINES)) {
      const canvas = renderLines(paper, { ...describeSettings(shared, values), ...writing, ...changes });
      const picture = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.97));
      const { ok } = await fetch(`${RECEIVER}/rounds/${roundName}-lines-${hand}/${paper}`, { method: "POST", body: picture });

      if (!ok) {
        throw new Error(`The receiver did not save ${paper} in ${hand}`);
      }
    }
  }

  keepOwnSettings(ownSettings);
}
