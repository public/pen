/**
 * Draws the lines of a plot as a hand would, with the same hand that writes on the page. The shape is changed here, before anything
 * else sees the plot, so the preview, the ink and a file for a machine all have the same lines. Each line also gets the moment at
 * which the pen is at each point, and how hard it presses there.
 */
import { createPenPath } from "../hand/pen-path.js";
import { DrawingHand, SAMPLES_PER_SECOND, createTremor } from "../hand/pen-motion.js";
import { DEFAULT_PARAMETERS } from "../presets/default-parameters.js";

/** What a sketch may set on its hand, and between which values, as on the page. */
export const HAND_NUMBERS = {
  drawingLooseness: [0, 1.5], tremor: [0, 0.3], pace: [0.3, 3], drawingFluency: [0, 0.65], cornerCutting: [0, 40], variation: [0, 2.5], hesitation: [0, 3],
  pressureVariation: [0, 1], drawingDownstrokes: [0, 1.5], drawingLift: [0, 1], drawingBuildUp: [0, 1],
};
/** A shake of 8 Hz still has its shape with a point this often. In between, a fast pen gets one for each short way it goes. */
const LONGEST_GAP_SAMPLES = 4;
const LONGEST_STEP_MM = 0.15;
const LEAST_STEP_MM = 0.004;
/** The hand plans in strokes that suit the size of what it draws, in mm. */
const DETAIL = [3, 12];
export const LONGEST_BY_HAND_SECONDS = 600;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

function measureAcross({ xs, ys }) {
  const [box, all] = [[Infinity, -Infinity, Infinity, -Infinity], xs.length];

  for (let index = 0; index < all; index += 1) {
    box[0] = Math.min(box[0], xs[index]);
    box[1] = Math.max(box[1], xs[index]);
    box[2] = Math.min(box[2], ys[index]);
    box[3] = Math.max(box[3], ys[index]);
  }

  return Math.hypot(box[1] - box[0], box[3] - box[2]);
}

/** Where along the line each rest is, as a share of its length. */
function placeRests({ xs, ys, rests }) {
  const along = [0];

  for (let index = 1; index < xs.length; index += 1) {
    along.push(along[index - 1] + Math.hypot(xs[index] - xs[index - 1], ys[index] - ys[index - 1]));
  }

  return rests.map(({ index, seconds }) => ({ share: along[index] / Math.max(along.at(-1), 1e-9), index, seconds }));
}

/** Leaves out the points that say nothing new. `kept` are the samples that stay whatever they say. */
function thinOut({ x, y, pressure }, kept) {
  const line = { xs: [], ys: [], pressures: [], times: [] };
  const movedTo = new Map();
  let last = -Infinity;

  for (let index = 0; index < x.length; index += 1) {
    const moved = last < 0 ? Infinity : Math.hypot(x[index] - x[last], y[index] - y[last]);
    const isKept = kept.has(index) || index === x.length - 1;

    if (isKept || moved >= LONGEST_STEP_MM || (index - last >= LONGEST_GAP_SAMPLES && moved >= LEAST_STEP_MM)) {
      movedTo.set(index, line.xs.length);
      line.xs.push(x[index]);
      line.ys.push(y[index]);
      line.pressures.push(pressure[index]);
      line.times.push(index / SAMPLES_PER_SECOND);
      last = index;
    }
  }

  return { line, movedTo };
}

/** `hands` are settings of the hand, each with its seed. A line whose `hand` is not one of them stays as it is, and so does a dot. */
export function drawByHand(lines, hands, { width, height }) {
  const drawing = new DrawingHand();
  const tremors = hands.map(({ seed }) => createTremor(seed));
  let seconds = 0;

  return lines.map((line, number) => {
    const { hand: which, ...plain } = line;
    const hand = hands[which];

    if (!hand || line.xs.length < 2) {
      return plain;
    }

    const rests = placeRests(line);
    // It comes to a stop where it rests, as at a corner.
    const stops = new Set([...line.corners, ...rests.map(({ index }) => index)]);
    // A hand has y upwards, which says what a downstroke is.
    const path = createPenPath(Array.from(line.xs, (x, index) => ({ x, y: -line.ys[index], corner: stops.has(index) })), {
      pressureSeed: hand.seed + number, detail: clamp(measureAcross(line) / 4, ...DETAIL), isDrawing: true,
    });
    const track = drawing.draw(path, { ...DEFAULT_PARAMETERS, ...hand, pressure: line.pressure }, hand.seed + 101 + number * 7919);
    const startsAt = seconds;

    seconds += track.x.length / SAMPLES_PER_SECOND;

    if (seconds > LONGEST_BY_HAND_SECONDS) {
      throw new Error(`a hand would need more than ${LONGEST_BY_HAND_SECONDS / 60} minutes for this. Draw less, use hand({ pace: 3 }), or leave part of it to the plotter with hand(false)`);
    }

    const restAt = findRests(track, rests);

    for (let index = 0; index < track.x.length; index += 1) {
      const shake = tremors[which](startsAt + index / SAMPLES_PER_SECOND, hand.tremor ?? DEFAULT_PARAMETERS.tremor);

      // A hand stays on the paper.
      track.x[index] = clamp(track.x[index] + shake.x, 0, width);
      track.y[index] = clamp(-track.y[index] - shake.y, 0, height);
    }

    const { line: drawn, movedTo } = thinOut(track, new Set(restAt.map(({ sample }) => sample)));

    return { ...plain, ...drawn, corners: [], rests: restAt.map(({ sample, seconds: resting }) => ({ index: movedTo.get(sample), seconds: resting })) };
  });
}

/** The sample at which the pen comes to each place where it rests. */
function findRests({ progress }, rests) {
  return rests.map(({ share, seconds }) => {
    const reached = share <= 0 ? 0 : progress.findIndex((so) => so >= share - 1e-3);

    return { sample: share >= 1 || reached < 0 ? progress.length - 1 : reached, seconds };
  });
}
