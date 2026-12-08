import { findDiameter, measureAcross, measureLine, measureTotals } from "./ink-measures.js";

const PRESSURE = 0.5;
const LINE_SLOPE = 0.1;
const DROPS = [
  { x: 0, y: 0 },
  { x: -1.51, y: 0.03 },
  { x: 1.53, y: -0.05 },
  { x: -0.72, y: 0.98 },
  { x: 0.79, y: 1.01 },
  { x: -0.74, y: -0.96 },
  { x: 0.77, y: -1.03 },
];
/** Share of the most liquid there was, below which a mark counts as dry. */
const DRY_SHARE = 0.01;

/** Follows a mark until the simulation stops moving it. */
async function watchDrying(bench) {
  const lifted = measureTotals(bench.read());
  const history = [lifted];
  const end = lifted.time + bench.physics.dryingSeconds + 1;

  for (let time = lifted.time + 0.25; time < end; time += 0.25) {
    await bench.waitUntil(time);
    history.push(measureTotals(bench.read()));
  }

  return history;
}

function findDryTime(history, key) {
  const most = Math.max(...history.map((totals) => totals[key]));
  const dry = history.find((totals, index) => index > 0 && totals[key] <= most * DRY_SHARE && totals.time > history[0].time);

  return dry ? dry.time - history[0].time : null;
}

function describeDrying(history) {
  const first = history[0];
  const last = history.at(-1);

  return {
    filmGoneAfter: findDryTime(history, "film"),
    paperDryAfter: findDryTime(history, "soaked"),
    dye: last.dye,
    dyeDrift: last.dye / first.dye - 1,
  };
}

const CROSS_GAPS = [0.2, 0.5, 1, 2, 4, 10];
const CROSS_COLUMNS = 6;
const CROSS_ROWS = 4;
const CROSS_REACH = 3;

/** Crosses whose second line starts this long after the first one ends. Writing is never quite upright or level, and never at one speed. */
function describeCrosses(gap) {
  return {
    page: { width: CROSS_COLUMNS * 9, height: CROSS_ROWS * 9 },
    filmZoom: 1,
    filmSeconds: 8,
    async draw(bench) {
      for (let index = 0; index < CROSS_COLUMNS * CROSS_ROWS; index += 1) {
        const x = ((index % CROSS_COLUMNS) - (CROSS_COLUMNS - 1) / 2) * 9;
        const y = (Math.floor(index / CROSS_COLUMNS) - (CROSS_ROWS - 1) / 2) * 9;
        const lean = (-0.1 + 0.07 * (index % 5)) * CROSS_REACH;
        const rise = (-0.1 + 0.1 * (index % 4)) * CROSS_REACH;
        const seconds = [0.15, 0.2, 0.25][index % 3];

        await bench.press({ x: x + lean, y: y + CROSS_REACH }, { x: x - lean, y: y - CROSS_REACH }, seconds, PRESSURE);
        await bench.waitUntil(bench.time + gap);
        await bench.press({ x: x - CROSS_REACH, y: y - rise }, { x: x + CROSS_REACH, y: y + rise }, seconds, PRESSURE);
      }
    },
  };
}

export const HIGHLIGHTERS = {
  yellow: "#f3f768",
  orange: "#ffb45e",
  pink: "#ff9ccb",
  green: "#9df08a",
  blue: "#7fdcf2",
  purple: "#cfa6ee",
};
const DRY_SECONDS = 60;
const BAND_GAP = 8;

/** Where a band of the highlighter chart lies, in mm from the middle. */
function bandAt(index) {
  return (index - (Object.keys(HIGHLIGHTERS).length - 1) / 2) * BAND_GAP;
}

/** One sweep, resting where it lands and for longer before it lifts, as a hand does. */
async function sweepFelt(bench, from, to, seconds) {
  await bench.press(from, from, 0.05, PRESSURE);
  await bench.press(from, to, seconds, PRESSURE);
  await bench.press(to, to, 0.1, PRESSURE);
}

/** Every highlighter once, with a second sweep of it over the right half: level, then half a width lower. */
async function drawPasses(bench) {
  for (const drop of [0, 2]) {
    for (const [index, highlightColor] of Object.values(HIGHLIGHTERS).entries()) {
      const y = -bandAt(index);
      const left = drop ? 4 : -38;

      bench.pickUp({ pen: "highlighter", highlightColor, highlightWidth: 4 });
      await sweepFelt(bench, { x: left, y }, { x: left + 24, y }, 0.35);
    }

    await bench.waitUntil(bench.time + 10);

    for (const [index, highlightColor] of Object.values(HIGHLIGHTERS).entries()) {
      const y = -bandAt(index) - drop;
      const left = drop ? 4 : -38;

      bench.pickUp({ pen: "highlighter", highlightColor, highlightWidth: 4 });
      await sweepFelt(bench, { x: left + 12, y }, { x: left + 34, y }, 0.35);
    }
  }

  await bench.waitUntil(bench.time + DRY_SECONDS);
}

