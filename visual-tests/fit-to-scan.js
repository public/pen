// Searches for the ink, pen and paper settings whose renders measure most like real scans.
// One ink and pen are shared by every scan; each paper has its own settings.
// A blind search, good for a rough start from far away: refine-fit.js then finishes the job with far fewer renders.
// Usage in the page: (await import("/visual-tests/fit-to-scan.js")).fit({ name: "serenity", rounds: 60 }).
// Open the page at 127.0.0.1, so a long search stays away from the settings saved for localhost.
// Progress is saved to visual-tests/fits/<name>.json.

import { keepOwnSettings, renderShot, waitForRoom } from "./capture.js";
import { loadFromPage } from "./load-version.js";

const RECEIVER = "http://localhost:4748";

const { DEFAULT_SETTINGS } = await loadFromPage("settings");

// Added from outside, so that frozen versions without this setting can be fitted with it too.
if (!("feedSpeed" in DEFAULT_SETTINGS)) {
  const { medium } = window.penPlayground.playground;
  const describeDelivery = medium.delivery;

  medium.delivery = (settings) => {
    const delivery = describeDelivery.call(medium, settings);

    return { ...delivery, feedRate: delivery.feedRate * (settings.feedSpeed ?? 1) };
  };
}

const TONES = [0.1, 0.25, 0.5, 0.75, 0.9];
// The scanner sharpened the scans. That only reaches about 2 pixels, so pictures are softened by about as much
// before they are measured, and nothing is read from the line's very edge or from fine grain.
const SOFTENING = 1.5;
const CORE = 3;
const FRINGE = 5;
// Pixels, about 0.5 to 2 mm. A histogram says how much of each tone there is; these say how it is spread along the line.
const DISTANCES = [8, 16, 32];

// Setting: smallest, largest, start. Ink channels are linear light; the rest are the playground's own sliders.
export const SHARED = {
  inkRed: [0.01, 0.5, 0.093],
  inkGreen: [0.01, 0.5, 0.08],
  inkBlue: [0.1, 0.95, 0.479],
  nibWidth: [0.3, 0.8, 0.45],
  flow: [0.2, 1, 0.55],
  edgeDarkening: [0, 1, 0.5],
  dyeSplit: [0, 1, 0.3],
  // Nobody knows how the scans' writer moved, and both change the tone along a line.
  pace: [0.5, 2, 1],
  pressureVariation: [0, 1, 0.55],
  // Times the nib's own rate of filling. At 1 a fast pen leaves a third of a slow pen's ink; real ink varies far less.
  feedSpeed: [1, 20, 5],
};

export const PER_PAPER = {
  absorbency: [0.02, 0.9, 0.2],
  feathering: [0, 0.6, 0.1],
  tooth: [0, 1, 0.3],
  fibres: [0, 1, 0.3],
  scatter: [0, 0.15, 0.025],
};

export const PAPERS = ["scan-cream", "scan-smooth-white", "scan-copy-paper"];

function toHex(channels) {
  let hex = "#";

  for (const channel of channels) {
    const encoded = channel <= 0.0031308 ? channel * 12.92 : 1.055 * Math.pow(channel, 1 / 2.4) - 0.055;
    hex += Math.round(Math.min(1, Math.max(0, encoded)) * 255).toString(16).padStart(2, "0");
  }

  return hex;
}

/** The playground settings for one paper. */
export function describeSettings(shared, paper) {
  const { inkRed, inkGreen, inkBlue, ...pen } = shared;

  return { ...pen, ...paper, inkColor: toHex([inkRed, inkGreen, inkBlue]), strength: 1 };
}

export function readPixels(canvas) {
  const { width, height } = canvas;
  const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
  const pixels = new Float32Array(width * height * 3);

  for (let index = 0; index < width * height; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      pixels[index * 3 + channel] = data[index * 4 + channel] / 255;
    }
  }

  return { pixels, width, height };
}

