// Searches for the ink, pen and paper settings whose renders measure most like real scans.
// One ink and pen are shared by every scan; each paper has its own settings.
// A blind search, good for a rough start from far away: refine-fit.js then finishes the job with far fewer renders.
// Usage in the page: (await import("/visual-tests/fit-to-scan.js")).fit({ name: "serenity", rounds: 60 }).
// Open the page at 127.0.0.1, so a long search stays away from the settings saved for localhost.
// Progress is saved to visual-tests/fits/<name>.json.

import { keepOwnSettings, renderShot, waitForRoom } from "./capture.js";

const RECEIVER = "http://localhost:4748";

const TONES = [0.1, 0.25, 0.5, 0.75, 0.9];
const RINGS_INSIDE = 5;
const RINGS_OUTSIDE = 3;

// Setting: smallest, largest, start. Ink channels are linear light; the rest are the playground's own sliders.
export const SHARED = {
  inkRed: [0.01, 0.5, 0.093],
  inkGreen: [0.01, 0.5, 0.08],
  inkBlue: [0.1, 0.95, 0.479],
  nibWidth: [0.3, 0.8, 0.45],
  flow: [0.2, 1, 0.55],
  edgeDarkening: [0, 1, 0.5],
  dyeSplit: [0, 1, 0.3],
};

export const PER_PAPER = {
  absorbency: [0.02, 0.9, 0.2],
  feathering: [0, 0.6, 0.1],
  tooth: [0, 1, 0.3],
  fibres: [0, 1, 0.3],
  scatter: [0, 0.15, 0.025],
};

export const PAPERS = ["scan-cream", "scan-smooth-white", "scan-copy-paper"];

// The scans were sharpened by an unknown amount, so our renders are too. Fitted per scan, but not a paper property.
const SHARPENING = [0, 0.4, 0.8, 1.2, 1.6, 2, 2.5, 3];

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

export function blur({ pixels, width, height }) {
  const blurred = new Float32Array(pixels.length);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      for (let channel = 0; channel < 3; channel += 1) {
        let sum = 0;

        for (let down = -1; down <= 1; down += 1) {
          for (let across = -1; across <= 1; across += 1) {
            const row = Math.min(height - 1, Math.max(0, y + down));
            const column = Math.min(width - 1, Math.max(0, x + across));
            sum += pixels[(row * width + column) * 3 + channel] * (down === 0 ? 2 : 1) * (across === 0 ? 2 : 1);
          }
        }

        blurred[(y * width + x) * 3 + channel] = sum / 16;
      }
    }
  }

  return blurred;
}

export function sharpen(picture, blurred, amount) {
  const pixels = new Float32Array(picture.pixels.length);

  for (let index = 0; index < pixels.length; index += 1) {
    const value = picture.pixels[index] + amount * (picture.pixels[index] - blurred[index]);
    pixels[index] = Math.min(1, Math.max(0, value));
  }

  return { ...picture, pixels };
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

/** Numbers that do not depend on which letters were written. Tones are logs of linear light, with the paper as 1. */
export function measure(picture) {
  const { pixels, width, height } = picture;
  const count = width * height;
  const light = [new Float32Array(count), new Float32Array(count), new Float32Array(count)];
  const paperTones = [[], [], []];
  const blank = new Uint8Array(count);

  for (let index = 0; index < count; index += 1) {
    blank[index] = pixels[index * 3 + 2] - pixels[index * 3] < 0.06 ? 1 : 0;

    for (let channel = 0; channel < 3; channel += 1) {
      const value = pixels[index * 3 + channel];
      light[channel][index] = value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);

      if (blank[index]) {
        paperTones[channel].push(light[channel][index]);
      }
    }
  }

  for (let channel = 0; channel < 3; channel += 1) {
    const white = pickAt(sortedValues(paperTones[channel]), 0.5);

    for (let index = 0; index < count; index += 1) {
      light[channel][index] /= white;
    }
  }

  const ink = new Uint8Array(count);
  // Printed dots are dark but not blue.
  const dots = new Uint8Array(count);

  for (let index = 0; index < count; index += 1) {
    const blueness = pixels[index * 3 + 2] - pixels[index * 3];
    ink[index] = blueness > 0.1 && light[1][index] < 0.6 ? 1 : 0;
    dots[index] = blueness < 0.06 && light[1][index] < 0.8 ? 1 : 0;
  }

  const found = {};
  const inside = shrink(shrink(ink, width, height), width, height);

  for (const [channel, name] of ["red", "green", "blue"].entries()) {
    const tones = [];

    for (let index = 0; index < count; index += 1) {
      if (inside[index]) {
        tones.push(light[channel][index]);
      }
    }

    const sorted = sortedValues(tones);

    for (const share of TONES) {
      found[`${name} ${share * 100}%`] = Math.log(Math.max(pickAt(sorted, share), 0.005));
    }
  }

  let current = ink;

  for (let ring = 1; ring <= RINGS_INSIDE; ring += 1) {
    const next = shrink(current, width, height);
    const tones = [];

    for (let index = 0; index < count; index += 1) {
      if (current[index] && !next[index]) {
        tones.push(light[1][index]);
      }
    }

    found[`inside ${ring}`] = Math.log(Math.max(pickAt(sortedValues(tones), 0.5) || 0.005, 0.005));
    current = next;
  }

  current = ink;

  for (let ring = 1; ring <= RINGS_OUTSIDE; ring += 1) {
    const next = grow(current, width, height);
    const tones = [];

    for (let index = 0; index < count; index += 1) {
      if (next[index] && !current[index] && !dots[index]) {
        tones.push(light[1][index]);
      }
    }

    found[`outside ${ring}`] = Math.log(pickAt(sortedValues(tones), 0.5));
    current = next;
  }

  const nearInk = grow(grow(current, width, height), width, height);
  const nearDots = grow(grow(grow(dots, width, height), width, height), width, height);

  found["ink grain"] = measureGrain(light[1], inside, width, 1);
  found["ink mottle"] = measureGrain(light[1], inside, width, 3);

  const bare = new Uint8Array(count);

  for (let index = 0; index < count; index += 1) {
    bare[index] = nearInk[index] || nearDots[index] ? 0 : 1;
  }

  found["paper grain"] = measureGrain(light[1], bare, width, 1);
  found["paper mottle"] = measureGrain(light[1], bare, width, 6);
  found["line width"] = Math.log(measureWidth(ink, width, height));

  return found;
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

// How far apart two measurements can be before it matters, and how much each group counts in all.
export const GROUPS = [
  { match: /^(red|green|blue)/, tolerance: 0.1, weight: 3 },
  { match: /^inside/, tolerance: 0.1, weight: 2 },
  { match: /^outside/, tolerance: 0.03, weight: 1 },
  { match: /(grain|mottle)$/, tolerance: 0.25, weight: 1 },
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
  const picture = readPixels(canvas);
  const blurred = blur(picture);
  let best = { score: Infinity };

  for (const amount of SHARPENING) {
    const found = measure(sharpen(picture, blurred, amount));
    const score = compare(found, wanted);

    if (score < best.score) {
      best = { score, sharpening: amount, found };
    }
  }

  return best;
}

export async function measureScan(name) {
  // An image element may never finish loading while the page is hidden.
  const answer = await fetch(`/visual-tests/targets/${name}.png`);
  const image = await createImageBitmap(await answer.blob());

  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d").drawImage(image, 0, 0);

  return measure(readPixels(canvas));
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
