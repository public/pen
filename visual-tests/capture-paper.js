// Pictures of a bare sheet at a chosen scale, to be measured by references/checks/bare_paper.py. They are PNGs, though the receiver names them .jpg.
// Usage in the page: (await import("./visual-tests/capture-paper.js")).capturePaper("bare-paper", { default: {}, rough: { tooth: 1 } })

import { keepOwnSettings, waitForRoom } from "./capture.js";

const RECEIVER = "http://localhost:4748";
const { DEFAULT_SETTINGS } = await import(new URL("src/settings.js", document.baseURI));

// The scan of real paper is 600 dpi.
const SCAN_MICRONS = 25400 / 600;
const PICTURE = [1400, 1200];
const BARE = { flow: 0, loop: false, ruling: "none", quality: "high", surface: "paper", content: "freehand" };
// White, and lit from the top of the picture like the scan.
const LIKE_THE_SCAN = { paperColor: "#f3f3f3", warmth: 0, lightAzimuth: 90, lightElevation: 55 };

/** Draws one bare sheet. Zoom follows from the scale, so the picture is the same size on any screen. */
export function drawBarePaper(changes, micronsPerPixel = SCAN_MICRONS) {
  const { playground, jumpTo } = window.penPlayground;

  Object.assign(playground.settings, DEFAULT_SETTINGS, BARE, LIKE_THE_SCAN, changes);
  playground.drawnLines = [];
  playground.applyQuality();
  playground.simulation.makePaper(playground.settings);
  playground.applySurface();
  jumpTo(0);

  const { page, canvas } = playground;
  const zoom = Math.max(1, (page.width * 1000) / (PICTURE[0] * micronsPerPixel));

  canvas.width = Math.round((page.width * 1000) / micronsPerPixel / zoom);
  canvas.height = Math.round((page.height * 1000) / micronsPerPixel / zoom);
  playground.view = { x: 0, y: 0 };
  playground.shownView = { x: 0, y: 0, zoom };
  playground.redrawAll = true;
  playground.draw();

  const picture = Object.assign(document.createElement("canvas"), { width: canvas.width, height: canvas.height });
  picture.getContext("2d").drawImage(canvas, 0, 0);

  return picture;
}

export async function capturePaper(round, sheets, micronsPerPixel) {
  const ownSettings = { ...localStorage };
  const report = [];

  await waitForRoom();

  for (const [name, changes] of Object.entries(sheets)) {
    const picture = drawBarePaper(changes, micronsPerPixel);
    const encoded = picture.toDataURL("image/png");
    const bytes = Uint8Array.from(atob(encoded.slice(encoded.indexOf(",") + 1)), (character) => character.charCodeAt(0));
    const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${name}`, { method: "POST", body: new Blob([bytes]) });

    report.push(`${name}: ${ok ? "saved" : "NOT SAVED"} ${picture.width}x${picture.height}`);
  }

  keepOwnSettings(ownSettings);
  report.push(`GL error ${window.penPlayground.playground.gl.getError()}`);

  return report.join("\n");
}
