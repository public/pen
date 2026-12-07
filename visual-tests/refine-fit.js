// Fits settings to the scans by least squares. Each round nudges every setting once, records how every measurement
// moves, and solves for the combined change that should reduce all the errors together (Levenberg-Marquardt).
// The slopes are saved too: explain-fit.py reads them to show which settings look alike and which errors none can reduce.
// Usage in the page, at 127.0.0.1: (await import("/visual-tests/refine-fit.js")).refine({ name: "serenity-1-refined", start })
// start is a saved fit: { shared, papers, results }.

import { keepOwnSettings, renderShot, waitForRoom } from "./capture.js";
import {
  GROUPS,
  PAPERS,
  PER_PAPER,
  SHARED,
  blur,
  compare,
  describeSettings,
  letPageBreathe,
  measure,
  measureScan,
  readPixels,
  save,
  sharpen,
  startValues,
} from "./fit-to-scan.js";

const SHARPENING = [0, 3];
// Large enough to rise above the measurements' own jumps as pixels move in and out of the ink.
const NUDGE = 0.05;
const DAMPING = [0.003, 0.03, 0.3, 3, 30];
const GOOD_ENOUGH = 0.005;

/** Every setting as a number from 0 to 1. Ink channels are spaced by ratio, as tones are compared. */
function listSettings(papers, start) {
  const settings = [];

  function add(paper, name, limits, value) {
    const byRatio = name.startsWith("ink");
    const [low, high] = byRatio ? limits.map(Math.log) : limits;

    settings.push({
      paper,
      name,
      start: Math.min(1, Math.max(0, ((byRatio ? Math.log(value) : value) - low) / (high - low))),
      read: (place) => (byRatio ? Math.exp(low + place * (high - low)) : low + place * (high - low)),
    });
  }

  const shared = start?.shared ?? startValues(SHARED);

  for (const [name, [smallest, largest]] of Object.entries(SHARED)) {
    add(null, name, [smallest, largest], shared[name]);
  }

  for (const paper of papers) {
    const values = start?.papers[paper] ?? startValues(PER_PAPER);

    for (const [name, [smallest, largest]] of Object.entries(PER_PAPER)) {
      add(paper, name, [smallest, largest], values[name]);
    }

    add(paper, "sharpening", SHARPENING, start?.results?.[paper]?.sharpening ?? 1);
  }

  return settings;
}

function readValues(settings, places, paper) {
  const values = {};

  for (const [index, setting] of settings.entries()) {
    if (setting.paper === paper) {
      values[setting.name] = setting.read(places[index]);
    }
  }

  return values;
}

/** One entry per measurement: how far off it is, in tolerances, and how much it counts. */
function listMisses(found, wanted) {
  const misses = [];

  for (const { match, tolerance, weight } of GROUPS) {
    const names = Object.keys(wanted).filter((name) => match.test(name));

    for (const name of names) {
      const miss = (found[name] - wanted[name]) / tolerance;

      misses.push({ name, miss: Number.isFinite(miss) ? miss : 100, weight: weight / names.length });
    }
  }

  return misses;
}

/** Solves a small symmetric system by elimination. */
function solve(matrix, right) {
  const size = right.length;
  const rows = matrix.map((row, index) => [...row, right[index]]);

  for (let column = 0; column < size; column += 1) {
    let pivot = column;

    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) {
        pivot = row;
      }
    }

    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];

    for (let row = column + 1; row < size; row += 1) {
      const share = rows[row][column] / rows[column][column];

      for (let index = column; index <= size; index += 1) {
        rows[row][index] -= share * rows[column][index];
      }
    }
  }

  const answer = new Array(size).fill(0);

  for (let row = size - 1; row >= 0; row -= 1) {
    let left = rows[row][size];

    for (let index = row + 1; index < size; index += 1) {
      left -= rows[row][index] * answer[index];
    }

    answer[row] = left / rows[row][row];
  }

  return answer;
}

/** Settings that the step would push past a limit stay at it, and the others are solved again without them. */
function findStep(places, slopes, misses, damping) {
  const moves = new Array(places.length).fill(0);
  const free = new Set(places.keys());

  while (free.size > 0) {
    const order = [...free];
    const matrix = order.map(() => new Array(order.length).fill(0));
    const right = new Array(order.length).fill(0);

    for (const [entry, { miss, weight }] of misses.entries()) {
      // Large misses count for less, as they do in the score.
      const pull = weight / (1 + miss * miss);
      let remaining = miss;

      for (const [index, move] of moves.entries()) {
        if (!free.has(index)) {
          remaining += slopes[index][entry] * move;
        }
      }

      for (const [row, first] of order.entries()) {
        right[row] -= pull * slopes[first][entry] * remaining;

        for (const [column, second] of order.entries()) {
          matrix[row][column] += pull * slopes[first][entry] * slopes[second][entry];
        }
      }
    }

    for (const [row, values] of matrix.entries()) {
      values[row] += damping * (values[row] + 1);
    }

    const step = solve(matrix, right);
    let stopped = false;

    for (const [row, index] of order.entries()) {
      const wanted = places[index] + step[row];

      moves[index] = Math.min(1, Math.max(0, wanted)) - places[index];

      if (wanted < 0 || wanted > 1) {
        free.delete(index);
        stopped = true;
      }
    }

    if (!stopped) {
      break;
    }
  }

  return places.map((place, index) => Math.min(1, Math.max(0, place + moves[index])));
}

