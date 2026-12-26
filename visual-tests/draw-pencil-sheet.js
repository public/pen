// Draws one sheet of pencil grades, pressures, repeated strokes and crossings with ink, to judge by eye.
// Usage in the page: (await import("./visual-tests/draw-pencil-sheet.js")).drawPencilSheet() and then takePicture()

import { PEN_PRESETS } from "../src/presets/pen-presets.js";
import { describeInkPhysics } from "../src/simulation/ink-properties.js";
import { SURFACE_TILE_MM, findBumpHeight } from "../src/simulation/paper-surface.js";
import { findFootprint, putPenDown } from "../src/simulation/pen-contact.js";
import { HARDEST_WRITING, LEADS, pencil } from "../src/simulation/pencil.js";
import { PENS } from "../src/simulation/pens.js";

const PAGE = { width: 150, height: 112 };
const STEP_SECONDS = 1 / 60;
// What a pencil leaves does not depend on its speed, so it can hurry. Ink cannot.
const PENCIL_SPEED = 150;
const PEN_SPEED = 35;
const TIP_MM = 0.5;
const SHARP_TIP_MM = 0.3;
// Shading is done with a worn tip.
const WORN_TIP_MM = 0.55;

const GRADES = Object.keys(LEADS);
const FORCES = [0.5, 1, 2];
const PASSES = [1, 2, 4, 8];
const INKS = [["Fountain pen", "Royal blue"], ["Gel pen", "Gel, red"], ["Felt tip", "Felt tip, green"]];
const CROSSINGS = ["Ink over light HB", "Ink over heavy 6B", "4B over dry ink", "4B over wet ink"];

const { playground } = window.penPlayground;

let labels = [];
let held = null;
let last = null;

function hold(medium, values) {
  held = { medium, settings: { ...playground.settings, ...values } };
}

const holdPencil = (lead, width = TIP_MM) => hold(pencil, { lead, nibWidth: width, corners: 0, sheen: 0, shimmer: 0, recedingAngle: 0 });

function holdPen(name) {
  const { values } = PEN_PRESETS.find((preset) => preset.name === name);

  hold(PENS[values.pen ?? "fountain-pen"], values);
}

function advance(seconds, { settings, medium } = held) {
  playground.simulation.advance(seconds, playground.quality.steps, describeInkPhysics(settings), medium.delivery(settings));
}

function wait(seconds) {
  for (let step = 0; step < seconds / STEP_SECONDS; step += 1) {
    advance(STEP_SECONDS, last);
  }
}

/** Points are in mm from the top left corner of the sheet. A third number is the share of the pressure there. */
function draw(points, pressure) {
  const { simulation } = playground;
  const { medium, settings } = held;
  const speed = medium === pencil ? PENCIL_SPEED : PEN_SPEED;
  const pressAt = (index, share) => pressure * ((points[index - 1][2] ?? 1) * (1 - share) + (points[index][2] ?? 1) * share);
  const place = ([x, y]) => ({ x: x - PAGE.width / 2, y: PAGE.height / 2 - y });

  for (let index = 1; index < points.length; index += 1) {
    const [from, to] = [place(points[index - 1]), place(points[index])];
    const seconds = Math.hypot(to.x - from.x, to.y - from.y) / speed;
    const pieces = Math.max(1, Math.ceil(seconds / STEP_SECONDS));
    const at = (share) => ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share });

    for (let piece = 0; piece < pieces; piece += 1) {
      const pressing = pressAt(index, (piece + 0.5) / pieces);

      putPenDown(simulation, findFootprint(medium, settings, pressing, 0), at(piece / pieces), at((piece + 1) / pieces), seconds / pieces, pressing);

      if (last !== held) {
        if (last) {
          simulation.keepInk(last.settings, describeInkPhysics(last.settings), last.medium.delivery(last.settings));
        }

        last = held;
      }

      advance(seconds / pieces);
    }
  }

  // Lifted for long enough that the next line is one of its own.
  advance(0.12);
}

