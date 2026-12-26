import { describeInkPhysics } from "../simulation/ink-properties.js";
import { InkPace } from "../simulation/ink-pace.js";
import { countSteps } from "../simulation/sheet-recording.js";

/*
   One frame's worth of ink, in whichever backend the playground is using.

   The SVG preview has no simulation: its scene keeps the sheet's clock and knows when the last stroke has
   dried. Nothing here may touch the simulation in SVG mode, where it is null.
*/

export const HOLD_FINISHED_PAGE_SECONDS = 4;

/** The simulation has room for 8192 touches in one step. Waiting past this many would lose some. */
const MOST_WAITING_TOUCHES = 6000;

/** Moves the ink on by a frame, and says whether it has settled. With `now` it does so even if no step is due yet, or the ink would wait. */
export function stepInk(sheet, seconds, { now = false } = {}) {
  if (sheet.svg) {
    sheet.svgScene.advance(seconds);

    return !sheet.svgScene.isAnimating;
  }

  // The pen moves on, and its ink lands in one go once the graphics card can draw it without stopping the page.
  // Another pen cannot wait along with it, as all that lands in one go gets the same ink.
  if (sheet.inkIsWaiting && !now && sheet.simulation.stampCount < MOST_WAITING_TOUCHES) {
    return false;
  }

  sheet.inkPace ??= new InkPace();

  const due = sheet.inkPace.take(sheet.quality, seconds, { now });

  if (due === 0) {
    return false;
  }

  const settings = sheet.describeTool(sheet.lastTool);
  const changed = sheet.simulation.advance(due, countSteps(sheet.quality, due), describeInkPhysics(settings), sheet.lastMedium.delivery(settings));

  if (changed) {
    sheet.changedArea = changed;
    sheet.needsDrawing = true;

    return false;
  }

  return true;
}

/** Moves the ink a frame on, and starts a looping performance again once it has settled. */
export function stepFrameInk(sheet, seconds) {
  const settled = stepInk(sheet, seconds);
  const { settings } = sheet;

  if (settled && !sheet.freehand && !sheet.blank && settings.loop && sheet.playedDuration > 0.5 && sheet.finishedFor > HOLD_FINISHED_PAGE_SECONDS) {
    sheet.restart({ newVariation: true });
  }

  return settled;
}

/** Measures a frame's time, where WebGL has a timer to measure it with. */
export function recordFrame(sheet, milliseconds) {
  sheet.timer?.recordFrame(milliseconds);
}
