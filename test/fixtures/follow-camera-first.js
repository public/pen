import { SAMPLES_PER_SECOND } from "../../src/hand/pen-motion.js";

/* The follow camera decides where the centre of the view goes, in the sheet's millimetres. Every distance and
   speed here is kept in screen fractions of the view, so the same camera behaves the same at zoom 2 and 12.
   It plans with the performance (without the simulation's tremor), not with the pen's raw tip: it looks a
   little ahead along the line, keeps a dead zone around the pen, and moves with bounded speed and
   acceleration so a word or a new line never makes the page jump. */

/** The half-width and half-height of the still part of the view, inside the central 70% the pen should stay in. */
const SAFE_HALF = 0.2;
/** How far ahead along the planned line the camera looks, and the furthest that can be from the pen on screen. */
const LOOK_AHEAD_SECONDS = 0.2;
const MOST_LEAD = 0.2;
/** How quickly the view settles onto a new zoom, and onto its target. */
const ZOOM_SECONDS = 0.12;
const FOLLOW_SECONDS = 0.025;
/** The fastest the view may travel, in view widths or heights a second, and how hard it may change speed. */
const MOST_SPEED = 10;
const MOST_ACCELERATION = 180;
/** A target that moves this far in one step is a new place to go, not a line to keep up with. */
const NEW_PLACE = 0.18;
const FEED_FORWARD_SECONDS = 0.04;
/** How far a new line is looked for while the pen is up. */
const NEXT_LINE_SECONDS = 2.5;

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function sampleAt(performance, time) {
  const { x, y, height } = performance;
  const position = clamp(time * SAMPLES_PER_SECOND, 0, x.length - 1.001);
  const index = Math.floor(position);
  const fraction = position - index;

  return {
    x: x[index] + (x[index + 1] - x[index]) * fraction,
    y: y[index] + (y[index + 1] - y[index]) * fraction,
    height: height[index] + (height[index + 1] - height[index]) * fraction,
  };
}

function touchingAt(performance, time) {
  return sampleAt(performance, time).height === 0;
}

/** The time the pen next lifts, looking no further than `until`. */
function endOfStroke(performance, time, until) {
  const last = Math.min(performance.height.length - 1, Math.floor((time + until) * SAMPLES_PER_SECOND));

  for (let index = Math.max(1, Math.ceil(time * SAMPLES_PER_SECOND)); index <= last; index += 1) {
    if (performance.height[index] !== 0) {
      return index / SAMPLES_PER_SECOND;
    }
  }

  return time + until;
}

/** The time the pen next touches the paper, or null within the time looked at. */
function startOfNextStroke(performance, time, until) {
  const last = Math.min(performance.height.length - 1, Math.floor((time + until) * SAMPLES_PER_SECOND));

  for (let index = Math.max(1, Math.ceil(time * SAMPLES_PER_SECOND)); index <= last; index += 1) {
    if (performance.height[index] === 0) {
      return index / SAMPLES_PER_SECOND;
    }
  }

  return null;
}

function screenPoint(point, centre, page, zoom) {
  return {
    x: ((point.x - centre.x) * zoom) / page.width,
    y: ((point.y - centre.y) * zoom) / page.height,
  };
}

function keepNear(point, centre, page, zoom, distance) {
  const screen = screenPoint(point, centre, page, zoom);
  const length = Math.hypot(screen.x, screen.y);

  if (length <= distance) {
    return point;
  }

  const share = distance / length;

  return {
    x: centre.x + (point.x - centre.x) * share,
    y: centre.y + (point.y - centre.y) * share,
  };
}

/** The point the line is going to, a little smoothed over its own time window. */
function lookAhead(performance, time) {
  if (!touchingAt(performance, time)) {
    return null;
  }

  const end = endOfStroke(performance, time, Math.max(LOOK_AHEAD_SECONDS, NEXT_LINE_SECONDS));
  const ahead = Math.min(time + LOOK_AHEAD_SECONDS, end);
  const middle = sampleAt(performance, ahead);
  let weight = 1;
  let x = middle.x;
  let y = middle.y;

  // Average the plan on both sides of the look-ahead point, but stay on this stroke: a lift is not a line.
  for (const offset of [-0.04, -0.02, 0.02, 0.04]) {
    const at = clamp(ahead + offset, time, end);

    if (!touchingAt(performance, at)) {
      continue;
    }

    const near = sampleAt(performance, at);

    x += near.x;
    y += near.y;
    weight += 1;
  }

  return { x: x / weight, y: y / weight };
}