/** A Gaussian blur, in pixels. */
export function soften({ pixels, width, height }, spread) {
  const reach = Math.ceil(spread * 3);
  const shares = [];

  for (let offset = -reach; offset <= reach; offset += 1) {
    shares.push(Math.exp((-offset * offset) / (2 * spread * spread)));
  }

  const total = shares.reduce((sum, share) => sum + share, 0);
  const across = new Float32Array(pixels.length);
  const softened = new Float32Array(pixels.length);

  function blurAlong(from, to, stepAcross, stepDown) {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        for (let channel = 0; channel < 3; channel += 1) {
          let sum = 0;

          for (let offset = -reach; offset <= reach; offset += 1) {
            const row = Math.min(height - 1, Math.max(0, y + offset * stepDown));
            const column = Math.min(width - 1, Math.max(0, x + offset * stepAcross));
            sum += from[(row * width + column) * 3 + channel] * shares[offset + reach];
          }

          to[(y * width + x) * 3 + channel] = sum / total;
        }
      }
    }
  }

  blurAlong(pixels, across, 1, 0);
  blurAlong(across, softened, 0, 1);

  return { pixels: softened, width, height };
}

function pickAt(values, share) {
  return values[Math.min(values.length - 1, Math.floor(share * values.length))];
}

function sortedValues(values) {
  return Float32Array.from(values).sort();
}

function shrink(mask, width, height) {
  const smaller = new Uint8Array(mask.length);

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      smaller[index] = mask[index] & mask[index - 1] & mask[index + 1] & mask[index - width] & mask[index + width];
    }
  }

  return smaller;
}

function grow(mask, width, height) {
  const larger = new Uint8Array(mask.length);

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      larger[index] = mask[index] | mask[index - 1] | mask[index + 1] | mask[index - width] | mask[index + width];
    }
  }

  return larger;
}

function repeat(change, times, mask, width, height) {
  let changed = mask;

  for (let time = 0; time < times; time += 1) {
    changed = change(changed, width, height);
  }

  return changed;
}

function toLight(value) {
  return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}

function readMedian(values, mask) {
  return pickAt(sortedValues(values.filter((_, index) => mask[index])), 0.5);
}

/** Numbers that depend neither on which letters were written nor on mild sharpening. Tones are logs of linear light, with the paper as 1. */
export function measure(picture) {
  const { pixels, width, height } = picture;
  const { pixels: soft } = soften(picture, SOFTENING);
  const count = width * height;
  const blank = new Uint8Array(count);
  const red = new Float32Array(count);

  for (let index = 0; index < count; index += 1) {
    red[index] = pixels[index * 3];
    blank[index] = pixels[index * 3 + 2] - pixels[index * 3] < 0.06 ? 1 : 0;
  }

  const paperRed = readMedian(red, blank);
  const paperBlueness = readMedian(red.map((value, index) => pixels[index * 3 + 2] - value), blank);
  const darkness = red.map((_, index) => paperRed - soft[index * 3]);
  const clearlyInk = darkness.map((dark, index) => (dark > 0.15 && !blank[index] ? 1 : 0));
  // Halfway between paper and ink, sharpening hardly moves the outline.
  const outlineLevel = readMedian(darkness, clearlyInk) / 2;

  let ink = new Uint8Array(count);
  // Printed dots are dark but not blue.
  const dots = new Uint8Array(count);

  for (let index = 0; index < count; index += 1) {
    const blueness = soft[index * 3 + 2] - soft[index * 3];
    ink[index] = darkness[index] > outlineLevel && blueness > 0.06 ? 1 : 0;
    dots[index] = darkness[index] > 0.08 && blueness < paperBlueness + 0.04 ? 1 : 0;
  }

  ink = grow(shrink(ink, width, height), width, height);

  const nearDots = repeat(grow, 3, dots, width, height);
  const nearInk = repeat(grow, FRINGE, ink, width, height);
  const core = repeat(shrink, CORE, ink, width, height);
  const fringe = repeat(grow, FRINGE - 1, ink, width, height).map((inside, index) => nearInk[index] && !inside && !nearDots[index] ? 1 : 0);
  const bare = repeat(grow, 4, nearInk, width, height).map((near, index) => (near || nearDots[index] ? 0 : 1));

  const found = {};
  const inkTones = [];
  let green;

  for (const [channel, name] of ["red", "green", "blue"].entries()) {
    const light = new Float32Array(count);

    for (let index = 0; index < count; index += 1) {
      light[index] = toLight(soft[index * 3 + channel]);
    }

    const white = readMedian(light, bare);
    const unsorted = light.filter((_, index) => core[index]);
    const tones = sortedValues(unsorted);

    inkTones.push(unsorted.map((value) => Math.log(Math.max(value / white, 0.005))));

    for (const share of TONES) {
      found[`${name} ${share * 100}%`] = Math.log(Math.max(pickAt(tones, share) / white, 0.005));
    }

    if (name === "green") {
      green = light;
      found.fringe = Math.log(readMedian(light, fringe) / white);
    }
  }

  let laidDown = 0;
  let outline = 0;
  const inner = shrink(ink, width, height);

  for (let index = 0; index < count; index += 1) {
    laidDown += nearInk[index] ? paperRed - red[index] : 0;
    outline += ink[index] - inner[index];
  }

  found["ink laid down"] = Math.log(Math.max(laidDown, 1) / Math.max(outline / 2, 1));
  found["line width"] = Math.log(measureWidth(ink, width, height));
  found["violet shift"] = measureVioletShift(inkTones);

  for (const distance of DISTANCES) {
    found[`change over ${distance}`] = measureGrain(green, core, width, distance);
  }

  found["paper mottle"] = measureGrain(green, bare, width, 6);

  return found;
}

