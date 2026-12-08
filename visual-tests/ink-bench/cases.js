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
  /** cross-0.2, cross-0.5 and so on, only for pictures. Measure them with measure-crossings.py: at --width 947 a pixel is 57 microns, as in the scans. */
  ...Object.fromEntries(CROSS_GAPS.map((gap) => [`cross-${gap}`, describeCrosses(gap)])),
};
