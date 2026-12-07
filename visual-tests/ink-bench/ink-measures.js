function dyeAt(layer, index) {
  return layer[index] + layer[index + 1] + layer[index + 2];
}

/** Totals over the whole sheet. Areas are in mm², and amounts are the simulation's own units times mm². */
export function measureTotals({ cell, time, water, suspended, mobile, fixed }) {
  const totals = { time, film: 0, soaked: 0, wetArea: 0, inkedArea: 0, floatingDye: 0, soakedDye: 0, fixedDye: 0 };
  const cellArea = cell * cell;

  for (let index = 0; index < water.length; index += 4) {
    totals.film += water[index] * cellArea;
    totals.soaked += water[index + 1] * cellArea;
    totals.wetArea += water[index + 3] * cellArea;
    totals.inkedArea += Math.min(1, mobile[index + 3]) * cellArea;
    totals.floatingDye += dyeAt(suspended, index) * cellArea;
    totals.soakedDye += dyeAt(mobile, index) * cellArea;
    totals.fixedDye += dyeAt(fixed, index) * cellArea;
  }

  totals.dye = totals.floatingDye + totals.soakedDye + totals.fixedDye;

  return totals;
}

/** Width in mm of a circle with this area. */
export function findDiameter(area) {
  return 2 * Math.sqrt(area / Math.PI);
}

/** Dye across a line along x, averaged over the stretch between two places in mm from the middle of the sheet. */
export function measureAcross({ width, height, cell, suspended, mobile, fixed }, from, to) {
  const first = Math.round(from / cell + width / 2);
  const last = Math.round(to / cell + width / 2);
  const profile = [];

  for (let row = 0; row < height; row += 1) {
    let dye = 0;

    for (let column = first; column < last; column += 1) {
      const index = (row * width + column) * 4;

      dye += dyeAt(suspended, index) + dyeAt(mobile, index) + dyeAt(fixed, index);
    }

    profile.push({ y: (row + 0.5 - height / 2) * cell, dye: dye / (last - first) });
  }

  return profile;
}

function averageBetween(profile, nearest, furthest) {
  const chosen = profile.filter(({ y }) => Math.abs(y) >= nearest && Math.abs(y) <= furthest);

  return chosen.reduce((sum, { dye }) => sum + dye, 0) / chosen.length;
}

/** Where the dye passes a level between two cells, going outwards from the last cell above it. */
function findCrossing(profile, level, direction) {
  const ordered = direction > 0 ? profile : profile.toReversed();
  const last = ordered.findLastIndex(({ dye }) => dye >= level);
  const inside = ordered[last];
  const outside = ordered[last + 1];

  return inside.y + ((inside.dye - level) / (inside.dye - outside.dye)) * (outside.y - inside.y);
}

/** Width in mm at half the middle's dye, and how much darker the darkest place in the outer part is than the middle. */
export function measureLine(profile, nibWidth) {
  const middle = averageBetween(profile, 0, nibWidth * 0.15);
  const width = findCrossing(profile, middle / 2, 1) - findCrossing(profile, middle / 2, -1);
  const outer = profile.filter(({ y }) => Math.abs(y) > width * 0.25);
  const darkest = outer.reduce((best, place) => (place.dye > best.dye ? place : best));

  return { width, middle, edge: darkest.dye / middle, edgeAt: Math.abs(darkest.y) / (width / 2) };
}