/** Every highlighter across, then every one down over it once dry. */
async function drawHighlighterChart(bench) {
  const reach = 27;

  for (const [index, highlightColor] of Object.values(HIGHLIGHTERS).entries()) {
    bench.pickUp({ pen: "highlighter", highlightColor, highlightWidth: 4.5 });
    await bench.press({ x: -reach, y: -bandAt(index) }, { x: reach, y: -bandAt(index) }, 0.6, PRESSURE);
  }

  await bench.waitUntil(bench.time + DRY_SECONDS);

  for (const [index, highlightColor] of Object.values(HIGHLIGHTERS).entries()) {
    bench.pickUp({ pen: "highlighter", highlightColor, highlightWidth: 4.5 });

    // A chisel tip is nearly a line this way, so sweep it down in strips.
    for (let strip = -1.5; strip <= 1.5; strip += 0.75) {
      await bench.press({ x: bandAt(index) + strip, y: reach }, { x: bandAt(index) + strip, y: -reach }, 0.6, PRESSURE);
    }
  }

  await bench.waitUntil(bench.time + DRY_SECONDS);
}

const FOUNTAIN_BLUE = { pen: "fountain-pen", inkColor: "#1d429c", nibWidth: 0.6 };
const FOUNTAIN_BLACK = { pen: "fountain-pen", inkColor: "#17171c", nibWidth: 0.6 };
const ROLLERBALL_BLACK = { pen: "rollerball", inkColor: "#17171c", strength: 1, nibWidth: 0.5, flow: 0.4 };
const GEL_PINK = { pen: "gel", inkColor: "#e0478f", opacity: 0.92, nibWidth: 0.5, flow: 0.3 };
const GEL_WHITE = { pen: "gel", inkColor: "#f6f5f0", opacity: 0.9, nibWidth: 0.7, flow: 0.4 };
const WRITTEN = [FOUNTAIN_BLUE, FOUNTAIN_BLACK, ROLLERBALL_BLACK, GEL_PINK, GEL_WHITE];

async function writeZigzag(bench, tool, left, y) {
  bench.pickUp(tool);

  for (let stroke = 0; stroke < 8; stroke += 1) {
    const up = stroke % 2 === 0;

    await bench.press({ x: left + stroke * 1.3, y: y + (up ? -2 : 2) }, { x: left + (stroke + 1) * 1.3, y: y + (up ? 2 : -2) }, 0.15, PRESSURE);
  }
}

/** Five pens with highlighter over them once dry, then highlighter with the same pens over it. */
async function drawPensAndHighlighter(bench) {
  const places = [];

  for (const [row, tool] of WRITTEN.entries()) {
    for (const [column, highlightColor] of [HIGHLIGHTERS.yellow, HIGHLIGHTERS.pink, HIGHLIGHTERS.green].entries()) {
      places.push({ tool, highlightColor, left: -41 + column * 14, y: 16 - row * 8 });
    }
  }

  async function sweep({ highlightColor, left, y }, shift) {
    bench.pickUp({ pen: "highlighter", highlightColor, highlightWidth: 4 });
    await sweepFelt(bench, { x: left + shift - 0.5, y }, { x: left + shift + 12, y }, 0.25);
  }

  for (const place of places) {
    await writeZigzag(bench, place.tool, place.left, place.y);
    await sweep(place, 42);
  }

  await bench.waitUntil(bench.time + DRY_SECONDS);

  for (const place of places) {
    await sweep(place, 0);
    await writeZigzag(bench, place.tool, place.left + 42, place.y);
  }

  await bench.waitUntil(bench.time + DRY_SECONDS);
}

const WAITS = [0.3, 2, 5, 15, 60];

/** Three pens, each with highlighter over it after a longer wait in every row. */
async function drawHighlighterOverWetInk(bench) {
  for (const [row, wait] of WAITS.entries()) {
    for (const [column, tool] of [FOUNTAIN_BLUE, FOUNTAIN_BLACK, ROLLERBALL_BLACK].entries()) {
      const left = -38 + column * 27;
      const y = 16 - row * 8;

      bench.pickUp(tool);

      for (const x of [2, 4, 9]) {
        await bench.press({ x: left + x, y: y + 3 }, { x: left + x, y: y - 3 }, 0.25, PRESSURE);
      }

      await bench.waitUntil(bench.time + wait);
      bench.pickUp({ pen: "highlighter", highlightColor: HIGHLIGHTERS.yellow, highlightWidth: 4 });
      await sweepFelt(bench, { x: left - 1, y }, { x: left + 21, y }, 0.45);
    }
  }

  await bench.waitUntil(bench.time + DRY_SECONDS);
}