export async function refine({ name: fitName, papers = PAPERS, rounds = 12, targets, start } = {}) {
  const ownSettings = { ...localStorage };
  const wanted = targets ?? {};
  let renders = 0;

  // A click on the page would change the render being measured.
  document.body.inert = true;
  document.title = `Busy: refining ${fitName}`;

  await waitForRoom();

  for (const paper of papers) {
    wanted[paper] ??= await measureScan(paper);
  }

  const settings = listSettings(papers, start);
  let places = settings.map((setting) => setting.start);

  async function render(at, paper) {
    const { sharpening, ...values } = readValues(settings, at, paper);
    const picture = readPixels(renderShot(paper, describeSettings(readValues(settings, at, null), values)));

    renders += 1;
    await letPageBreathe();

    return { picture, blurred: blur(picture), sharpening };
  }

  function measureRender({ picture, blurred, sharpening }) {
    return measure(sharpen(picture, blurred, sharpening));
  }

  async function tryPlaces(at) {
    const tried = { places: at, renders: {}, found: {}, scores: {}, score: 0 };

    for (const paper of papers) {
      tried.renders[paper] = await render(at, paper);
      tried.found[paper] = measureRender(tried.renders[paper]);
      tried.scores[paper] = compare(tried.found[paper], wanted[paper]);
      tried.score += tried.scores[paper] / papers.length;
    }

    return tried;
  }

  async function measureSlopes(current) {
    const slopes = [];

    for (const [index, { paper: ownPaper, name }] of settings.entries()) {
      const below = Math.max(0, places[index] - NUDGE);
      const above = Math.min(1, places[index] + NUDGE);
      const slope = [];

      for (const paper of papers) {
        const entries = listMisses(current.found[paper], wanted[paper]);

        if (ownPaper && ownPaper !== paper) {
          slope.push(...entries.map(() => 0));
          continue;
        }

        const sides = [];

        for (const place of [below, above]) {
          const at = places.with(index, place);
          // Sharpening happens after the render, so the same render serves.
          const rendered = name === "sharpening"
            ? { ...current.renders[paper], sharpening: settings[index].read(place) }
            : await render(at, paper);

          sides.push(listMisses(measureRender(rendered), wanted[paper]));
        }

        for (const entry of entries.keys()) {
          slope.push((sides[1][entry].miss - sides[0][entry].miss) / (above - below));
        }
      }

      slopes.push(slope);
    }

    return slopes;
  }

  let current = await tryPlaces(places);
  const status = { round: 0, rounds, history: [current.score], renderCounts: [renders], done: false };
  window.refining = status;

  function describe(slopes) {
    const results = {};
    const paperValues = {};

    for (const paper of papers) {
      const { sharpening, ...values } = readValues(settings, places, paper);

      paperValues[paper] = values;
      results[paper] = { score: current.scores[paper], sharpening, found: current.found[paper] };
    }

    const misses = papers.flatMap((paper) => listMisses(current.found[paper], wanted[paper]).map((entry) => ({ paper, ...entry })));

    Object.assign(status, {
      shared: readValues(settings, places, null),
      papers: paperValues,
      results,
      wanted,
      settings: settings.map(({ paper, name }, index) => ({ paper, name, place: places[index] })),
      misses,
      slopes,
    });
  }

  for (let round = 1; round <= rounds && !status.stop; round += 1) {
    const slopes = await measureSlopes(current);

    // The slopes saved always belong to the settings saved with them.
    describe(slopes);
    await save(fitName, status);

    let best = current;

    for (const damping of DAMPING) {
      const tried = await tryPlaces(findStep(places, slopes, status.misses, damping));

      if (tried.score < best.score) {
        best = tried;
      }
    }

    const gained = 1 - best.score / current.score;

    status.round = round;
    status.history.push(best.score);
    status.renderCounts.push(renders);

    if (gained < GOOD_ENOUGH) {
      break;
    }

    current = best;
    places = best.places;

    if (round === rounds) {
      describe(await measureSlopes(current));
    }
  }

  status.done = true;
  keepOwnSettings(ownSettings);
  await save(fitName, status);

  return status;
}
