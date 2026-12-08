// Times each part of a frame on the GPU, from a fixed moment while the ink is wet.
// Usage in the page, at 127.0.0.1: (await import("/visual-tests/measure-speed.js")).measureSpeed({ quality: "high", zoom: 4 })
// For another version, open /visual-tests/versions/<version>/index.html first. Compare versions in the same window size, one after the other.

import { keepOwnSettings, waitForRoom } from "./capture.js";
import { loadFromPage } from "./load-version.js";

const { DEFAULT_SETTINGS, LOOKS, describeInkPhysics } = await loadFromPage("settings");
const { playground } = window.penPlayground;
const TEXT = "The ink is still wet where the pen slowed down, and it dries from the thin parts first.";
const REPEATS = 12;
const ROUNDS = 7;

/** Waits for the GPU. A pixel has to be read from what was just drawn, or the browser may put the work off. */
function finish(target) {
  const { gl } = playground;

  gl.bindFramebuffer(gl.FRAMEBUFFER, target?.framebuffer ?? null);

  if (target) {
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array(4));
  } else {
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }
}

/** Middle time for one run in milliseconds. */
function time(run, target) {
  const times = [];

  for (let round = 0; round < ROUNDS; round += 1) {
    finish(target());

    const started = performance.now();

    // Waiting after each one matters: the GPU skips pictures that are covered by the next before anyone sees them.
    for (let repeat = 0; repeat < REPEATS; repeat += 1) {
      run();
      finish(target());
    }

    times.push((performance.now() - started) / REPEATS);
  }

  times.sort((first, second) => first - second);

  return Number(times[Math.floor(ROUNDS / 2)].toFixed(2));
}

/** seconds: how much has been written when the timing starts. The ink keeps drying while it is timed, for about a second in all. */
export async function measureSpeed({ look = "Royal blue", seconds = 6, ...changes } = {}) {
  const ownSettings = { ...localStorage };
  const { values } = LOOKS.find(({ name }) => name === look);
  const { simulation } = playground;

  await waitForRoom();
  Object.assign(playground.settings, DEFAULT_SETTINGS, values, { letters: "own", text: TEXT, loop: false, quality: "high" }, changes);
  playground.applyQuality();
  simulation.makePaper(playground.settings);
  playground.applySurface();
  window.penPlayground.jumpTo(seconds);

  const { settings, quality, medium } = playground;
  const physics = describeInkPhysics(settings);
  const area = simulation.findWetArea(physics);

  const report = {
    grid: `${simulation.width}x${simulation.height}`,
    canvas: `${playground.canvas.width}x${playground.canvas.height}`,
    wetShare: Number(((area.width * area.height) / (simulation.width * simulation.height)).toFixed(3)),
    scene: time(() => playground.draw(), () => null),
    optics: time(() => simulation.updateOptics(area, settings), () => simulation.opticsTarget),
    ink: time(() => simulation.advance(1 / 600, quality.steps, physics, medium.delivery(settings)), () => simulation.state),
    frame: time(() => {
      playground.advance(1 / 60);
      playground.draw();
    }, () => null),
  };

  keepOwnSettings(ownSettings);

  return report;
}
