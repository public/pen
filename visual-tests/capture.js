// Takes the same set of pictures from whichever version of the playground this is loaded into.
// Usage in the page: (await import("/visual-tests/capture.js")).captureRound("r90", { only: ["web-wet"] })

import { loadFromPage } from "./load-version.js";
import { drawRuler } from "./ruler.js";

const RECEIVER = "http://localhost:4748";
const { DEFAULT_SETTINGS, LOOKS, describeInkPhysics } = await loadFromPage("settings");

const BACKLIT = { backlight: 1, brightness: 0.08, fill: 0.2 };
const ROUGH = { tooth: 1, toothSize: 0.5, fibres: 0.45, lightElevation: 12 };
const SCAN = { text: "Serenity", nibWidth: 0.45, letterSize: 4, slant: 4, inkColor: "#5650b8", strength: 1 };

// look: name in LOOKS. seconds: how much is written. back: mm from the pen tip to the middle of the picture.
// drying: seconds left to dry afterwards. crop: pixels kept, for pictures meant to be seen at their real size.
const SHOTS = {
  "royal-blue-wet": { look: "Royal blue", changes: { zoom: 6 }, seconds: 5, back: 4, drying: 0 },
  "royal-blue-dry": { look: "Royal blue", changes: { zoom: 6 }, seconds: 5, back: 4, drying: 40 },
  "royal-blue-overhead": { look: "Royal blue", changes: { zoom: 9, lightElevation: 76 }, seconds: 4.7, back: 8, drying: 0 },
  "overlap-overhead": { look: "Royal blue", changes: { zoom: 9, lightElevation: 76 }, seconds: 4.7, back: 2.5, drying: 0 },
  "overlap-wet": { look: "Royal blue", changes: { zoom: 9 }, seconds: 4.7, back: 2.5, drying: 0 },
  "wet-over-dry": { look: "Royal blue", changes: { zoom: 7, lightElevation: 60 }, seconds: 5, drying: 60, over: "xxxx", overSeconds: 2.2, back: 2.5 },
  "royal-blue-low-light": { look: "Royal blue", changes: { zoom: 6, lightElevation: 18 }, seconds: 5, back: 4, drying: 0 },
  "burgundy-wet": { look: "Broad stub, burgundy", changes: { zoom: 5 }, seconds: 5, back: 6, drying: 0 },
  "burgundy-dry": { look: "Broad stub, burgundy", changes: { zoom: 5 }, seconds: 5, back: 6, drying: 40 },
  "teal-sheen-dry": { look: "Teal, red sheen", changes: { zoom: 6, lightElevation: 74 }, seconds: 5, back: 5, drying: 45 },
  "backlit-laid": { look: "Flex nib, iron gall", changes: { ...BACKLIT, zoom: 4 }, seconds: 5, back: 5, drying: 10 },
  "backlit-notepad": { look: "Cheap notepad", changes: { ...BACKLIT, zoom: 8 }, seconds: 3.6, back: 3, drying: 12 },
  "rough-low-light-dry": { look: "Royal blue", changes: { ...ROUGH, zoom: 5, skipping: 0.8 }, seconds: 5, back: 4, drying: 20 },
  "rough-low-light-wet": { look: "Teal, red sheen", changes: { ...ROUGH, zoom: 9 }, seconds: 5, back: 2, drying: 0 },
  "highlighter-yellow": { look: "Highlighter, yellow", changes: { zoom: 3 }, seconds: Infinity, middle: 12, drying: 6 },
  "highlighter-pink": { look: "Highlighter, pink", changes: { zoom: 7 }, seconds: Infinity, middle: 8, drying: 6 },
  "dents": { look: "Dry pen, dents only", changes: { zoom: 5, lightElevation: 16 }, seconds: 5, back: 4, drying: 0 },
  "reading-wet": { look: "Royal blue", changes: { zoom: 1.6 }, seconds: 5, back: 12, drying: 0, crop: [1200, 800] },
  "reading-dry": { look: "Royal blue", changes: { zoom: 1.6 }, seconds: 5, back: 12, drying: 40, crop: [1200, 800] },
  // Matched to flat scans of Waterman Serenity Blue, to be judged against them: see references/photo-targets.md.
  "scan-cream": { look: "Royal blue", changes: { ...SCAN, paperColor: "#f5f0e1", wicking: 0.08 }, micronsPerPixel: 58, seconds: Infinity, drying: 60, crop: [560, 320] },
  "scan-smooth-white": { look: "Royal blue", changes: { ...SCAN, paperColor: "#f2f2f3", tooth: 0.5, pressing: 1, mottle: 0.75, absorbency: 0.08, feathering: 0.02, wicking: 0.04 }, micronsPerPixel: 58, seconds: Infinity, drying: 60, crop: [560, 320] },
  "scan-copy-paper": { look: "Cheap notepad", changes: { ...SCAN, paperColor: "#eeedf3", ruling: "none", wicking: 0.11 }, micronsPerPixel: 55, seconds: Infinity, drying: 60, crop: [560, 320] },
  "web-wet": { look: "Royal blue", changes: { zoom: 1, surface: "web" }, seconds: 6, drying: 0, crop: [1200, 800] },
  "web-dry": { look: "Broad stub, burgundy", changes: { zoom: 1, surface: "web" }, seconds: 6, drying: 40, crop: [1200, 800] },
};

