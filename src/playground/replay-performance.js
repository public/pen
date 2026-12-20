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
/** An imported SVG has only the pen traces, so its strokes are stamped first and only its staying-wet pass is run. */
const FAST_SETTLE_SECONDS = 1 / 60;
const FAST_MOST_STAMPS = 6144;
const FAST_STEPS = 2;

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
export async function replayPerformance(simulation, performance, settings, quality, until = Infinity, { fast = false } = {}) {
  const { x, y, height, pressure, turn } = performance;
  const end = Number.isFinite(until) ? Math.min(x.length - 1, Math.ceil(until * SAMPLES_PER_SECOND)) : x.length - 1;
  let held = null;
  let chunkStart = 0;
  let chunks = 0;
  let fastSettles = 0;
  let longestDrying = 0;

  simulation.clear();
  simulation.makePaper(settings);

  function settleFast(seconds = FAST_SETTLE_SECONDS, steps = FAST_STEPS) {
    if (!held) {
      return;
    }

    const physics = describeInkPhysics(held.toolSettings);

    longestDrying = Math.max(longestDrying, physics.dryingSeconds);
    simulation.advance(seconds, steps, physics, held.medium.delivery(held.toolSettings));
  }

  for (let index = 0; index < end; index += 1) {
    const time = index / SAMPLES_PER_SECOND;
    const tool = toolAt(performance.tools, time);
    const { medium, toolSettings } = mediumAt(performance, settings, time);

    if (!medium) {
      continue;
    }

    // As while drawing: the ink already on the sheet stops following the pen that has been put down.
    if (held && (held.tool !== tool || held.medium !== medium)) {
      if (fast) {
        if (simulation.stampCount > 0) {
          settleFast();
        }
      } else if (simulation.stampCount > 0) {
        simulation.keepInk(held.toolSettings, describeInkPhysics(held.toolSettings), held.medium.delivery(held.toolSettings));
      }
    }

    if (height[index] === 0 && height[index + 1] === 0) {
      const penPressure = Math.max(0, Math.min(1, pressure[index + 1]));
      const penTurn = turn?.[index + 1] ?? 0;
      const footprint = findFootprint(medium, toolSettings, penPressure, penTurn);

      putPenDown(simulation, footprint, { x: x[index], y: y[index] }, { x: x[index + 1], y: y[index + 1] }, 1 / SAMPLES_PER_SECOND, penPressure);
    }

    held = { tool, toolSettings, medium };

    if (fast) {
      if (simulation.stampCount >= FAST_MOST_STAMPS) {
        settleFast();
        fastSettles += 1;

        if (fastSettles % STEPS_AT_ONCE === 0) {
          await new Promise((resolve) => setTimeout(resolve));
        }
      }

      continue;
    }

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

  if (fast) {
    if (simulation.stampCount > 0) {
      settleFast();
    }

    // The pen traces are stamped at once; dry the sheet before the page takes over so the whole page does not
    // keep simulating a wet sheet on every frame while it is only being looked at.
    if (held && longestDrying > 0) {
      // One drying pass with a large time step settles the sheet, stopping just short of the point where
      // findWetArea would drop the area without running the drying shader. A tiny step after it lets the wet
      // areas expire so the page's own frames have nothing left to simulate.
      let remaining = Infinity;

      for (const area of simulation.wetAreas ?? []) {
        const own = area.physics?.dryingSeconds ?? longestDrying;
        const left = own - (simulation.clock - area.touchedAt);

        if (left > 0) {
          remaining = Math.min(remaining, left);
        }
      }

      if (Number.isFinite(remaining)) {
        settleFast(Math.max(0.001, remaining - 0.001), FAST_STEPS);
        settleFast(0.05, FAST_STEPS);
      }
    }
  }

  // The ink of a drawing that has been drawn again is its own from now on.
  if (simulation.recording) {
    simulation.recording.complete = true;
  }
}
