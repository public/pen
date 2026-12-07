import { findDiameter, measureAcross, measureLine, measureTotals } from "./ink-measures.js";

const PRESSURE = 0.5;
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

/** draw moves the pen. measure follows, where there is something to measure, and filmSeconds is how long a film of it lasts. */
export const CASES = {
  /** The pen rests on the paper for 0.2 s. */
  drop: {
    page: { width: 12, height: 8 },
    filmZoom: 3,
    filmSeconds: 8,
    async draw(bench) {
      const middle = { x: 0, y: 0 };

      await bench.press(middle, middle, 0.2, PRESSURE);
    },
    async measure(bench) {
      const history = await watchDrying(bench);

      return {
        startWidth: findDiameter(history[0].inkedArea),
        endWidth: findDiameter(history.at(-1).inkedArea),
        ...describeDrying(history),
      };
    },
  },
  /** A straight line of 12 mm at 30 mm a second, measured over its middle 6 mm. */
  line: {
    page: { width: 18, height: 12 },
    filmZoom: 1.2,
    filmSeconds: 8,
    async draw(bench) {
      await bench.press({ x: -6, y: 0 }, { x: 6, y: 0 }, 0.4, PRESSURE);
    },
    async measure(bench) {
      const history = await watchDrying(bench);
      const profile = measureAcross(bench.read(), -3, 3);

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
};