/** Slanted shading in one go, by a hand: lines bow and wander a little, differ in length and pressure, and ease off where they turn. */
function shade([left, top, width, height], pressure, spacing = 0.4) {
  const points = [];
  const lean = height * 0.35;
  let seed = Math.round(left * 31 + top * 17);
  const waver = (size) => {
    seed = (seed * 16807 + 11) % 2147483647;

    return (seed / 2147483647 - 0.5) * 2 * size;
  };

  for (let index = 0; index * spacing <= width - lean; index += 1) {
    const x = left + index * spacing + waver(0.09);
    const [start, end] = [waver(0.35), height + waver(0.35)];
    const [bow, press] = [0.25 + waver(0.12), 1 + waver(0.12)];
    const line = [];

    for (let step = 0; step <= 8; step += 1) {
      const share = step / 8;
      const middle = 4 * share * (1 - share);

      line.push([x + lean * (1 - share) + bow * middle, top + start + (end - start) * share, Math.min(1 / pressure, press * (0.6 + 0.45 * Math.sqrt(middle)))]);
    }

    points.push(...(index % 2 ? line.reverse() : line));
  }

  draw(points, pressure);
}

function loop([left, top, width, height], pressure) {
  const points = [];

  for (let step = 0; step <= 90; step += 1) {
    const turn = (step / 90) * Math.PI * 6 - 1.2;

    points.push([left + height / 2 + (step / 90) * (width - height) + (Math.cos(turn) * height) / 2, top + height / 2 + (Math.sin(turn) * height) / 2]);
  }

  draw(points, pressure);
}

const label = (text, x, y, options = {}) => labels.push({ text, x, y, ...options });

function drawGrades() {
  label("Grade and force, one pass", 6, 5.5, { isTitle: true });

  for (const [row, force] of FORCES.entries()) {
    label(`${force} N`, 6, 16 + row * 16);

    for (const [column, grade] of GRADES.entries()) {
      const [x, y] = [14 + column * 11.6, 11 + row * 16];

      if (row === 0) {
        label(grade, x + 4, 9.5);
      }

      holdPencil(grade, WORN_TIP_MM);
      shade([x, y, 9.5, 7], force / HARDEST_WRITING);
      holdPencil(grade, SHARP_TIP_MM);
      loop([x, y + 9, 9, 3], force / HARDEST_WRITING);
    }
  }
}

function drawPasses() {
  label("Going over it again, 1 N", 101, 5.5, { isTitle: true });

  for (const [row, grade] of ["2H", "HB", "4B"].entries()) {
    label(grade, 101, 16 + row * 16);

    for (const [column, passes] of PASSES.entries()) {
      const [x, y] = [107 + column * 10, 11 + row * 16];

      if (row === 0) {
        label(`${passes}×`, x + 3, 9.5);
      }

      holdPencil(grade, WORN_TIP_MM);

      for (let pass = 0; pass < passes; pass += 1) {
        shade([x, y, 8, 7], 0.5);
        draw([[x, y + 10 + pass * 0.01], [x + 7.5, y + 10.6 + pass * 0.01]], 0.5);
      }
    }
  }
}

function placeCrossing(row, column) {
  return [30 + column * 30, 67 + row * 14.5];
}

function writeInk([x, y]) {
  draw([[x, y + 2.4], [x + 26, y + 2.4]], 0.5);
  loop([x, y + 4.2, 26, 5], 0.5);
}

function drawCrossings() {
  const inkAt = (row, column) => {
    holdPen(INKS[row][1]);
    writeInk(placeCrossing(row, column));
  };
  const pencilAt = (row, column, lead, pressure, times = 1) => {
    const [x, y] = placeCrossing(row, column);

    holdPencil(lead, WORN_TIP_MM);

    for (let time = 0; time < times; time += 1) {
      shade([x + 7, y, 13, 11], pressure);
    }
  };

  label("Pencil and ink", 6, 62, { isTitle: true });
  CROSSINGS.forEach((text, column) => label(text, 34 + column * 30, 65.5));
  INKS.forEach(([name], row) => {
    label(name, 6, 73 + row * 14.5);
    inkAt(row, 2);
  });
  wait(30);

  INKS.forEach((_, row) => {
    pencilAt(row, 0, "HB", 0.35);
    pencilAt(row, 1, "6B", 1, 2);
    pencilAt(row, 2, "4B", 0.6);
    inkAt(row, 0);
    inkAt(row, 1);
    inkAt(row, 3);
    pencilAt(row, 3, "4B", 0.6);
  });
  wait(30);
}

/** Every ink by itself, to check that pencils change nothing about them. */
function drawInks() {
  INKS.forEach(([, name], row) => {
    holdPen(name);
    writeInk(placeCrossing(row, 0));
  });
  wait(4);
}

const WORKED = ["Untouched", "Smudge, one stroke", "Smudge, both ways, 3×", "Water, one stroke", "Water, scrubbed", "Eraser, one stroke", "Eraser, scrubbed"];

