// Time to draw one whole picture, ink standing still. The versions can only be compared at the same canvas size.
// Usage in the page: (await import("/visual-tests/versions/paper-sheet/visual-tests/measure-drawing.js")).measureDrawing()

import { loadFromPage } from "./load-version.js";

const { DEFAULT_SETTINGS } = await loadFromPage("settings");
const WARM_UP = 10;
const PICTURES = 60;

export function measureDrawing() {
  const { playground, jumpTo } = window.penPlayground;
  const { gl, canvas } = playground;
  const pixel = new Uint8Array(4);
  const report = {};

  playground.playing = false;

  for (const [name, changes] of Object.entries({
    page: { zoom: 1 },
    close: { zoom: 6 },
    "low light": { zoom: 6, lightElevation: 18 },
    web: { zoom: 1, surface: "web" },
  })) {
    Object.assign(playground.settings, DEFAULT_SETTINGS, { letters: "own", text: "Wet ink", loop: false, quality: "high" }, changes);
    playground.applyQuality();
    playground.applySurface();
    playground.planPerformance();
    jumpTo(4);
    canvas.width = 1600;
    canvas.height = 1130;

    const times = [];

    for (let picture = 0; picture < WARM_UP + PICTURES; picture += 1) {
      const started = performance.now();

      playground.draw();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      times.push(performance.now() - started);
    }

    const sorted = times.slice(WARM_UP).sort((first, second) => first - second);
    report[name] = `${sorted[PICTURES / 2].toFixed(1)} ms, slowest tenth ${sorted[Math.floor(PICTURES * 0.9)].toFixed(1)}`;
  }

  return report;
}
