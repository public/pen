import { SAMPLES_PER_SECOND } from "../hand/pen-motion.js";
import { mediumAt } from "../renderer/svg/pen-mark.js";
import { describeInkPhysics } from "../simulation/ink-properties.js";
import { findFootprint, putPenDown } from "../simulation/pen-contact.js";
import { countSteps } from "../simulation/sheet-recording.js";

/*
   A drawing kept without its ink (one kept by the SVG renderer) is run again on the simulation when the
   WebGL page opens it. The performance holds the same pen strokes at the same times, so this walks it as the
   live page does: stamp each pen-down step, let the ink on the sheet stop following a pen that has been put
   down, and move the simulation on a frame at a time. The sheet is the one the playground already made.
*/

/** The ink moves on this often, as it does for a frame, so it dries between strokes as it did. */
const STEP_SECONDS = 1 / 60;
/** How many steps to run before letting the page and the graphics card catch up. */
const STEPS_AT_ONCE = 12;

/** The tool the performance holds at a time: the last one that has started. */
function toolAt(tools, time) {
  let held = null;

  for (const entry of tools ?? []) {
    if (entry.from > time) {
      break;
    }

    held = entry.tool;
  }

  return held;
}

/**
 * Makes the ink of a performance again on a clean sheet: the strokes the hand planned, up to `until` (or all
 * of them when it is not finite). The simulation records the strokes as it goes, so the drawing can be saved
 * again with its ink.
 */
export async function replayPerformance(simulation, performance, settings, quality, until = Infinity) {
  const { x, y, height, pressure, turn } = performance;
  const end = Number.isFinite(until) ? Math.min(x.length - 1, Math.ceil(until * SAMPLES_PER_SECOND)) : x.length - 1;
  let held = null;
  let chunkStart = 0;
  let chunks = 0;

  simulation.clear();
  simulation.makePaper(settings);

  for (let index = 0; index < end; index += 1) {
    const time = index / SAMPLES_PER_SECOND;
    const tool = toolAt(performance.tools, time);
    const { medium, toolSettings } = mediumAt(performance, settings, time);

    if (!medium) {
      continue;
    }

    // As while drawing: the ink already on the sheet stops following the pen that has been put down.
    if (held && (held.tool !== tool || held.medium !== medium) && simulation.stampCount > 0) {
      simulation.keepInk(held.toolSettings, describeInkPhysics(held.toolSettings), held.medium.delivery(held.toolSettings));
    }

    if (height[index] === 0 && height[index + 1] === 0) {
      const penPressure = Math.max(0, Math.min(1, pressure[index + 1]));
      const penTurn = turn?.[index + 1] ?? 0;
      const footprint = findFootprint(medium, toolSettings, penPressure, penTurn);

      putPenDown(simulation, footprint, { x: x[index], y: y[index] }, { x: x[index + 1], y: y[index + 1] }, 1 / SAMPLES_PER_SECOND, penPressure);
    }

    held = { tool, toolSettings, medium };

    const reached = (index + 1) / SAMPLES_PER_SECOND;

    if (reached - chunkStart >= STEP_SECONDS || index === end - 1) {
      const seconds = reached - chunkStart;

      simulation.advance(seconds, countSteps(quality, seconds), describeInkPhysics(toolSettings), medium.delivery(toolSettings));
      chunkStart = reached;
      chunks += 1;

      if (chunks % STEPS_AT_ONCE === 0) {
        // Let the page breathe and the card finish what it has queued.
        await new Promise((resolve) => setTimeout(resolve));
      }
    }
  }

  // The ink of a drawing that has been drawn again is its own from now on.
  if (simulation.recording) {
    simulation.recording.complete = true;
  }
}