/** Works each swatch, across its lower half. */
function workSwatch(tool, x, y) {
  const strokes = { 1: 1, 2: 6, 3: 1, 4: 6, 5: 1, 6: 6 }[tool] ?? 0;
  const settings = { ...playground.settings, wetRadius: 2.5, wetStrength: 1 };

  if (strokes > 0) {
    hold(PENS[tool <= 2 ? "smudge" : tool <= 4 ? "water" : "eraser"], settings);
  }

  for (let stroke = 0; stroke < strokes; stroke += 1) {
    const ends = [[x - 2, y + 9.5], [x + 17, y + 9.5]];

    if (stroke % 2) {
      ends.reverse();
    }

    if (held.medium === PENS.water) {
      const place = ([left, top]) => ({ x: left - PAGE.width / 2, y: PAGE.height / 2 - top });

      last = held;

      for (let step = 0; step < 30; step += 1) {
        const at = (share) => place([ends[0][0] + (ends[1][0] - ends[0][0]) * share, ends[0][1]]);

        held.medium.work(playground.simulation, held.settings, { from: at(step / 30), to: at((step + 1) / 30), seconds: STEP_SECONDS, pressure: 0.6 });
        advance(STEP_SECONDS);
      }
    } else {
      draw(ends, 0.5);
    }
  }
}

/** Smudge, water and the eraser on graphite, and on graphite with ink over it. */
function drawWorked() {
  WORKED.forEach((text, tool) => {
    const y = 6 + tool * 15;

    label(text, 6, y + 7);

    for (const [column, lead] of ["2H", "HB", "6B"].entries()) {
      const x = 42 + column * 22;

      if (tool === 0) {
        label(lead, x + 6, 4.5);
      }

      holdPencil(lead, WORN_TIP_MM);
      shade([x, y, 15, 12], 0.6);
    }

    const x = 114;

    holdPencil("HB", TIP_MM);
    loop([x, y + 2, 15, 9], 0.6);
    holdPen("Rollerball, black");
    loop([x + 2, y + 5, 15, 5], 0.5);
  });
  label("HB, then ink", 116, 4.5);
  wait(20);
  WORKED.forEach((_, tool) => [42, 64, 86, 114].forEach((x) => workSwatch(tool, x, 6 + tool * 15)));
  wait(4);
}

/** Set `only` to a list of "grades", "passes", "crossings", "inks" and "worked". */
export function drawPencilSheet({ quality = "high", only = ["grades", "passes", "crossings"], changes = {} } = {}) {
  playground.playing = false;
  Object.assign(playground.settings, { quality, zoom: 1, ...changes });
  playground.page = PAGE;
  playground.applyQuality();
  playground.simulation.clear();
  labels = [];
  held = null;
  last = null;

  const parts = { grades: drawGrades, passes: drawPasses, crossings: drawCrossings, inks: drawInks, worked: drawWorked };

  only.forEach((part) => parts[part]());

  return `${playground.simulation.width} × ${playground.simulation.height} cells`;
}

/** Without `crop`, the whole sheet with its labels. `crop` is left, top and width in mm. */
export function takePicture({ width = 3000, crop = null } = {}) {
  const { canvas } = playground;
  const shown = crop?.[2] ?? PAGE.width;
  const zoom = PAGE.width / shown;
  const height = Math.round((width * PAGE.height) / PAGE.width);
  const view = crop ? { x: crop[0] + shown / 2 - PAGE.width / 2, y: PAGE.height / 2 - crop[1] - (shown * PAGE.height) / PAGE.width / 2 } : { x: 0, y: 0 };

  canvas.width = width;
  canvas.height = height;
  playground.settings.zoom = zoom;
  playground.view = view;
  playground.shownView = { ...view, zoom };
  playground.tool = last.settings;
  playground.lastTool = last.settings;
  playground.redrawAll = true;
  playground.draw();
  playground.gl.flushBatch?.();

  const picture = Object.assign(document.createElement("canvas"), { width, height });
  const context = picture.getContext("2d");

  context.drawImage(canvas, 0, 0);

  if (!crop) {
    const mm = width / PAGE.width;

    context.fillStyle = "#4a4438";
    labels.forEach(({ text, x, y, isTitle }) => {
      context.font = `${isTitle ? "600 " : ""}${(isTitle ? 2.6 : 2.1) * mm}px system-ui`;
      context.fillText(text, x * mm, y * mm);
    });
  }

  return picture.toDataURL("image/png");
}

