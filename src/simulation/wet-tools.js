/** The tools that only work ink already on the paper, for a pen that plays them back. Smudge has a file of its own. */

/** Moves shorter than this, in mm, say nothing about which way someone blows. */
const LEAST_MOVE = 0.004;

/** No ink of its own. */
const NO_INK = {
  inkAbsorbance: [0, 0, 0], dose: 1, fluorescence: 0, streaks: 0, fullFilm: 0, feedRate: 0, pressureFlow: 0, liquidShare: 1, layering: 1, skipping: 0, cover: null,
};

function describeReach({ wetRadius = 5 }) {
  return { across: wetRadius, along: wetRadius, dwell: 1, angle: 0 };
}

const describeStrength = ({ wetStrength = 1 }, pressure) => wetStrength * (0.35 + 0.65 * pressure);

export const water = {
  id: "water",
  label: "Water brush",
  isWet: true,
  footprint: describeReach,
  delivery: () => NO_INK,

  work(simulation, settings, { from, to, seconds, pressure }) {
    simulation.addWater({ from, to, seconds, radius: settings.wetRadius, amount: describeStrength(settings, pressure), absorbency: settings.absorbency * settings.soaking });
  },
};

/** Which way each sheet was last blown at, and where, as breath goes on that way while the pointer rests. */
const lastBreaths = new WeakMap();

export const blow = {
  id: "blow",
  label: "Blow",
  isWet: true,
  footprint: describeReach,
  delivery: () => NO_INK,

  /** `direction` is for a breath that has not moved yet. Without it, such a breath does nothing. */
  work(simulation, settings, { from, to, pressure, direction = null }) {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const last = lastBreaths.get(simulation);
    let way = direction;

    if (distance > LEAST_MOVE) {
      way = { x: (to.x - from.x) / distance, y: (to.y - from.y) / distance };
    } else if (last && Math.hypot(from.x - last.x, from.y - last.y) < 0.05) {
      way = last.way ?? way;
    }

    lastBreaths.set(simulation, { x: to.x, y: to.y, way });

    if (way) {
      simulation.setBlow({ from, to: distance > LEAST_MOVE ? to : { x: from.x + way.x * 0.5, y: from.y + way.y * 0.5 }, radius: settings.wetRadius, strength: describeStrength(settings, pressure) });
    }
  },
};
