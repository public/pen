// Writing with many crossings, narrow loops and sharp joins, at the scans' size, to be measured with measure-joins.py.
// Usage in the page: (await import("./visual-tests/capture-joins.js")).captureJoins("joins-0")

import { keepOwnSettings, renderLines, waitForRoom } from "./capture.js";

const RECEIVER = "http://localhost:4748";
const PAPERS = ["scan-cream", "scan-smooth-white", "scan-copy-paper"];
const TEXTS = [
  "The quick brown fox jumps over the lazy dog. Pack my box with five dozen liquor jugs",
  "Little black kettles bubble beside the kitchen table while the kids tell tall tales",
  "xx tt kk xx ff tt xx kk tt ff xx tt kk xx ff tt xx kk tt ff xx tt kk xx tt",
  "We all make mistakes when we wake, said Max, and fixed the extra text next to the axle",
];

export async function captureJoins(round, changes = {}, papers = PAPERS) {
  const ownSettings = { ...localStorage };
  const report = [];

  await waitForRoom();

  for (const paper of papers) {
    for (const [index, text] of TEXTS.entries()) {
      const picture = renderLines(paper, { ...changes, text });
      const blob = await new Promise((resolve) => picture.toBlob(resolve, "image/png"));
      const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${paper}-${index}`, { method: "POST", body: blob });

      if (!ok) {
        report.push(`${paper}-${index} was not saved`);
      }
    }
  }

  keepOwnSettings(ownSettings);

  return [...report, "done"].join("\n");
}
