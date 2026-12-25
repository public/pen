import { SAMPLES_PER_SECOND } from "../hand/pen-motion.js";

/* The follow camera decides where the centre of the view goes, in the sheet's millimetres. Every distance and
   speed here is kept in screen fractions of the view, so the same camera behaves the same at zoom 2 and 12.
   It plans with the performance (without the simulation's tremor), not with the pen's raw tip: it looks a
   second ahead along the line, keeps a dead zone around the pen, and moves with bounded speed and
   acceleration so a word or a new line never makes the page jump.

   Calm first, coverage second. The view may not travel faster than about a view and a half a second, nor
   change speed faster than six views a second squared: both are screen fractions, so a closer zoom does not
   make a faster-looking move. To keep up at that pace it starts early instead of going fast. While the pen
   writes it aims at a smoothed point a second along the plan and lets that aim drag the view out of the dead
   zone, so small strokes never move it. While the pen is up it aims at where the pen is going to land, so the
   free time of the lift is spent travelling to the next word. Every move eases in and out, and the sheet's
   edge is approached slowly rather than hit.

   What that costs, against a camera that will whip-pan: the pen leaves the middle for a moment at each line
   break, because covering that distance at this speed takes longer than the lift does. At zoom 9 the same
   sheet is two and a half times as wide in view widths, so more of it is spent outside the middle. */

/** The half-width and half-height of the still part of the view: the pen may wander this far before the view moves. */
const DEAD_HALF = 0.12;
/** How far ahead along the plan the camera aims, and how much of the plan it averages around that point. */
const LOOK_AHEAD_SECONDS = 1;
const LOOK_WINDOW_SECONDS = 0.3;
/** The furthest the aim may sit from the pen on screen, so the pen never trails too far behind the centre. */
const MOST_LEAD = 0.12;
/** The furthest the pen may sit from the centre before the aim is pulled back to it. */
const MOST_OFFSET = 0.26;
/** The fastest the view may travel, in view widths or heights a second, and how hard it may change speed. */
const MOST_SPEED = 1.5;
const MOST_ACCELERATION = 6;
/** How quickly the view settles onto a new zoom, and how quickly the aim's own speed is followed. */
const ZOOM_SECONDS = 0.2;
const TARGET_SPEED_SECONDS = 0.15;
/** A view this slow, this close to where it is going, has arrived: stop rather than creep. */
const SETTLE_SPEED = 0.1;
const SETTLE_GAP = 0.01;
/** How far a new line is looked for while the pen is up. */
const NEXT_LINE_SECONDS = 3;
/** How far short of the sheet's edge the aim stops, so the view can shed its speed before it gets there. */
const EDGE_ROOM = 0.12;