const MIXES = [
  ["#1d429c", "#f2b705"],
  ["#38506e", "#f2b705"],
  ["#00a5c8", "#f2b705"],
  ["#d8432a", "#22b5a0"],
  ["#7c1233", "#22b5a0"],
];

/** Two inks: side by side while wet, then one over the other while wet, then once dry. */
async function drawMixes(bench) {
  const broad = { pen: "fountain-pen", nibWidth: 2.4, flow: 0.5, flex: 0.1 };

  for (const [row, [first, second]] of MIXES.entries()) {
    const y = 16 - row * 8;

    bench.pickUp({ ...broad, inkColor: first });
    await bench.press({ x: 20, y }, { x: 34, y }, 0.4, PRESSURE);
    await bench.press({ x: -34, y: y + 1.1 }, { x: -18, y: y + 1.1 }, 0.4, PRESSURE);
    bench.pickUp({ ...broad, inkColor: second });
    await bench.press({ x: -34, y: y - 1.1 }, { x: -18, y: y - 1.1 }, 0.4, PRESSURE);
    bench.pickUp({ ...broad, inkColor: first });
    await bench.press({ x: -8, y }, { x: 6, y }, 0.4, PRESSURE);
    bench.pickUp({ ...broad, inkColor: second });
    await bench.press({ x: -1, y }, { x: 13, y }, 0.4, PRESSURE);
  }

  await bench.waitUntil(bench.time + DRY_SECONDS);

  for (const [row, [, second]] of MIXES.entries()) {
    bench.pickUp({ ...broad, inkColor: second });
    await bench.press({ x: 27, y: 16 - row * 8 }, { x: 41, y: 16 - row * 8 }, 0.4, PRESSURE);
  }

  await bench.waitUntil(bench.time + DRY_SECONDS);
}

/** draw moves the pen. measure follows, where there is something to measure, and filmSeconds is how long a film of it lasts. */
export const CASES = {
  /** The pen rests on the paper for 0.2 s, at places that fall differently on the cells and the grain. Results are for one drop. */
  drop: {
    page: { width: 12, height: 8 },
    filmZoom: 3,
    filmSeconds: 8,
    async draw(bench) {
      for (const place of DROPS) {
        await bench.press(place, place, 0.2, PRESSURE);
      }
    },
    async measure(bench) {
      const history = await watchDrying(bench);

      const drying = describeDrying(history);

      return {
        startWidth: findDiameter(history[0].inkedArea / DROPS.length),
        endWidth: findDiameter(history.at(-1).inkedArea / DROPS.length),
        ...drying,
        dye: drying.dye / DROPS.length,
      };
    },
  },
  /** A straight line of 12 mm at 30 mm a second, measured over its middle 6 mm. It slopes, so that its edge crosses cells everywhere. */
  line: {
    page: { width: 18, height: 12 },
    filmZoom: 1.2,
    filmSeconds: 8,
    async draw(bench) {
      await bench.press({ x: -6, y: -6 * LINE_SLOPE }, { x: 6, y: 6 * LINE_SLOPE }, 0.4, PRESSURE);
    },
    async measure(bench) {
      const history = await watchDrying(bench);
      const profile = measureAcross(bench.read(), { slope: LINE_SLOPE, from: -3, to: 3, reach: 2 });

      return { ...measureLine(profile, bench.settings.nibWidth), ...describeDrying(history), profile };
    },
  },
  /** The text in the settings, in the playground's handwriting. Only for pictures. */
  writing: {
    page: null,
    filmZoom: 1,
    filmSeconds: 12,
    async draw(bench, playground) {
      await bench.perform(playground);
    },
  },
  /** Only for pictures, at --stills 200. */
  highlighters: { page: { width: 60, height: 60 }, filmZoom: 1, filmSeconds: 20, draw: drawHighlighterChart },
  "highlighter-passes": { page: { width: 90, height: 54 }, filmZoom: 1, filmSeconds: 20, draw: drawPasses },
  "pens-and-highlighter": { page: { width: 90, height: 48 }, filmZoom: 1, filmSeconds: 20, draw: drawPensAndHighlighter },
  "highlighter-over-wet-ink": { page: { width: 90, height: 48 }, filmZoom: 1, filmSeconds: 20, draw: drawHighlighterOverWetInk },
  mixes: { page: { width: 90, height: 48 }, filmZoom: 1, filmSeconds: 20, draw: drawMixes },
  /** cross-0.2, cross-0.5 and so on, only for pictures. Measure them with measure-crossings.py: at --width 947 a pixel is 57 microns, as in the scans. */
  ...Object.fromEntries(CROSS_GAPS.map((gap) => [`cross-${gap}`, describeCrosses(gap)])),
};
