// Pictures of a bare sheet at a chosen scale, to be measured by references/checks/bare_paper.py. They are PNGs, though the receiver names them .jpg.
// Usage in the page: (await import("./visual-tests/capture-paper.js")).capturePaper("bare-paper", { default: {}, rough: { tooth: 1 } })

import { keepOwnSettings, waitForRoom } from "./capture.js";
import { loadFromPage } from "./load-version.js";

const RECEIVER = "http://localhost:4748";
const { DEFAULT_SETTINGS } = await loadFromPage("settings");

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

/** Mean tilt at several pixel sizes and roughness Sq, to compare with measured papers. Also the spread of the clumps in its pulp. */
export function measureSurface(changes = {}) {
  const { playground } = window.penPlayground;
  const { gl, simulation } = playground;
  const { paperSurface } = simulation;

  drawBarePaper(changes);

  const size = 2048;
  const pixels = new Float32Array(size * size * 4);

  gl.bindFramebuffer(gl.FRAMEBUFFER, paperSurface.surface.framebuffer);
  gl.readPixels(0, 0, size, size, gl.RGBA, gl.FLOAT, pixels);

  const tilts = {};

  for (const texels of [3, 5, 7, 11, 21]) {
    const across = Math.floor(size / texels);
    let total = 0;

    for (let y = 0; y < across; y += 1) {
      for (let x = 0; x < across; x += 1) {
        let slopeX = 0;
        let slopeY = 0;

        for (let row = y * texels; row < (y + 1) * texels; row += 1) {
          for (let column = x * texels; column < (x + 1) * texels; column += 1) {
            slopeX += pixels[(row * size + column) * 4 + 1];
            slopeY += pixels[(row * size + column) * 4 + 2];
          }
        }

        const slope = Math.hypot(slopeX, slopeY) / texels ** 2;
        total += slope / Math.sqrt(1 + slope * slope);
      }
    }

    tilts[texels * 8] = Number((total / across ** 2).toFixed(3));
  }

  let squares = 0;

  for (let index = 0; index < pixels.length; index += 4) {
    squares += pixels[index] ** 2;
  }

  const { width, height } = simulation;
  const sheet = new Float32Array(width * height * 4);
  let sum = [0, 0];
  let sumSquares = [0, 0];

  gl.bindFramebuffer(gl.FRAMEBUFFER, simulation.paperTarget.framebuffer);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, sheet);

  for (let index = 0; index < sheet.length; index += 4) {
    for (const [slot, channel] of [[0, 0], [1, 3]]) {
      sum[slot] += sheet[index + channel];
      sumSquares[slot] += sheet[index + channel] ** 2;
    }
  }

  const count = sheet.length / 4;
  const spread = [0, 1].map((slot) => Math.sqrt(sumSquares[slot] / count - (sum[slot] / count) ** 2).toFixed(3));

  return { tilts, roughnessMicrons: (Math.sqrt(squares / (pixels.length / 4)) * 1000).toFixed(2), grid: { heightSpread: spread[0], clumps: (sum[1] / count).toFixed(3), clumpSpread: spread[1] } };
}