// Films, 60 frames a second. from and seconds: the part of the writing filmed. focusAt: when the pen is near the middle, which is then moved
// back and up by that many mm. drying and light: films finished writing after that many seconds, while the light rises
// between the two heights in degrees and sinks again.
const CLIPS = {
  "clip-overlap": { look: "Royal blue", changes: { zoom: 9 }, from: 3.5, seconds: 6, focusAt: 4.7, back: 2.5, up: 2.2 },
  "clip-overlap-overhead": { look: "Royal blue", changes: { zoom: 9, lightElevation: 76 }, from: 3.5, seconds: 6, focusAt: 4.7, back: 2.5, up: 2.2 },
  "clip-overlap-low-light": { look: "Royal blue", changes: { zoom: 9, lightElevation: 18 }, from: 3.5, seconds: 6, focusAt: 4.7, back: 2.5, up: 2.2 },
  "clip-burgundy": { look: "Broad stub, burgundy", changes: { zoom: 5 }, from: 3.2, seconds: 7, focusAt: 5, back: 1, up: -3 },
  "clip-teal-rough": { look: "Teal, red sheen", changes: { ...ROUGH, zoom: 8 }, from: 3.9, seconds: 6, focusAt: 5, back: 3, up: 3 },
  "sheen-teal": { look: "Teal, red sheen", changes: { zoom: 6 }, seconds: 5, focusAt: 5, back: 3, up: 2, drying: 45, light: [48, 86] },
  "sheen-teal-reading": { look: "Teal, red sheen", changes: { zoom: 1.6 }, seconds: 5, focusAt: 5, back: 7, up: 1, drying: 45, light: [48, 86] },
  "sheen-teal-rough": { look: "Teal, red sheen", changes: { ...ROUGH, zoom: 6 }, seconds: 5, focusAt: 5, back: 3, up: 2, drying: 45, light: [48, 86] },
  "sheen-royal-blue": { look: "Royal blue", changes: { zoom: 6 }, seconds: 5, focusAt: 4.7, back: 2.5, up: 2.2, drying: 40, light: [48, 86] },
  "sheen-violet": { look: "Violet, gold shimmer", changes: { zoom: 5, shimmer: 0 }, seconds: 5, focusAt: 5, back: 3, up: 2, drying: 45, light: [48, 86] },
  // Long enough to see the ink dry. The reading ones are twice as big as life on Alex's monitor.
  "drying-royal-blue": { look: "Royal blue", changes: { text: "wet", zoom: 7.5 }, from: 1, seconds: 13, middle: { x: 0, y: 0 } },
  "drying-royal-blue-overhead": { look: "Royal blue", changes: { text: "wet", zoom: 7.5, lightElevation: 76 }, from: 1, seconds: 13, middle: { x: 0, y: 0 } },
  "drying-burgundy": { look: "Broad stub, burgundy", changes: { text: "wet", zoom: 5 }, from: 1, seconds: 15, middle: { x: 0, y: 0 } },
  "drying-notepad": { look: "Cheap notepad", changes: { text: "wet", zoom: 7.5 }, from: 1, seconds: 8, middle: { x: 0, y: 0 } },
  "reading-drying-royal-blue": { look: "Royal blue", changes: { text: "still wet", zoom: 1.13 }, from: 0, seconds: 16, middle: { x: 0, y: 0 } },
  "reading-drying-burgundy": { look: "Broad stub, burgundy", changes: { text: "still wet", zoom: 1.13 }, from: 0, seconds: 18, middle: { x: 0, y: 0 } },
  "web-drying-royal-blue": { look: "Royal blue", changes: { text: "still wet", zoom: 1, surface: "web" }, from: 0, seconds: 16, middle: { x: 0, y: 0 } },
  "clip-reading": { look: "Royal blue", changes: { zoom: 1.6 }, from: 0, seconds: 9, focusAt: 5, back: 7, up: 1 },
};
const CLIP_SIZE = [1200, 1100];
// For films of a fit. The camera stays still, because fits write at different paces. Both go on until most of the ink has dried.
const FIT_VIEWS = {
  close: { zoom: 6.5, from: 1, seconds: 8, middle: { x: 2, y: 0 } },
  reading: { zoom: 2.2, from: 0, seconds: 10, middle: { x: 0, y: 0 } },
};