/** The closest centre that keeps every point inside the dead zone, staying as close to where the view is. */
function deadZoneTarget(centre, points, page, zoom) {
  const halfX = (SAFE_HALF * page.width) / zoom;
  const halfY = (SAFE_HALF * page.height) / zoom;
  let lowX = -Infinity;
  let highX = Infinity;
  let lowY = -Infinity;
  let highY = Infinity;

  for (const point of points) {
    lowX = Math.max(lowX, point.x - halfX);
    highX = Math.min(highX, point.x + halfX);
    lowY = Math.max(lowY, point.y - halfY);
    highY = Math.min(highY, point.y + halfY);
  }

  // Two points further apart than the dead zone cannot both be inside it. Keep the pen (the last point,
  // which the caller adds first) in view instead of splitting the difference.
  if (lowX > highX) {
    lowX = points[0].x - halfX;
    highX = points[0].x + halfX;
  }

  if (lowY > highY) {
    lowY = points[0].y - halfY;
    highY = points[0].y + halfY;
  }

  return {
    x: clamp(centre.x, lowX, highX),
    y: clamp(centre.y, lowY, highY),
  };
}

/** How far the view may travel from the middle, leaving a little room so it eases towards the edge. */
function viewReach(page, zoom) {
  return {
    x: Math.max(0, (page.width / 2) * (1 - 1 / zoom) - (page.width / zoom) * 0.06),
    y: Math.max(0, (page.height / 2) * (1 - 1 / zoom) - (page.height / zoom) * 0.06),
  };
}

function limitCentre(centre, page, zoom) {
  const reach = viewReach(page, zoom);

  return {
    x: clamp(centre.x, -reach.x, reach.x),
    y: clamp(centre.y, -reach.y, reach.y),
  };
}

/** Keeps a vector's screen size within `most`, using the view's width and height as its units. */
function limitVector(x, y, width, height, most) {
  const screenX = x / width;
  const screenY = y / height;
  const length = Math.hypot(screenX, screenY);

  if (length <= most || length === 0) {
    return { x, y };
  }

  const share = most / length;

  return { x: x * share, y: y * share };
}

/** Where to aim the view this step: the pen and the line ahead, kept in the dead zone. */
function findTarget(view, performance, time, page, zoom, reducedMotion, options) {
  const tip = options.tip ?? null;

  if (!performance) {
    // A pointer has no planned future, so aim at where it is and let the dead zone do the rest.
    const points = [tip ?? view];

    return deadZoneTarget(view, points, page, zoom);
  }

  const touching = touchingAt(performance, time);
  const pen = tip ?? sampleAt(performance, time);

  if (touching) {
    const ahead = lookAhead(performance, time) ?? pen;
    const nearest = keepNear(ahead, pen, page, zoom, MOST_LEAD);

    return deadZoneTarget(view, [pen, nearest], page, zoom);
  }

  const nextTime = startOfNextStroke(performance, time, NEXT_LINE_SECONDS);

  if (nextTime === null) {
    return limitCentre(view, page, zoom);
  }

  const next = sampleAt(performance, nextTime);
  const end = endOfStroke(performance, nextTime, LOOK_AHEAD_SECONDS);
  const into = keepNear(sampleAt(performance, Math.min(nextTime + LOOK_AHEAD_SECONDS, end)), next, page, zoom, MOST_LEAD);

  // A quick lift between letters should not move the view at all. A longer one is a new line or word:
  // centre it while there is time, so it does not start at the edge of the view. Reduced motion only
  // takes the steps that keep it in the dead zone.
  if (nextTime - time > 0.25) {
    return reducedMotion ? deadZoneTarget(view, [next, into], page, zoom) : limitCentre(into, page, zoom);
  }

  return deadZoneTarget(view, [next, into], page, zoom);
}

