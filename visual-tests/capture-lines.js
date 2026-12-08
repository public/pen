// Several lines of writing on each scanned paper, big enough to measure their edges with measure-edges.py.
// Usage in the page: (await import("./visual-tests/capture-lines.js")).captureLines("fibre-edges-lines")

import { keepOwnSettings, renderLines, waitForRoom } from "./capture.js";

const RECEIVER = "http://localhost:4748";
const PAPERS = ["scan-cream", "scan-smooth-white", "scan-copy-paper"];

/** How dark the whole picture is, which follows the dye laid down. */
function measureInk(canvas) {
  const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  let dark = 0;

  for (let index = 0; index < data.length; index += 4) {
    dark += Math.max(0, 235 - data[index]);
  }

  return dark / data.length;
}

export async function captureLines(round, changes = {}) {
  const ownSettings = { ...localStorage };
  const report = [];

  await waitForRoom();

  for (const paper of PAPERS) {
    const picture = renderLines(paper, changes);
    const blob = await new Promise((resolve) => picture.toBlob(resolve, "image/jpeg", 0.97));
    const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${paper}`, { method: "POST", body: blob });

    report.push(`${paper}: ${ok ? "saved" : "NOT SAVED"}, ink ${measureInk(picture).toFixed(3)}`);
  }

  keepOwnSettings(ownSettings);

  return report.join("\n");
}
