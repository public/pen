// Measures two faults of the drying film: ink running along a damp line from a fresh crossing, and blotches in a wide stroke.
// Real fine lines cross with a small, slightly darker square and no blob: see references/papers-and-data.md.
// Usage in the page, at 127.0.0.1: (await import("/visual-tests/measure-strokes.js")).measureCrossing({}, { levelling: 0.1 })
// The first argument changes settings and the second changes what describeInkPhysics returns.

import { loadFromPage } from "./load-version.js";

const { DEFAULT_SETTINGS, QUALITY_LEVELS, describeInkPhysics } = await loadFromPage("settings");

const { playground } = window.penPlayground;

export function setUp(changes) {
  const settings = { ...DEFAULT_SETTINGS, skipping: 0, quality: "high", ...changes };

  document.body.inert = true;
  playground.playing = false;
  Object.assign(playground.settings, settings);
  playground.applyQuality();
  playground.simulation.makePaper(settings);
  playground.simulation.clear();

  return settings;
}

export function run(settings, physicsChanges, seconds, movePen) {
  const { simulation, medium } = playground;
  const physics = { ...describeInkPhysics(settings), ...physicsChanges };

  for (let frame = 0; frame < seconds * 60; frame += 1) {
    movePen?.(frame / 60, (frame + 1) / 60);
    simulation.advance(1 / 60, QUALITY_LEVELS[settings.quality].steps, physics, medium.delivery(settings));
  }
}

export function drawStraight(settings, physicsChanges, from, to, speed, pressure = 0.5) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const seconds = length / speed;

  run(settings, physicsChanges, seconds, (start, end) => {
    const first = Math.min(1, start / seconds);
    const last = Math.min(1, end / seconds);

    playground.putPenDown(
      from.x + (to.x - from.x) * first,
      from.y + (to.y - from.y) * first,
      from.x + (to.x - from.x) * last,
      from.y + (to.y - from.y) * last,
      1 / 60,
      pressure,
    );
  });
}

function readDye() {
  const { gl, simulation } = playground;
  const { width, height, state } = simulation;
  const pixels = new Float32Array(width * height * 4);
  const dye = new Float32Array(width * height);

  gl.bindFramebuffer(gl.FRAMEBUFFER, state.framebuffer);

  for (let layer = 1; layer < 4; layer += 1) {
    gl.readBuffer(gl.COLOR_ATTACHMENT0 + layer);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, pixels);

    for (let index = 0; index < dye.length; index += 1) {
      dye[index] += pixels[index * 4 + 1];
    }
  }

  gl.readBuffer(gl.COLOR_ATTACHMENT0);

  return dye;
}

/** Average dye in a box around a point, in mm. */
function average(dye, x, y, halfWidth, halfHeight) {
  const { width, height, cell, page } = playground.simulation;
  let sum = 0;
  let count = 0;

  for (let row = Math.floor((y - halfHeight + page.height / 2) / cell); row * cell < y + halfHeight + page.height / 2; row += 1) {
    for (let column = Math.floor((x - halfWidth + page.width / 2) / cell); column * cell < x + halfWidth + page.width / 2; column += 1) {
      if (row >= 0 && row < height && column >= 0 && column < width) {
        sum += dye[row * width + column];
        count += 1;
      }
    }
  }

  return sum / count;
}

/** Dye along the middle of an upright line, from its top. */
export function readAlong(length, spacing) {
  const dye = readDye();
  const values = [];

  for (let y = length / 2; y >= -length / 2; y -= spacing) {
    values.push(Number(average(dye, 0, y, 0.08, spacing / 2).toFixed(2)));
  }

  return values;
}