/**
 * The camera's next view. `view` holds x, y and zoom (and, after its first step, its velocity and the last
 * target it was given). `page` is the sheet's size in millimetres; `zoom` is the zoom asked for. The view's
 * motion is bounded in screen fractions, so a faster zoom does not make a faster-looking move.
 */
export function nextView(view, performance, time, page, zoom, seconds, options = {}) {
  const reducedMotion = options.reducedMotion === true;
  const fromZoom = view.zoom ?? zoom;
  const shownZoom = reducedMotion ? zoom : fromZoom * Math.pow(zoom / fromZoom, 1 - Math.exp(-seconds / ZOOM_SECONDS));
  const state = { ...view, x: view.x ?? 0, y: view.y ?? 0, zoom: shownZoom };
  const width = page.width / shownZoom;
  const height = page.height / shownZoom;
  const target = limitCentre(findTarget(state, performance, time, page, shownZoom, reducedMotion, options), page, shownZoom);

  if (reducedMotion) {
    return {
      ...state,
      ...target,
      vx: 0,
      vy: 0,
      targetVx: 0,
      targetVy: 0,
      lastTargetX: target.x,
      lastTargetY: target.y,
    };
  }

  const lastTargetX = view.lastTargetX ?? target.x;
  const lastTargetY = view.lastTargetY ?? target.y;
  const movedX = (target.x - lastTargetX) / width;
  const movedY = (target.y - lastTargetY) / height;
  let targetVx = view.targetVx ?? 0;
  let targetVy = view.targetVy ?? 0;

  if (Math.hypot(movedX, movedY) > NEW_PLACE || seconds <= 0) {
    // The next line is not a line to run alongside: start that glide from rest.
    targetVx = 0;
    targetVy = 0;
  } else {
    const share = 1 - Math.exp(-seconds / FEED_FORWARD_SECONDS);

    targetVx += ((target.x - lastTargetX) / seconds - targetVx) * share;
    targetVy += ((target.y - lastTargetY) / seconds - targetVy) * share;
  }

  const stiffness = 1 / (FOLLOW_SECONDS * FOLLOW_SECONDS);
  const damping = 2 / FOLLOW_SECONDS;
  let ax = stiffness * (target.x - state.x) + damping * (targetVx - (view.vx ?? 0));
  let ay = stiffness * (target.y - state.y) + damping * (targetVy - (view.vy ?? 0));

  ({ x: ax, y: ay } = limitVector(ax, ay, width, height, MOST_ACCELERATION));

  let vx = (view.vx ?? 0) + ax * seconds;
  let vy = (view.vy ?? 0) + ay * seconds;

  ({ x: vx, y: vy } = limitVector(vx, vy, width, height, MOST_SPEED));

  const reach = viewReach(page, shownZoom);
  // Slow down before the sheet's edge rather than hitting it at full speed and stopping abruptly.
  const brakeX = Math.sqrt(2 * MOST_ACCELERATION * width * Math.max(0, reach.x - Math.abs(state.x)));
  const brakeY = Math.sqrt(2 * MOST_ACCELERATION * height * Math.max(0, reach.y - Math.abs(state.y)));

  if (Math.sign(state.x) === Math.sign(vx) && Math.abs(vx) > brakeX) {
    vx = Math.sign(vx) * brakeX;
  }

  if (Math.sign(state.y) === Math.sign(vy) && Math.abs(vy) > brakeY) {
    vy = Math.sign(vy) * brakeY;
  }

  let x = clamp(state.x + vx * seconds, -reach.x, reach.x);
  let y = clamp(state.y + vy * seconds, -reach.y, reach.y);

  if (x === -reach.x || x === reach.x) {
    vx = 0;
  }

  if (y === -reach.y || y === reach.y) {
    vy = 0;
  }

  return {
    ...state,
    x,
    y,
    zoom: shownZoom,
    vx,
    vy,
    targetVx,
    targetVy,
    lastTargetX: target.x,
    lastTargetY: target.y,
  };
}