// Microns per picture pixel. Alex's monitor shows 100 microns per pixel, so "life" is as big there as on real paper.
export const SEEN_SIZES = {
  life: { micronsPerPixel: 100, crop: [1300, 900] },
  double: { micronsPerPixel: 50, crop: [1500, 1100] },
  // Room for a whole drawing.
  drawing: { micronsPerPixel: 78, crop: [1500, 1150] },
};
const HANDWRITING = { text: "The ink is still wet where the pen slowed down.", letterSize: 3 };

const { playground, jumpTo } = window.penPlayground;

function createCanvas(width, height) {
  return Object.assign(document.createElement("canvas"), { width, height });
}

/** Redraws the demo page's boxes and words on a canvas, because a page cannot be read back as pixels. */
function paintWebPage(context, scale) {
  const { content, stage } = playground.webPage;
  const origin = stage.getBoundingClientRect();
  const range = document.createRange();
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);

  context.setTransform(scale, 0, 0, scale, -origin.left * scale, -origin.top * scale);
  context.fillStyle = "#fff";
  context.fillRect(origin.left, origin.top, origin.width, origin.height);

  for (const box of content.querySelectorAll("b")) {
    const { left, top, width, height } = box.getBoundingClientRect();

    context.fillStyle = getComputedStyle(box).backgroundColor;
    context.fillRect(left, top, width, height);
  }

  while (walker.nextNode()) {
    const style = getComputedStyle(walker.currentNode.parentElement);

    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    context.fillStyle = style.color;
    context.textBaseline = "middle";

    for (const word of walker.currentNode.data.matchAll(/\S+/g)) {
      range.setStart(walker.currentNode, word.index);
      range.setEnd(walker.currentNode, word.index + word[0].length);

      const { left, top, height } = range.getBoundingClientRect();

      context.fillText(word[0], left, top + height / 2);
    }
  }

  context.setTransform(1, 0, 0, 1, 0, 0);
}

/** The middle of everything inked, in pixels. Grain in low light can be as dark as 180. */
function findInk(canvas) {
  const context = canvas.getContext("2d");
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  const bounds = { left: width, right: 0, top: height, bottom: 0 };

  for (let y = 0; y < height; y += 4) {
    for (let x = 0; x < width; x += 4) {
      if (data[(y * width + x) * 4] < 130) {
        bounds.left = Math.min(bounds.left, x);
        bounds.right = Math.max(bounds.right, x);
        bounds.top = Math.min(bounds.top, y);
        bounds.bottom = Math.max(bounds.bottom, y);
      }
    }
  }

  if (bounds.right < bounds.left) {
    throw new Error("Nothing was drawn");
  }

  return { x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2 };
}

function addRuler(picture) {
  const { page, canvas, shownView } = playground;

  return drawRuler(picture, (canvas.width * shownView.zoom) / page.width);
}

/** Crops around the ink, the middle of the view, or a fixed point in pixels. */
function takePicture(crop, aroundInk, fixedMiddle) {
  const { canvas } = playground;
  const picture = createCanvas(canvas.width, canvas.height);
  const context = picture.getContext("2d");
  let middle = fixedMiddle ?? { x: canvas.width / 2, y: canvas.height / 2 };

  context.drawImage(canvas, 0, 0);

  if (!fixedMiddle && (aroundInk || playground.overWebPage)) {
    middle = findInk(picture);
  }

  if (playground.overWebPage) {
    paintWebPage(context, canvas.width / canvas.clientWidth);
    context.globalCompositeOperation = "multiply";
    context.drawImage(canvas, 0, 0);
    context.globalCompositeOperation = "lighter";
    context.drawImage(playground.webPage.lightCanvas, 0, 0);
  }

  if (!crop) {
    return picture;
  }

  const [width, height] = crop;
  const left = Math.round(Math.min(Math.max(middle.x - width / 2, 0), canvas.width - width));
  const top = Math.round(Math.min(Math.max(middle.y - height / 2, 0), canvas.height - height));
  const cropped = createCanvas(width, height);

  cropped.getContext("2d").drawImage(picture, left, top, width, height, 0, 0, width, height);

  return cropped;
}

