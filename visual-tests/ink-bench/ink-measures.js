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

const STRIP_MM = 0.01;

/**
 * Dye across a line through the middle of the sheet, averaged between two places along x in mm. The strips are the same on every grid,
 * so a cell that lies across several is shared out between them. slope is how far the line rises for each mm along x.
 */
export function measureAcross({ width, height, cell, suspended, mobile, fixed }, { slope, from, to, reach }) {
  const first = Math.round(from / cell + width / 2);
  const last = Math.round(to / cell + width / 2);
  const upright = 1 / Math.hypot(1, slope);
  const strips = Math.round((2 * reach) / STRIP_MM);
  const dye = new Float64Array(strips);

  for (let column = first; column < last; column += 1) {
    const middle = (column + 0.5 - width / 2) * cell * slope;

    for (let row = 0; row < height; row += 1) {
      const bottom = ((row - height / 2) * cell - middle) * upright;
      const top = bottom + cell * upright;

      if (top <= -reach || bottom >= reach) {
        continue;
      }

      const index = (row * width + column) * 4;
      const here = dyeAt(suspended, index) + dyeAt(mobile, index) + dyeAt(fixed, index);
      const lastStrip = Math.min(strips - 1, Math.floor((top + reach) / STRIP_MM));

      for (let strip = Math.max(0, Math.floor((bottom + reach) / STRIP_MM)); strip <= lastStrip; strip += 1) {
        const start = strip * STRIP_MM - reach;
        const share = (Math.min(top, start + STRIP_MM) - Math.max(bottom, start)) / STRIP_MM;

        dye[strip] += (here * share) / (last - first);
      }
    }
  }

  return Array.from(dye, (amount, strip) => ({ y: (strip + 0.5) * STRIP_MM - reach, dye: amount }));
}

function addUp(profile, nearest, furthest) {
  const chosen = profile.filter(({ y }) => Math.abs(y) >= nearest && Math.abs(y) < furthest);

  return chosen.reduce((sum, { dye }) => sum + dye, 0) * STRIP_MM;
}

/** Width in mm between the outermost places with this much dye. */
function findWidth(profile, level) {
  const inside = profile.filter(({ dye }) => dye >= level);

  return inside.at(-1).y - inside[0].y + STRIP_MM;
}

/**
 * middle is the dye in the middle third of the nib's width. rim is all the dye from there two thirds of the way out and beyond, as if it lay
 * within the nib's width, against the middle. darkest is the darkest strip against the middle, which a coarse grid blurs.
 */
export function measureLine(profile, nibWidth) {
  const third = nibWidth / 3;
  const middle = addUp(profile, 0, third / 2) / third;
  const outer = addUp(profile, third, Infinity) / third;
  const darkest = Math.max(...profile.map(({ dye }) => dye));

  return { width: findWidth(profile, middle / 2), middle, rim: outer / middle, darkest: darkest / middle };
}
