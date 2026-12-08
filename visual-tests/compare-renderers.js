// Draws the same ink with this version's renderer and an older one, and counts the pixels that differ. For changes that must not be seen.
// Usage in the page, at 127.0.0.1, after python3 visual-tests/prepare.py version r132:
// (await import("/visual-tests/compare-renderers.js")).compareRenderers("/visual-tests/versions/r132/")

import { keepOwnSettings, waitForRoom } from "./capture.js";
import { loadFrom, loadFromPage } from "./load-version.js";

const { DEFAULT_SETTINGS, LOOKS } = await loadFromPage("settings");
const { playground, jumpTo } = window.penPlayground;

const CASES = {
  "whole page": { zoom: 1 },
  "middle zoom": { zoom: 4 },
  "close up": { zoom: 9 },
  "closest": { zoom: 20 },
  "low light": { zoom: 4, lightElevation: 15 },
  "light behind": { zoom: 4, backlight: 1 },
  "widest light spread": { zoom: 5, scatter: 0.5 },
  "feathering": { look: "Cheap notepad", zoom: 5, feathering: 1 },
  "sheen": { look: "Teal, red sheen", zoom: 5, lightElevation: 74 },
  "shimmer": { look: "Violet, gold shimmer", zoom: 6 },
  "laid paper": { look: "Flex nib, iron gall", zoom: 4 },
  "dents": { look: "Dry pen, dents only", zoom: 5, lightElevation: 16 },
  "highlighter": { look: "Highlighter, yellow", zoom: 2 },
  "rollerball": { look: "Rollerball, blue", zoom: 4 },
  "gel": { look: "Gel, pink", zoom: 4 },
  "white gel": { look: "Gel, white on navy", zoom: 4 },
  "gel under highlighter": { look: "Highlighter, yellow", pen: "gel", opacity: 0.92, zoom: 2 },
  "low quality": { zoom: 3, quality: "low" },
  "ultra quality": { zoom: 3, quality: "ultra" },
  "web page": { zoom: 1, surface: "web" },
  "web page, close up": { zoom: 5, surface: "web" },
  "web page, gel": { look: "Gel, pink", zoom: 4, surface: "web" },
  "web page, highlighter": { look: "Highlighter, pink", zoom: 2, surface: "web" },
};

function readCanvas() {
  const { gl } = playground;
  const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

  return pixels;
}

function countDifferences(first, second) {
  let largest = 0;
  let overOne = 0;
  let any = 0;

  for (let index = 0; index < first.length; index += 4) {
    const difference = Math.max(
      Math.abs(first[index] - second[index]),
      Math.abs(first[index + 1] - second[index + 1]),
      Math.abs(first[index + 2] - second[index + 2]),
    );

    largest = Math.max(largest, difference);
    overOne += difference > 1 ? 1 : 0;
    any += difference > 0 ? 1 : 0;
  }

  return { largest, overOne, any, pixels: first.length / 4 };
}

/** Writes for a while frame by frame, as on screen, then compares the picture built up that way with one drawn at once by the old renderer. */
export async function compareRenderers(olderVersion, { only = Object.keys(CASES), seconds = 3, frames = 90 } = {}) {
  const ownSettings = { ...localStorage };
  const older = await loadFrom(new URL("src/", new URL(olderVersion, location.href)), "scene-renderer");
  const olderRenderer = new older.SceneRenderer(playground.gl, () => {});
  const report = {};

  await waitForRoom();

  for (const name of only) {
    const { look = "Royal blue", ...changes } = CASES[name];
    const { values } = LOOKS.find((one) => one.name === look);

    Object.assign(playground.settings, DEFAULT_SETTINGS, values, { letters: "own", text: "Still wet ink", loop: false, quality: "high" }, changes);
    playground.applyQuality();
    playground.simulation.makePaper(playground.settings);
    playground.applySurface();
    playground.planPerformance();

    const from = values.highlightWords ? playground.performance.duration - 1 : seconds;

    // The camera stays where the pen will end up, because a moving one has everything drawn again.
    jumpTo(from + frames / 60);
    playground.view = playground.limitView({ x: playground.tip.x - 1, y: playground.tip.y }, playground.settings.zoom);
    jumpTo(from);

    for (let frame = 0; frame < frames; frame += 1) {
      playground.advance(1 / 60);
      playground.draw();
    }

    const scene = playground.describeScene();
    const { tip, shownView, page } = playground;

    if (Math.abs(tip.x - shownView.x) > page.width / shownView.zoom / 2 || Math.abs(tip.y - shownView.y) > page.height / shownView.zoom / 2) {
      throw new Error(`The pen is out of view in "${name}", so nothing would be compared`);
    }

    for (const layer of playground.overWebPage ? ["ink", "light"] : ["everything"]) {
      // The reach of nothing: shows the picture as it was left.
      const nothing = { left: 1e6, right: 1e6, bottom: 1e6, top: 1e6 };

      playground.renderer.draw(playground.simulation, scene, layer, nothing);

      const now = readCanvas();

      while (!olderRenderer.reflectedRoom.photo && playground.settings.room === "studio") {
        olderRenderer.draw(playground.simulation, scene, layer);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }

      olderRenderer.draw(playground.simulation, scene, layer);
      report[`${name}, ${layer}`] = countDifferences(now, readCanvas());
    }
  }

  report.error = playground.gl.getError();
  keepOwnSettings(ownSettings);

  return report;
}