/** How much redder the dark parts of the line are than the pale parts. Ink that only gets deeper scores 0. */
function measureVioletShift([red, green]) {
  const order = Array.from(green.keys()).sort((first, second) => green[first] - green[second]);

  function averageHue(from, to) {
    const part = order.slice(Math.floor(from * order.length), Math.floor(to * order.length));

    return part.reduce((sum, index) => sum + red[index] - green[index], 0) / part.length;
  }

  return averageHue(0.1, 0.3) - averageHue(0.7, 0.9);
}

/** Log of the usual difference between two spots this many pixels apart, relative to their brightness. */
function measureGrain(tones, mask, width, distance) {
  let sum = 0;
  let pairs = 0;

  for (let index = 0; index < mask.length - distance * width; index += 1) {
    for (const other of [index + distance, index + distance * width]) {
      if (mask[index] && mask[other]) {
        sum += Math.abs(tones[index] - tones[other]) / (tones[index] + tones[other]);
        pairs += 1;
      }
    }
  }

  return Math.log(Math.max(sum / Math.max(pairs, 1), 1e-4));
}

/** Twice the area over the outline, in pixels. */
function measureWidth(ink, width, height) {
  const inner = shrink(ink, width, height);
  let area = 0;
  let outline = 0;

  for (let index = 0; index < ink.length; index += 1) {
    area += ink[index];
    outline += ink[index] - inner[index];
  }

  return (2 * area) / Math.max(outline, 1);
}

// Each tolerance is about how much that number differs between parts of one real page, or how far mild sharpening moves it
// if that is more. So two halves of the same scan do not score 0: compare a fit with that, not with 0.
export const GROUPS = [
  { match: /^(red|green) (10|25)%/, tolerance: 0.2, weight: 1 },
  { match: /^(red|green) (50|75|90)%/, tolerance: 0.1, weight: 1 },
  { match: /^blue (10|25)%/, tolerance: 0.1, weight: 0.5 },
  { match: /^blue (50|75|90)%/, tolerance: 0.05, weight: 0.5 },
  { match: /^fringe/, tolerance: 0.015, weight: 1 },
  { match: /^change over/, tolerance: 0.13, weight: 2 },
  { match: /^violet shift/, tolerance: 0.03, weight: 1 },
  { match: /mottle$/, tolerance: 0.15, weight: 0.5 },
  { match: /^ink laid down/, tolerance: 0.07, weight: 1 },
  { match: /^line width/, tolerance: 0.05, weight: 1 },
];

export function compare(found, wanted) {
  let total = 0;

  for (const { match, tolerance, weight } of GROUPS) {
    const names = Object.keys(wanted).filter((name) => match.test(name));
    let sum = 0;

    for (const name of names) {
      const miss = (found[name] - wanted[name]) / tolerance;
      // Grows slowly for large misses, so one thing the simulation cannot do does not drown out the rest.
      sum += Number.isFinite(miss) ? Math.log1p(miss * miss) : 10;
    }

    total += (weight * sum) / names.length;
  }

  return total;
}