function setUpPlayground({ look, changes }, extra) {
  const { values } = LOOKS.find(({ name }) => name === look);

  Object.assign(playground.settings, DEFAULT_SETTINGS, values, { letters: "own", text: "Wet ink", loop: false, quality: "high" }, changes, extra);
  playground.applyQuality();
  playground.simulation.makePaper(playground.settings);
  playground.applySurface();
  playground.view = { x: 0, y: 0 };
  playground.shownView = { x: 0, y: 0, zoom: playground.settings.zoom };
  playground.draw();
  playground.planPerformance();
}

/** Writes more on top of the ink already there. */
function writeOver(text, seconds) {
  playground.settings.text = text;
  playground.planPerformance();
  playground.time = 0;

  for (let elapsed = 0; elapsed < seconds; elapsed += 1 / 60) {
    playground.advance(1 / 60);
  }
}

function letDry(seconds) {
  const { settings, simulation } = playground;

  for (let step = 0; step < seconds * 60; step += 1) {
    simulation.advance(1 / 60, 6, describeInkPhysics(settings), playground.medium.delivery(settings));
  }
}

/** The middle of everything the pen will write, in mm. */
function findWriting() {
  const { x, y, height } = playground.performance;
  const bounds = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };

  for (let index = 0; index < x.length; index += 1) {
    if (height[index] === 0) {
      bounds.left = Math.min(bounds.left, x[index]);
      bounds.right = Math.max(bounds.right, x[index]);
      bounds.bottom = Math.min(bounds.bottom, y[index]);
      bounds.top = Math.max(bounds.top, y[index]);
    }
  }

  return { x: (bounds.left + bounds.right) / 2, y: (bounds.bottom + bounds.top) / 2 };
}

function chooseMiddle({ back = 0, middle, micronsPerPixel }) {
  if (middle !== undefined) {
    return { x: middle, y: 0 };
  }

  if (micronsPerPixel) {
    return findWriting();
  }

  const { tip } = playground;

  return { x: tip.x - back, y: tip.y + 1 };
}

function setUpShot(shot, extra) {
  const { seconds, drying, over, overSeconds, crop, micronsPerPixel } = shot;

  setUpPlayground(shot, extra);

  if (micronsPerPixel) {
    const { page, canvas, settings } = playground;
    // Low draws fewer pixels than some of these pictures have.
    const enlarged = Math.max(1, crop[0] / canvas.width, crop[1] / canvas.height);

    if (enlarged > 1) {
      canvas.width = Math.ceil(canvas.width * enlarged);
      canvas.height = Math.ceil(canvas.height * enlarged);
    }

    const zoom = (page.width * 1000) / (canvas.width * micronsPerPixel);

    // The view cannot show more than the sheet, so a smaller picture shows it smaller.
    if (zoom < 1) {
      canvas.width = Math.round(canvas.width * zoom);
      canvas.height = Math.round(canvas.height * zoom);
    }

    settings.zoom = Math.max(1, zoom);
  }

  jumpTo(Math.min(seconds, playground.performance.duration + 0.1));

  const { simulation } = playground;
  const before = simulation.measureDye();

  letDry(drying);

  const drift = simulation.measureDye() / before - 1;

  if (over) {
    writeOver(over, overSeconds);
  }

  lookAt(chooseMiddle(shot));

  return drift;
}

function lookAt(wanted) {
  const { zoom } = playground.settings;

  playground.view = playground.limitView(wanted, zoom);
  playground.shownView = { ...playground.view, zoom };
  playground.redrawAll = true;
  playground.draw();
}

export function filmClip(clip, extra) {
  const frames = [];

  setUpPlayground(clip, extra);

  let { middle } = clip;

  if (!middle) {
    jumpTo(clip.focusAt);
    middle = { x: playground.tip.x - clip.back, y: playground.tip.y + clip.up };
  }

  let inkMiddle;

  // The demo page puts the writing where its form is, not in the middle.
  if (playground.overWebPage) {
    const { canvas } = playground;
    const finished = createCanvas(canvas.width, canvas.height);

    jumpTo(playground.performance.duration + 0.1);
    lookAt(middle);
    finished.getContext("2d").drawImage(canvas, 0, 0);
    inkMiddle = findInk(finished);
  }

  jumpTo(clip.light ? playground.performance.duration + 0.1 : clip.from);

  if (clip.light) {
    letDry(clip.drying);
  }

  for (let frame = 0; frame < clip.seconds * 60; frame += 1) {
    if (clip.light) {
      const [low, high] = clip.light;

      playground.settings.lightElevation = low + (high - low) * (0.5 - 0.5 * Math.cos((2 * Math.PI * frame) / (clip.seconds * 60)));
    } else {
      playground.advance(1 / 60);
    }

    lookAt(middle);

    // toBlob waits for idle time, which a hidden page hardly gets.
    const encoded = addRuler(takePicture(CLIP_SIZE, false, inkMiddle)).toDataURL("image/jpeg", 0.95);

    frames.push(Uint8Array.from(atob(encoded.slice(encoded.indexOf(",") + 1)), (character) => character.charCodeAt(0)));
  }

  return new Blob(frames);
}

