/**
 * Redraws a finished line as the smoothest one that stays close to it. Boat builders call this fairing a curve.
 * Everything is in mm, with y pointing up.
 */
const SPACING_SHARE = 1 / 90;
const FINEST_SPACING_MM = 0.06;
const COARSEST_SPACING_MM = 0.4;
const MOST_POINTS = 1500;

// A corner turns this far, in radians, within a short stretch. Anything rounder is a bend, and can be moved.
const CORNER_TURN = 1.3;
const CORNER_SHARE = 0.04;

// A hand or mouse often jerks as it lands or lifts, which leaves a tiny hook.
const HOOK_SHARE = 0.12;

const ROUNDS = 40;
const STIFFNESS = 2e7;
const HOLD_ENDS = 30;

export function measureLength(points) {
  let length = 0;

  for (let index = 1; index < points.length; index += 1) {
    length += Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y);
  }

  return length;
}

/** The shorter side of a long word is the height of its letters, which is the size that matters. */
export function measureSize(points) {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);

  return Math.max(Math.min(width, height), Math.max(width, height) * 0.3);
}

export function spaceEvenly(points, spacing) {
  const length = measureLength(points);
  const count = Math.max(2, Math.min(MOST_POINTS, Math.round(length / spacing) + 1));
  const spaced = [];
  let index = 1;
  let passed = 0;

  for (let step = 0; step < count; step += 1) {
    const target = (length * step) / (count - 1);
    let gap = Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y);

    while (index < points.length - 1 && passed + gap < target) {
      passed += gap;
      index += 1;
      gap = Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y);
    }

    const share = gap > 0 ? Math.min(1, (target - passed) / gap) : 0;

    spaced.push({
      x: points[index - 1].x + (points[index].x - points[index - 1].x) * share,
      y: points[index - 1].y + (points[index].y - points[index - 1].y) * share,
    });
  }

  return spaced;
}

function turnBetween(a, b, c) {
  const inX = b.x - a.x;
  const inY = b.y - a.y;
  const outX = c.x - b.x;
  const outY = c.y - b.y;

  return Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY);
}

/** Indexes where the line turns sharply, with both ends. */
export function findCorners(points, reach) {
  const sharpness = points.map((point, index) => {
    if (index < reach || index >= points.length - reach) {
      return 0;
    }

    const near = Math.abs(turnBetween(points[index - reach], point, points[index + reach]));
    const wide = Math.min(reach * 2, index, points.length - 1 - index);
    const far = Math.abs(turnBetween(points[index - wide], point, points[index + wide]));

    // On a round bend the turn grows with the stretch looked at. At a corner it is all there already.
    return far > near * 1.45 ? 0 : near;
  });
  const corners = [0];

  for (let index = reach; index < points.length - reach; index += 1) {
    const around = sharpness.slice(index - reach, index + reach + 1);

    if (sharpness[index] > CORNER_TURN && sharpness[index] === Math.max(...around) && index - corners.at(-1) >= reach) {
      corners.push(index);
    }
  }

  corners.push(points.length - 1);

  return corners;
}

function dropHooks(corners, longest) {
  const kept = [...corners];

  if (kept.length > 2 && kept[1] - kept[0] < longest) {
    kept.shift();
  }

  if (kept.length > 2 && kept.at(-1) - kept.at(-2) < longest) {
    kept.pop();
  }

  return kept;
}

/** Solves for the line with the least change in bend, where each point is held to its place by its weight. */
function relax(points, weights, stiffness) {
  const count = points.length;
  const third = [-1, 3, -3, 1];
  const bands = Array.from({ length: 4 }, () => new Float64Array(count));

  for (let index = 0; index < count; index += 1) {
    bands[0][index] = weights[index];
  }

  for (let start = 0; start + 3 < count; start += 1) {
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column <= row; column += 1) {
        bands[row - column][start + row] += stiffness * third[row] * third[column];
      }
    }
  }

  const xs = points.map((point, index) => point.x * weights[index]);
  const ys = points.map((point, index) => point.y * weights[index]);

  // Banded Cholesky: bands[k][i] becomes row i, k places left of the diagonal.
  for (let row = 0; row < count; row += 1) {
    for (let back = Math.min(3, row); back >= 0; back -= 1) {
      const column = row - back;
      let sum = bands[back][row];

      for (let further = back + 1; further <= Math.min(3, row); further += 1) {
        sum -= bands[further][row] * (further - back <= column ? bands[further - back][column] : 0);
      }

      bands[back][row] = back === 0 ? Math.sqrt(Math.max(sum, 1e-12)) : sum / bands[0][column];
    }

    for (let back = 1; back <= Math.min(3, row); back += 1) {
      xs[row] -= bands[back][row] * xs[row - back];
      ys[row] -= bands[back][row] * ys[row - back];
    }

    xs[row] /= bands[0][row];
    ys[row] /= bands[0][row];
  }

  for (let row = count - 1; row >= 0; row -= 1) {
    for (let ahead = 1; ahead <= 3 && row + ahead < count; ahead += 1) {
      xs[row] -= bands[ahead][row + ahead] * xs[row + ahead];
      ys[row] -= bands[ahead][row + ahead] * ys[row + ahead];
    }

    xs[row] /= bands[0][row];
    ys[row] /= bands[0][row];
  }

  return points.map((_, index) => ({ x: xs[index], y: ys[index] }));
}

/** Pulls harder, round by round, only where the smooth line has strayed too far. */
function fairPiece(points, leeway) {
  if (points.length < 5) {
    return points;
  }

  const weights = new Float64Array(points.length).fill(1);
  let faired = points;

  weights[0] = HOLD_ENDS;
  weights[points.length - 1] = HOLD_ENDS;

  for (let round = 0; round < ROUNDS; round += 1) {
    faired = relax(points, weights, STIFFNESS);

    let furthest = 0;

    for (let index = 0; index < points.length; index += 1) {
      const strayed = Math.hypot(faired[index].x - points[index].x, faired[index].y - points[index].y) / leeway;

      furthest = Math.max(furthest, strayed);
      weights[index] *= strayed > 1 ? Math.min(8, strayed ** 2) : 1;
    }

    if (furthest < 1.05) {
      break;
    }
  }

  // The ends of a piece are corners or the ends of the line, and must meet what comes next.
  const first = { x: points[0].x - faired[0].x, y: points[0].y - faired[0].y };
  const last = { x: points.at(-1).x - faired.at(-1).x, y: points.at(-1).y - faired.at(-1).y };

  return faired.map((point, index) => {
    const share = index / (points.length - 1);

    return { x: point.x + first.x * (1 - share) + last.x * share, y: point.y + first.y * (1 - share) + last.y * share };
  });
}

/** `strength` is how far the line may move, as a share of its size. */
export function fairLine(points, strength) {
  const size = measureSize(points);
  const spacing = Math.min(COARSEST_SPACING_MM, Math.max(FINEST_SPACING_MM, size * SPACING_SHARE));

  if (measureLength(points) < spacing * 6) {
    return { points, corners: [0, points.length - 1] };
  }

  const spaced = spaceEvenly(points, spacing);
  const corners = dropHooks(findCorners(spaced, Math.max(2, Math.round((size * CORNER_SHARE) / spacing))), (size * HOOK_SHARE) / spacing);
  const faired = [spaced[corners[0]]];
  const kept = [0];

  for (let index = 1; index < corners.length; index += 1) {
    faired.push(...fairPiece(spaced.slice(corners[index - 1], corners[index] + 1), size * strength).slice(1));
    kept.push(faired.length - 1);
  }

  return { points: faired, corners: kept };
}
