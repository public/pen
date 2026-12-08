// Saves pictures of a word while it dries, and measures how long its ink stays wet.
// Usage in the page, at 127.0.0.1: (await import("/visual-tests/capture-drying.js")).captureDrying("drying-new", "Royal blue")

import { keepOwnSettings, waitForRoom } from "./capture.js";
import { loadFromPage } from "./load-version.js";

const RECEIVER = "http://localhost:4748";
const { DEFAULT_SETTINGS, LOOKS } = await loadFromPage("settings");
const { playground } = window.penPlayground;
const FRAME = [640, 480];
const COLUMNS = 3;
// Grid cells around the word that are read back. Film in units of 55 microns: below 4 microns, paper starts to show through.
const AREA = [700, 400];
const WET_FILM = 0.075;
const READS_PER_SECOND = 10;

function setUpWord(look, changes) {
  const { values } = LOOKS.find(({ name }) => name === look);

  Object.assign(playground.settings, DEFAULT_SETTINGS, values, { letters: "own", text: "wet", loop: false, quality: "high", zoom: 9 }, changes);
  playground.applyQuality();
  playground.simulation.makePaper(playground.settings);
  playground.applySurface();
  playground.view = { x: 0, y: 0 };
  playground.shownView = { x: 0, y: 0, zoom: playground.settings.zoom };
  playground.draw();
  playground.simulation.clear();
  playground.planPerformance();
  playground.time = 0;
  // Otherwise the page itself would also move the ink on between reads.
  playground.playing = false;
}

function readFilm(pixels) {
  const { simulation } = playground;
  const { gl } = simulation;
  const [width, height] = AREA;

  gl.bindFramebuffer(gl.FRAMEBUFFER, simulation.state.framebuffer);
  gl.readBuffer(gl.COLOR_ATTACHMENT0);
  gl.readPixels((simulation.width - width) >> 1, (simulation.height - height) >> 1, width, height, gl.RGBA, gl.FLOAT, pixels);
}

function pickShare(sorted, share) {
  return sorted[Math.floor((sorted.length - 1) * share)];
}

/** Seconds that each inked cell stays wet: the middle value, and the value that the slowest tenth passes. */
export async function measureWetSeconds(look, changes = {}, seconds = 40) {
  const ownSettings = { ...localStorage };
  const cells = AREA[0] * AREA[1];
  const pixels = new Float32Array(cells * 4);
  const wetReads = new Uint16Array(cells);
  const deepest = new Float32Array(cells);

  setUpWord(look, changes);

  for (let read = 0; read < seconds * READS_PER_SECOND; read += 1) {
    for (let frame = 0; frame < 60 / READS_PER_SECOND; frame += 1) {
      playground.advance(1 / 60);
    }

    readFilm(pixels);

    for (let cell = 0; cell < cells; cell += 1) {
      const film = pixels[cell * 4];

      deepest[cell] = Math.max(deepest[cell], film);
      wetReads[cell] += film > WET_FILM ? 1 : 0;
    }

    if (read % READS_PER_SECOND === 0) {
      await new Promise((resolve) => setTimeout(resolve));
    }
  }

  keepOwnSettings(ownSettings);

  const lasting = [...wetReads.keys()].filter((cell) => deepest[cell] > 0.1).map((cell) => wetReads[cell] / READS_PER_SECOND);

  lasting.sort((first, second) => first - second);

  return { usual: pickShare(lasting, 0.5), slowest: pickShare(lasting, 0.9) };
}

/** A sheet of pictures. The pen stops writing after stopAt seconds, and the times count from there. */
export async function captureDrying(round, look, { changes = {}, stopAt = 2.2, times = [0, 1, 2, 3, 4, 6, 8, 10, 14] } = {}) {
  const ownSettings = { ...localStorage };
  const [width, height] = FRAME;
  const sheet = Object.assign(document.createElement("canvas"), { width: width * COLUMNS, height: height * Math.ceil(times.length / COLUMNS) });
  const context = sheet.getContext("2d");
  let elapsed = 0;

  await waitForRoom();
  setUpWord(look, changes);

  for (let frame = 0; frame < stopAt * 60; frame += 1) {
    playground.advance(1 / 60);
  }

  // Keeps the ink drying without writing on.
  playground.time = playground.performance.duration + 1;

  for (const [index, time] of times.entries()) {
    for (; elapsed < time - 1e-6; elapsed += 1 / 60) {
      playground.advance(1 / 60);
    }

    playground.redrawAll = true;
    playground.draw();

    const { canvas } = playground;
    const shownHeight = (canvas.width * height) / width;
    const left = width * (index % COLUMNS);
    const top = height * Math.floor(index / COLUMNS);

    context.drawImage(canvas, 0, (canvas.height - shownHeight) / 2, canvas.width, shownHeight, left, top, width, height);
    context.fillStyle = "#c00";
    context.font = "18px system-ui";
    context.fillText(`${time} s`, left + 8, top + 22);
  }

  keepOwnSettings(ownSettings);

  const name = look.toLowerCase().replaceAll(/[^a-z]+/g, "-");
  const picture = await new Promise((resolve) => sheet.toBlob(resolve, "image/jpeg", 0.95));
  const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${name}`, { method: "POST", body: picture });

  if (!ok) {
    throw new Error(`The receiver did not save ${name}`);
  }
}