/** Films are sent as JPEG frames joined end to end, which the receiver turns into an MP4. */
export async function filmRound(round, { only = Object.keys(CLIPS), extra = {}, seconds } = {}) {
  const ownSettings = { ...localStorage };
  const report = [];

  await waitForRoom();

  for (const name of only) {
    const { ok } = await fetch(`${RECEIVER}/clips/${round}/${name}`, { method: "POST", body: filmClip({ ...CLIPS[name], ...(seconds && { seconds }) }, extra) });

    report.push(`${name}: ${ok ? "saved" : "NOT SAVED"}`);
  }

  keepOwnSettings(ownSettings);

  return report.join("\n");
}

/** Films a scan's paper with a fit's settings. view is a name in FIT_VIEWS. */
export async function filmFitShot(round, paper, view, extra) {
  const { look, changes } = SHOTS[paper];
  const { zoom, ...timing } = FIT_VIEWS[view];
  const film = filmClip({ look, changes: { ...changes, zoom }, ...timing }, extra);
  const { ok } = await fetch(`${RECEIVER}/clips/${round}/${paper}-${view}`, { method: "POST", body: film });

  if (!ok) {
    throw new Error(`The receiver did not save ${paper} ${view}`);
  }
}

export function keepOwnSettings(ownSettings) {
  function restoreSettings() {
    localStorage.clear();
    Object.assign(localStorage, ownSettings);
  }

  restoreSettings();
  addEventListener("pagehide", restoreSettings);
}

export async function waitForRoom() {
  const room = playground.renderer.reflectedRoom;

  for (let waited = 0; room && "photo" in room && !room.photo; waited += 50) {
    if (waited > 10000) {
      throw new Error("The room photo did not load");
    }

    playground.settings.room = "studio";
    playground.draw();
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

function measureFrames() {
  const { gl } = playground;
  const pixel = new Uint8Array(4);
  const times = [];

  for (let frame = 0; frame < 150; frame += 1) {
    const started = performance.now();

    playground.advance(1 / 60);
    playground.draw();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    times.push(performance.now() - started);
  }

  times.splice(0, 30);
  times.sort((first, second) => first - second);

  return `median ${times[60].toFixed(1)} ms, p95 ${times[114].toFixed(1)} ms`;
}

/** One shot as a canvas, without saving it. */
export function renderShot(name, extra = {}) {
  setUpShot(SHOTS[name], extra);

  return takePicture(SHOTS[name].crop, Boolean(SHOTS[name].micronsPerPixel));
}

/** Ordinary handwriting on a scan's paper, to be shown pixel for pixel. size is a name in SEEN_SIZES. */
export function renderHandwriting(paper, size, extra = {}) {
  const shot = { ...SHOTS[paper], ...SEEN_SIZES[size] };

  setUpShot(shot, { ...HANDWRITING, ...extra });

  return addRuler(takePicture(shot.crop, true));
}

/** Several lines of writing at a scan's size, to be measured. */
export function renderLines(paper, extra = {}) {
  const shot = { ...SHOTS[paper], crop: [1500, 1100] };

  setUpShot(shot, extra);

  return takePicture(shot.crop, true);
}

/** The visitor's own settings are put back afterwards; reload the page to see them. */
export async function captureRound(round, { only = Object.keys(SHOTS), extra = {} } = {}) {
  const ownSettings = { ...localStorage };
  const report = [];

  await waitForRoom();

  for (const name of only) {
    const drift = setUpShot(SHOTS[name], extra);
    const picture = takePicture(SHOTS[name].crop, Boolean(SHOTS[name].micronsPerPixel));
    const blob = await new Promise((resolve) => picture.toBlob(resolve, "image/jpeg", 0.95));
    const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${name}`, { method: "POST", body: blob });

    report.push(`${name}: ${ok ? "saved" : "NOT SAVED"}, dye drift ${drift.toExponential(1)}`);
  }

  report.push(`${playground.settings.surface}: ${measureFrames()}`, `GL error ${playground.gl.getError()}`);

  keepOwnSettings(ownSettings);

  return report.join("\n");
}