/** How bright the shading of each grade is next to bare paper, and how much that varies, at each force. To compare with photos of swatches. */
export function measureTones() {
  drawPencilSheet({ only: ["grades"] });

  const read = (x, y) => {
    takePicture({ width: 1200, crop: [x, y, 5] });

    const { canvas } = playground;
    const copy = Object.assign(document.createElement("canvas"), { width: 480, height: 480 });
    const context = copy.getContext("2d");

    context.drawImage(canvas, 0, 0);

    const { data } = context.getImageData(0, 0, 480, 480);
    const tones = [];

    for (let index = 0; index < data.length; index += 4) {
      const [red, green, blue] = [0, 1, 2].map((part) => {
        const value = data[index + part] / 255;

        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });

      tones.push(0.2126 * red + 0.7152 * green + 0.0722 * blue);
    }

    const mean = tones.reduce((sum, tone) => sum + tone, 0) / tones.length;

    return [mean, Math.sqrt(tones.reduce((sum, tone) => sum + (tone - mean) ** 2, 0) / tones.length)];
  };
  const [paper] = read(60, 90);

  return FORCES.map((force, row) => `${force} N: ${GRADES.map((grade, column) => {
    const [mean, spread] = read(14 + column * 11.6 + 3.7, 11 + row * 16 + 2.5);

    return `${grade} ${(mean / paper).toFixed(2)}±${(spread / paper).toFixed(2)}`;
  }).join(" ")}`).join("\n");
}

/** How much liquid lies on each ink and in the paper under it, on average, so many seconds after a short line. Only with WebGL. */
export function measureWetness(times = [0, 1, 2, 4, 8, 16]) {
  const { gl, simulation } = playground;

  return INKS.map(([name, preset]) => {
    drawPencilSheet({ only: [] });
    holdPen(preset);
    draw([[40, 50], [46, 50]], 0.5);

    let waited = 0;

    return [name, ...times.map((time) => {
      wait(time - waited);
      waited = time;

      const [x, y, width, height] = [41, PAGE.height - 50.1, 4, 0.2].map((mm) => Math.round(mm / simulation.cell));
      const pixels = new Float32Array(width * height * 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, simulation.state.framebuffer);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.readPixels(x, y, width, height, gl.RGBA, gl.FLOAT, pixels);

      return [0, 1].map((part) => (pixels.reduce((sum, value, index) => sum + (index % 4 === part ? value : 0), 0) / (width * height)).toFixed(3)).join(" ");
    })].join(" | ");
  });
}

/** Checks findBumpHeight: the bumps found in the paper's surface against those it expects, in microns. Only with WebGL. */
export function compareBumps(widest = 0.2, changes = {}) {
  const { gl, simulation } = playground;
  const settings = { ...playground.settings, ...changes };
  const texel = SURFACE_TILE_MM / 2048;
  const framebuffer = gl.createFramebuffer();

  simulation.makePaper(settings);

  const readCopy = (level) => {
    const size = 2048 >> level;
    const pixels = new Float32Array(size * size * 4);

    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, simulation.paperSurface.texture, level);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.FLOAT, pixels);

    return (x, y) => {
      const at = (column, row) => pixels[(((row + size) % size) * size + ((column + size) % size)) * 4];
      const [left, below] = [Math.floor(x * size - 0.5), Math.floor(y * size - 0.5)];
      const [across, up] = [x * size - 0.5 - left, y * size - 0.5 - below];

      return (at(left, below) * (1 - across) + at(left + 1, below) * across) * (1 - up) + (at(left, below + 1) * (1 - across) + at(left + 1, below + 1) * across) * up;
    };
  };
  const wideLevel = Math.log2(widest / texel);
  const [wide, wider] = [readCopy(Math.floor(wideLevel)), readCopy(Math.floor(wideLevel) + 1)];
  const between = wideLevel % 1;

  return [0, 1, 2, 3, 4].map((level) => {
    const fine = readCopy(level);
    let squares = 0;

    for (let index = 0; index < 40000; index += 1) {
      const [x, y] = [(index * 0.754877666) % 1, (index * 0.569840291) % 1];

      squares += (fine(x, y) - wide(x, y) * (1 - between) - wider(x, y) * between) ** 2;
    }

    return { width: texel * 2 ** level, found: Math.sqrt(squares / 40000) * 1000, expected: findBumpHeight(settings, texel * 2 ** level, widest) * 1000 };
  });
}