function scoreRender(canvas, wanted) {
  const found = measure(readPixels(canvas));

  return { score: compare(found, wanted), found };
}

export async function readPicture(path) {
  // An image element may never finish loading while the page is hidden.
  const answer = await fetch(`/visual-tests/${path}`);
  const image = await createImageBitmap(await answer.blob());

  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d").drawImage(image, 0, 0);

  return readPixels(canvas);
}

export async function measureScan(name) {
  return measure(await readPicture(`targets/${name}.png`));
}

export function startValues(limits) {
  return Object.fromEntries(Object.entries(limits).map(([name, [, , start]]) => [name, start]));
}

function makeRandom(seed) {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Moves about half the settings by a random step, in proportion to their range. */
function nudge(values, limits, size, random) {
  const moved = { ...values };

  for (const [name, [smallest, largest]] of Object.entries(limits)) {
    if (random() < 0.5) {
      const step = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()) * size * (largest - smallest);
      moved[name] = Math.min(largest, Math.max(smallest, values[name] + step));
    }
  }

  return moved;
}

// A hidden page gets few timer ticks, but messages still arrive at once.
export function letPageBreathe() {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = resolve;
    port2.postMessage(null);
  });
}

export async function save(name, status) {
  const { ok } = await fetch(`${RECEIVER}/fits/${name}`, { method: "POST", body: JSON.stringify(status, null, 1) });

  if (!ok) {
    throw new Error(`The receiver did not save ${name}`);
  }
}

/**
 * Alternates between nudging the ink and pen, scored on every paper, and nudging each paper on its own.
 * targets replaces the scans, for checking that known settings are found again.
 */
export async function fit({ name: fitName, papers = PAPERS, rounds = 60, seed = 1, targets, start } = {}) {
  const ownSettings = { ...localStorage };
  const random = makeRandom(seed);

  // A click on the page would change the render being measured.
  document.body.inert = true;
  document.title = `Busy: fitting ${fitName}`;

  await waitForRoom();

  const wanted = targets ?? {};

  for (const name of papers) {
    wanted[name] ??= await measureScan(name);
  }

  let shared = start?.shared ?? startValues(SHARED);
  const paperValues = {};
  const results = {};

  for (const name of papers) {
    paperValues[name] = start?.papers[name] ?? startValues(PER_PAPER);
    results[name] = scoreRender(renderShot(name, describeSettings(shared, paperValues[name])), wanted[name]);
  }

  const total = (all) => papers.reduce((sum, name) => sum + all[name].score, 0) / papers.length;
  const status = { round: 0, rounds, history: [total(results)], done: false };
  window.fitting = status;

  let sharedStep = 0.2;
  let paperStep = 0.2;

  for (let round = 1; round <= rounds && !status.stop; round += 1) {
    const candidate = nudge(shared, SHARED, sharedStep, random);
    const tried = {};

    for (const name of papers) {
      tried[name] = scoreRender(renderShot(name, describeSettings(candidate, paperValues[name])), wanted[name]);
      await letPageBreathe();
    }

    if (total(tried) < total(results)) {
      shared = candidate;
      Object.assign(results, tried);
      sharedStep = Math.min(0.3, sharedStep * 1.4);
    } else {
      sharedStep = Math.max(0.01, sharedStep * 0.93);
    }

    let improved = false;

    for (const name of papers) {
      const paper = nudge(paperValues[name], PER_PAPER, paperStep, random);
      const result = scoreRender(renderShot(name, describeSettings(shared, paper)), wanted[name]);

      if (result.score < results[name].score) {
        paperValues[name] = paper;
        results[name] = result;
        improved = true;
      }

      await letPageBreathe();
    }

    paperStep = improved ? Math.min(0.3, paperStep * 1.2) : Math.max(0.01, paperStep * 0.93);
    Object.assign(status, { round, shared, papers: paperValues, results, wanted });
    status.history.push(total(results));

    if (round % 10 === 0) {
      await save(fitName, status);
    }
  }

  status.done = true;
  keepOwnSettings(ownSettings);
  await save(fitName, status);

  return status;
}