/** Whether the dead zone left the view where it is, so it is not going anywhere. */
function samePlace(target, view) {
  return target.x === view.x && target.y === view.y;
}

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function smoothstep(share) {
  return share * share * (3 - 2 * share);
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

/** The last time the pen was on the paper, looking back no further than `since`. */
function endOfLastStroke(performance, time, since) {
  const first = Math.max(0, Math.ceil((time - since) * SAMPLES_PER_SECOND));

  for (let index = Math.min(performance.height.length - 1, Math.floor(time * SAMPLES_PER_SECOND)); index >= first; index -= 1) {
    if (performance.height[index] === 0) {
      return index / SAMPLES_PER_SECOND;
    }
  }

  return null;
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

/**
 * Where the plan puts the pen at `time`: on the line while it is down, and across the lift in between, so the
 * aim can move towards the next line before the pen lifts rather than after it lands.
 */
function plannedPoint(performance, time) {
  if (touchingAt(performance, time)) {
    return sampleAt(performance, time);
  }

  const next = startOfNextStroke(performance, time, NEXT_LINE_SECONDS);

  if (next === null) {
    return sampleAt(performance, time);
  }

  const landed = endOfLastStroke(performance, time, NEXT_LINE_SECONDS);

  if (landed === null || next <= landed) {
    return sampleAt(performance, next);
  }

  const flight = clamp((time - landed) / (next - landed), 0, 1);
  const from = sampleAt(performance, landed);
  const to = sampleAt(performance, next);
  const share = smoothstep(flight);

  return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
}

/** The planned point a second or so ahead, averaged over a short window so letters do not shake the aim. */
function smoothedAim(performance, time) {
  const middle = time + LOOK_AHEAD_SECONDS;
  const offsets = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
  let x = 0;
  let y = 0;
  let weight = 0;

  for (const offset of offsets) {
    const point = plannedPoint(performance, Math.max(0, middle + offset * LOOK_WINDOW_SECONDS));
    const share = 1 - 0.6 * Math.abs(offset);

    x += point.x * share;
    y += point.y * share;
    weight += share;
  }

  return { x: x / weight, y: y / weight };
}

function screenPoint(point, centre, page, zoom) {
  return {
    x: ((point.x - centre.x) * zoom) / page.width,
    y: ((point.y - centre.y) * zoom) / page.height,
  };
}

/** The closest point to `point` that is no further than `distance` from `around` on screen. */
function keepNear(point, around, page, zoom, distance) {
  const screen = screenPoint(point, around, page, zoom);
  const length = Math.hypot(screen.x, screen.y);

  if (length <= distance) {
    return point;
  }

  const share = distance / length;

  return {
    x: around.x + (point.x - around.x) * share,
    y: around.y + (point.y - around.y) * share,
  };
}

/**
 * The closest centre that keeps every point inside the dead zone, staying as close to where the view is. The
 * last point added is the one kept when two points are further apart than the dead zone.
 */
function deadZoneTarget(centre, points, page, zoom) {
  const halfX = (DEAD_HALF * page.width) / zoom;
  const halfY = (DEAD_HALF * page.height) / zoom;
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

  if (lowX > highX) {
    lowX = points[points.length - 1].x - halfX;
    highX = points[points.length - 1].x + halfX;
  }

  if (lowY > highY) {
    lowY = points[points.length - 1].y - halfY;
    highY = points[points.length - 1].y + halfY;
  }

  return {
    x: clamp(centre.x, lowX, highX),
    y: clamp(centre.y, lowY, highY),
  };
}

/**
 * Keep the target far enough inside the sheet's edge that the view can still shed its speed before it gets
 * there: the camera is allowed to reach the edge at rest, not at speed, so it never stops abruptly on it.
 */
function insideEdge(target, speed, page, zoom, reach) {
  const width = page.width / zoom;
  const height = page.height / zoom;
  const brakeX = Math.min(reach.x, EDGE_ROOM * width + (speed.x * speed.x) / (2 * MOST_ACCELERATION * width));
  const brakeY = Math.min(reach.y, EDGE_ROOM * height + (speed.y * speed.y) / (2 * MOST_ACCELERATION * height));

  return {
    x: clamp(target.x, -reach.x + (speed.x < 0 ? brakeX : 0), reach.x - (speed.x > 0 ? brakeX : 0)),
    y: clamp(target.y, -reach.y + (speed.y < 0 ? brakeY : 0), reach.y - (speed.y > 0 ? brakeY : 0)),
  };
}

/** How far the view may travel from the middle before its edge is at the sheet's edge. */
function viewReach(page, zoom) {
  return {
    x: Math.max(0, (page.width / 2) * (1 - 1 / zoom)),
    y: Math.max(0, (page.height / 2) * (1 - 1 / zoom)),
  };
}

function limitCentre(centre, page, zoom) {
  const reach = viewReach(page, zoom);

  return {
    x: clamp(centre.x, -reach.x, reach.x),
    y: clamp(centre.y, -reach.y, reach.y),
  };
}

/** Where to aim the view this step: a smoothed look ahead along the plan, kept near the pen and in the dead zone. */
function findTarget(view, performance, time, page, zoom, options) {
  const tip = options.tip ?? null;

  if (!performance) {
    // A pointer has no planned future, so aim at where it is and let the dead zone do the rest.
    const pen = tip ?? view;
    const still = deadZoneTarget(view, [pen], page, zoom);

    return { target: limitCentre(still, page, zoom), holding: samePlace(still, view) };
  }

  const pen = tip ?? sampleAt(performance, time);

  if (!touchingAt(performance, time)) {
    // While the pen is up the lift is free time: aim at where it is going, not where it is, so the view is
    // already waiting when the pen lands. It stops there rather than running on into the next stroke.
    const landing = startOfNextStroke(performance, time, NEXT_LINE_SECONDS);

    const aim = landing !== null ? sampleAt(performance, landing) : plannedPoint(performance, time);
    const target = deadZoneTarget(view, [aim], page, zoom);

    return { target: limitCentre(target, page, zoom), holding: samePlace(target, view) };
  }

  const aim = keepNear(tip ? pen : smoothedAim(performance, time), pen, page, zoom, MOST_LEAD);

  // The aim is what the dead zone is measured against; the pen itself only has to stay near enough the centre,
  // which it does by trailing the aim by no more than the lead.
  const target = deadZoneTarget(view, [aim], page, zoom);
  const reachX = (MOST_OFFSET * page.width) / zoom;
  const reachY = (MOST_OFFSET * page.height) / zoom;

  const kept = {
    x: clamp(target.x, pen.x - reachX, pen.x + reachX),
    y: clamp(target.y, pen.y - reachY, pen.y + reachY),
  };

  return { target: limitCentre(kept, page, zoom), holding: samePlace(target, view) };
}

/** This close to its goal, a zoom is there. It would creep on for a second, and what is drawn sharp once it stops would wait. */
const ZOOM_IS_THERE = 0.004;

/** A zoom, a share of the way to another. */
export function easeZoom(from, to, share) {
  const zoom = from * Math.pow(to / from, share);

  return Math.abs(zoom / to - 1) < ZOOM_IS_THERE ? to : zoom;
}

/**
 * The camera's next view. `view` holds x, y and zoom (and, after its first step, its velocity and the last
 * target it was given). `page` is the sheet's size in millimetres; `zoom` is the zoom asked for. The view's
 * motion is bounded in screen fractions, so a faster zoom does not make a faster-looking move.
 */
export function nextView(view, performance, time, page, zoom, seconds, options = {}) {
  const reducedMotion = options.reducedMotion === true;
  const fromZoom = view.zoom ?? zoom;
  const shownZoom = reducedMotion ? zoom : easeZoom(fromZoom, zoom, 1 - Math.exp(-seconds / ZOOM_SECONDS));
  const state = { ...view, x: view.x ?? 0, y: view.y ?? 0, zoom: shownZoom };
  const width = page.width / shownZoom;
  const height = page.height / shownZoom;
  const reach = viewReach(page, shownZoom);
  const { target: wanted, holding } = findTarget(state, performance, time, page, shownZoom, options);
  const target = insideEdge(wanted, state, page, shownZoom, reach);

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

  // The speed the target itself is moving at, smoothed and kept within the same limits as the view.
  const lastTargetX = view.lastTargetX ?? target.x;
  const lastTargetY = view.lastTargetY ?? target.y;
  let targetVx = view.targetVx ?? 0;
  let targetVy = view.targetVy ?? 0;

  if (seconds <= 0 || holding) {
    // The dead zone holds the view still: the aim is not taking it anywhere, so let the view come to rest.
    targetVx = 0;
    targetVy = 0;
  } else {
    const wantedX = clamp((target.x - lastTargetX) / seconds, -MOST_SPEED * width, MOST_SPEED * width);
    const wantedY = clamp((target.y - lastTargetY) / seconds, -MOST_SPEED * height, MOST_SPEED * height);
    const share = 1 - Math.exp(-seconds / TARGET_SPEED_SECONDS);

    targetVx += (wantedX - targetVx) * share;
    targetVy += (wantedY - targetVy) * share;
  }

  // Move towards the target at the speed that still lets it brake into place, plus the speed the target is
  // already moving at, so a steady line does not need a growing lag to be followed.
  const gapX = (target.x - state.x) / width;
  const gapY = (target.y - state.y) / height;
  const gap = Math.hypot(gapX, gapY);
  const approach = Math.min(MOST_SPEED, Math.sqrt(2 * MOST_ACCELERATION * gap));
  let wantX = targetVx / width;
  let wantY = targetVy / height;

  if (gap > 1e-6) {
    wantX += (gapX / gap) * approach;
    wantY += (gapY / gap) * approach;
  }

  const roomX = (wantX >= 0 ? reach.x - state.x : reach.x + state.x) / width;
  const roomY = (wantY >= 0 ? reach.y - state.y : reach.y + state.y) / height;
  const stopX = Math.sqrt(2 * MOST_ACCELERATION * Math.max(0, roomX));
  const stopY = Math.sqrt(2 * MOST_ACCELERATION * Math.max(0, roomY));

  if (Math.abs(wantX) > stopX) {
    wantX = Math.sign(wantX) * stopX;
  }

  if (Math.abs(wantY) > stopY) {
    wantY = Math.sign(wantY) * stopY;
  }

  // A view that is all but stopped, all but there, stops: the last hundredth of a width is not worth a drift.
  const here = Math.hypot((view.vx ?? 0) / width, (view.vy ?? 0) / height);
  const going = Math.hypot(targetVx / width, targetVy / height);

  if (gap < SETTLE_GAP && here < SETTLE_SPEED && going < SETTLE_SPEED / 2) {
    wantX = 0;
    wantY = 0;
  }

  const want = Math.hypot(wantX, wantY);

  if (want > MOST_SPEED) {
    wantX *= MOST_SPEED / want;
    wantY *= MOST_SPEED / want;
  }

  // Ease into every change of speed: the acceleration is bounded in screen fractions too.
  let speedX = (view.vx ?? 0) / width;
  let speedY = (view.vy ?? 0) / height;
  const changeX = wantX - speedX;
  const changeY = wantY - speedY;
  const change = Math.hypot(changeX, changeY);
  const most = MOST_ACCELERATION * seconds;
  const share = change > most ? most / change : 1;

  speedX += changeX * share;
  speedY += changeY * share;

  const speed = Math.hypot(speedX, speedY);

  if (speed > MOST_SPEED) {
    speedX *= MOST_SPEED / speed;
    speedY *= MOST_SPEED / speed;
  }

  const vx = speedX * width;
  const vy = speedY * height;
  const x = clamp(state.x + vx * seconds, -reach.x, reach.x);
  const y = clamp(state.y + vy * seconds, -reach.y, reach.y);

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
