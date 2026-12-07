// Handwriting on three papers with a ruler, to compare two versions of the sheet. Load it from the same place in both, so only the sheet differs.
// Usage in the page: (await import("/visual-tests/versions/paper-sheet/visual-tests/capture-sheets.js")).captureSheets("sheets-new", { tooth: 0.5, pressing: 1, mottle: 0.75 })

import { keepOwnSettings, renderHandwriting, waitForRoom } from "./capture.js";

const RECEIVER = "http://localhost:4748";
const PAPERS = ["scan-cream", "scan-smooth-white", "scan-copy-paper"];

/** smoothPaper: the settings that mean smooth paper in this version. */
export async function captureSheets(round, smoothPaper) {
  const ownSettings = { ...localStorage };
  const pictures = [];
  const report = [];

  for (const paper of PAPERS) {
    const extra = paper === "scan-smooth-white" ? smoothPaper : {};

    pictures.push([`reading-${paper}`, paper, "life", extra], [`reading-double-${paper}`, paper, "double", extra]);
  }

  pictures.push(["reading-low-light", "scan-cream", "life", { lightElevation: 22 }]);
  pictures.push(["web-page", "scan-cream", "life", { surface: "web" }]);

  await waitForRoom();

  for (const [name, paper, size, extra] of pictures) {
    const encoded = renderHandwriting(paper, size, extra).toDataURL("image/png");
    const bytes = Uint8Array.from(atob(encoded.slice(encoded.indexOf(",") + 1)), (character) => character.charCodeAt(0));
    const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${name}`, { method: "POST", body: new Blob([bytes]) });

    report.push(`${name}: ${ok ? "saved" : "NOT SAVED"}`);
  }

  keepOwnSettings(ownSettings);
  report.push(`GL error ${window.penPlayground.playground.gl.getError()}`);

  return report.join("\n");
}