/** Dye along the first line, at distances in mm from the middle of the crossing, against its dye far away. */
export function measureCrossing(changes = {}, physicsChanges = {}, { wait = 0.5 } = {}) {
  const settings = setUp({ nibWidth: 0.45, ...changes });

  drawStraight(settings, physicsChanges, { x: 0, y: 5 }, { x: 0, y: -5 }, 30);
  run(settings, physicsChanges, wait);
  drawStraight(settings, physicsChanges, { x: -4, y: 0 }, { x: 4, y: 0 }, 30);
  run(settings, physicsChanges, 40);

  const dye = readDye();
  const plain = (average(dye, 0, 4, 0.1, 0.5) + average(dye, 0, -4, 0.1, 0.5)) / 2;

  return [0, 0.4, 0.6, 0.8, 1, 1.3, 1.6, 2].map((distance) => {
    const both = average(dye, 0, distance, 0.1, 0.05) + average(dye, 0, -distance, 0.1, 0.05);

    return Number((both / 2 / plain).toFixed(2));
  });
}

/** How much dye varies along the middle of a wide stroke, as a share of its average. */
export function measureBlotches(changes = {}, physicsChanges = {}) {
  const settings = setUp({ nibWidth: 1.6, ...changes });

  drawStraight(settings, physicsChanges, { x: -15, y: 0 }, { x: 15, y: 0 }, 30);
  run(settings, physicsChanges, 40);

  const dye = readDye();
  const values = [];

  for (let x = -12; x <= 12; x += 0.2) {
    values.push(average(dye, x, 0, 0.1, 0.15));
  }

  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const spread = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);

  return Number((spread / mean).toFixed(3));
}

/** Dye in the middle of straight lines, and dye per mm of line, at each pen speed in mm/s. */
export function measureSpeeds(changes = {}, { speeds = [10, 20, 40, 60, 80, 120, 160], pressure = 0.5 } = {}) {
  return speeds.map((speed) => {
    const settings = setUp({ nibWidth: 0.45, ...changes });

    drawStraight(settings, {}, { x: -8, y: 0 }, { x: 8, y: 0 }, speed, pressure);
    run(settings, {}, 30);

    const dye = readDye();

    return { speed, middle: average(dye, 0, 0, 4, 0.06), perLength: average(dye, 0, 0, 4, 1) * 2 };
  });
}

/** How fast the pen moves while it touches the paper, at shares of the line's length. */
export function measureWritingSpeeds(changes = {}) {
  setUp(changes);
  playground.planPerformance();

  const { x, y, height, duration, pressure } = playground.performance;
  const perSecond = x.length / duration;
  const moves = [];

  for (let index = 1; index < x.length; index += 1) {
    if (height[index] <= 0 && height[index - 1] <= 0) {
      const length = Math.hypot(x[index] - x[index - 1], y[index] - y[index - 1]);
      moves.push({ length, speed: length * perSecond, pressure: pressure[index] });
    }
  }

  const total = moves.reduce((sum, { length }) => sum + length, 0);

  function readShares(key) {
    moves.sort((first, second) => first[key] - second[key]);

    return [0.1, 0.25, 0.5, 0.75, 0.9].map((share) => {
      let passed = 0;

      return moves.find(({ length }) => (passed += length) >= share * total)[key];
    });
  }

  return { speed: readShares("speed"), pressure: readShares("pressure") };
}

/** Dye along a line drawn at 60 mm/s that pauses in its middle and again before lifting, against its dye elsewhere. */
export function measurePauses(changes = {}, physicsChanges = {}, { pause = 0.3 } = {}) {
  const settings = setUp({ nibWidth: 0.45, ...changes });
  const wait = (x) => run(settings, physicsChanges, pause, () => playground.putPenDown(x, 0, x, 0, 1 / 60, 0.5));

  drawStraight(settings, physicsChanges, { x: -8, y: 0 }, { x: 0, y: 0 }, 60);
  wait(0);
  drawStraight(settings, physicsChanges, { x: 0, y: 0 }, { x: 8, y: 0 }, 60);
  wait(8);
  run(settings, physicsChanges, 40);

  const dye = readDye();
  const plain = average(dye, -4, 0, 1, 0.06);
  const readAt = (x) => Number((average(dye, x, 0, 0.05, 0.06) / plain).toFixed(2));

  return { plain, start: [-7.9, -7.6, -7.2].map(readAt), middle: [0, 0.3, 0.6, 1].map(readAt), end: [7.9, 7.6, 7.2].map(readAt) };
}
