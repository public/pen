// Takes the same set of pictures from whichever version of the playground this is loaded into.
// Usage in the page: (await import("/visual-tests/capture.js")).captureRound("r90", { only: ["web-wet"] })

const RECEIVER = "http://localhost:4748";
const { DEFAULT_SETTINGS, LOOKS, describeInkPhysics } = await import(new URL("src/settings.js", document.baseURI));

const BACKLIT = { backlight: 1, brightness: 0.08, fill: 0.2 };
const ROUGH = { tooth: 1, toothSize: 0.5, fibres: 0.45, lightElevation: 12 };

// look: name in LOOKS. seconds: how much is written. back: mm from the pen tip to the middle of the picture.
// drying: seconds left to dry afterwards. crop: pixels kept, for pictures meant to be seen at their real size.
const SHOTS = {
  "royal-blue-wet": { look: "Royal blue", changes: { zoom: 6 }, seconds: 5, back: 4, drying: 0 },
  "royal-blue-dry": { look: "Royal blue", changes: { zoom: 6 }, seconds: 5, back: 4, drying: 40 },
  "royal-blue-overhead": { look: "Royal blue", changes: { zoom: 9, lightElevation: 76 }, seconds: 4.7, back: 8, drying: 0 },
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
  "web-wet": { look: "Royal blue", changes: { zoom: 1, surface: "web" }, seconds: 6, drying: 0, crop: [1200, 800] },
  "web-dry": { look: "Broad stub, burgundy", changes: { zoom: 1, surface: "web" }, seconds: 6, drying: 40, crop: [1200, 800] },
};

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

/** The middle of everything inked, in pixels. The ink layer is white where there is none. */
function findInk(canvas) {
  const context = canvas.getContext("2d");
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  const bounds = { left: width, right: 0, top: height, bottom: 0 };

  for (let y = 0; y < height; y += 4) {
    for (let x = 0; x < width; x += 4) {
      if (data[(y * width + x) * 4] < 200) {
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

function takePicture(crop) {
  const { canvas } = playground;
  const picture = createCanvas(canvas.width, canvas.height);
  const context = picture.getContext("2d");
  let middle = { x: canvas.width / 2, y: canvas.height / 2 };

  context.drawImage(canvas, 0, 0);

  if (playground.overWebPage) {
    middle = findInk(picture);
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

function setUpShot({ look, changes, seconds, back = 0, middle, drying }, extra) {
  const { values } = LOOKS.find(({ name }) => name === look);

  Object.assign(playground.settings, DEFAULT_SETTINGS, values, { text: "Wet ink", loop: false, quality: "high" }, changes, extra);
  playground.applyQuality();
  playground.simulation.makePaper(playground.settings);
  playground.applySurface();
  playground.view = { x: 0, y: 0 };
  playground.shownView = { x: 0, y: 0, zoom: playground.settings.zoom };
  playground.draw();
  playground.planPerformance();
  jumpTo(Math.min(seconds, playground.performance.duration + 0.1));

  const { tip, settings, simulation } = playground;
  const wanted = middle === undefined ? { x: tip.x - back, y: tip.y + 1 } : { x: middle, y: 0 };
  const before = simulation.measureDye();

  for (let step = 0; step < drying * 60; step += 1) {
    simulation.advance(1 / 60, 6, describeInkPhysics(settings), playground.medium.delivery(settings));
  }

  playground.view = playground.limitView(wanted, settings.zoom);
  playground.shownView = { ...playground.view, zoom: settings.zoom };
  playground.redrawAll = true;
  playground.draw();

  return simulation.measureDye() / before - 1;
}

async function waitForRoom() {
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

/** The visitor's own settings are put back afterwards; reload the page to see them. */
export async function captureRound(round, { only = Object.keys(SHOTS), extra = {} } = {}) {
  const ownSettings = { ...localStorage };
  const report = [];

  await waitForRoom();

  for (const name of only) {
    const drift = setUpShot(SHOTS[name], extra);
    const picture = takePicture(SHOTS[name].crop);
    const blob = await new Promise((resolve) => picture.toBlob(resolve, "image/jpeg", 0.95));
    const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${name}`, { method: "POST", body: blob });

    report.push(`${name}: ${ok ? "saved" : "NOT SAVED"}, dye drift ${drift.toExponential(1)}`);
  }

  report.push(`${playground.settings.surface}: ${measureFrames()}`, `GL error ${playground.gl.getError()}`);

  function restoreSettings() {
    localStorage.clear();
    Object.assign(localStorage, ownSettings);
  }

  restoreSettings();
  addEventListener("pagehide", restoreSettings);

  return report.join("\n");
}
