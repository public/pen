// Saves the pictures a fit leads to, to be compared with the scans.
// Usage in the page of the version that was fitted, at 127.0.0.1:
// (await import("/visual-tests/capture-fit.js")).captureFit("serenity-2-refined"). Pictures go to rounds/<fit name>/,
// or to another round when settings are changed: captureFit("serenity-2-refined", { joined: false }, "serenity-2-unjoined").

import { SEEN_SIZES, filmFitShot, keepOwnSettings, renderHandwriting, renderShot, waitForRoom } from "./capture.js";
import { describeSettings } from "./fit-to-scan.js";

const RECEIVER = "http://localhost:4748";

export async function captureFit(name, changes = {}, roundName = name) {
  const ownSettings = { ...localStorage };
  const { shared, papers } = await (await fetch(`/visual-tests/fits/${name}.json`, { cache: "no-store" })).json();

  await waitForRoom();

  for (const [paper, values] of Object.entries(papers)) {
    const canvas = renderShot(paper, { ...describeSettings(shared, values), ...changes });
    const picture = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.97));
    const { ok } = await fetch(`${RECEIVER}/rounds/${roundName}/${paper}`, { method: "POST", body: picture });

    if (!ok) {
      throw new Error(`The receiver did not save ${paper}`);
    }
  }

  keepOwnSettings(ownSettings);
}

/** Films each paper close up and at reading size, for a blind test. */
export async function filmFit(name, roundName, views = ["close", "reading"]) {
  const ownSettings = { ...localStorage };
  const { shared, papers } = await (await fetch(`/visual-tests/fits/${name}.json`, { cache: "no-store" })).json();

  await waitForRoom();

  for (const [paper, values] of Object.entries(papers)) {
    for (const view of views) {
      await filmFitShot(roundName, paper, view, describeSettings(shared, values));
    }
  }

  keepOwnSettings(ownSettings);
}

/** Pictures of handwriting for a blind test at the size it would really be seen. changes may differ by paper. */
export async function captureHandwriting(name, roundName, changes = {}, changesByPaper = {}) {
  const ownSettings = { ...localStorage };
  const { shared, papers } = await (await fetch(`/visual-tests/fits/${name}.json`, { cache: "no-store" })).json();

  await waitForRoom();

  for (const [paper, values] of Object.entries(papers)) {
    for (const size of Object.keys(SEEN_SIZES)) {
      const canvas = renderHandwriting(paper, size, { ...describeSettings(shared, values), ...changesByPaper[paper], ...changes });
      // At full quality the colour is kept for every pixel, which thin lines need.
      const picture = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 1));
      const { ok } = await fetch(`${RECEIVER}/rounds/${roundName}/reading-${size}-${paper}`, { method: "POST", body: picture });

      if (!ok) {
        throw new Error(`The receiver did not save ${paper} at ${size} size`);
      }
    }
  }

  keepOwnSettings(ownSettings);
}
