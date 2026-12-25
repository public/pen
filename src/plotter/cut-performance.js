import { SAMPLES_PER_SECOND } from "../hand/pen-motion.js";

const CHANNELS = ["x", "y", "height", "pressure", "turn"];
const LIFTED_MM = 3;

/** The part of a performance before a moment, with the pen lifted at its end. */
export function cutPerformance(performance, time) {
  const count = Math.max(1, Math.min(performance.x.length, Math.floor(time * SAMPLES_PER_SECOND) + 1));
  const result = {};

  for (const channel of CHANNELS) {
    result[channel] = new Float32Array(count + 1);
    result[channel].set(performance[channel].subarray(0, count));
    result[channel][count] = result[channel][count - 1];
  }

  result.height[count] = LIFTED_MM;
  result.pressure[count] = 0;
  result.tools = performance.tools.filter(({ from }) => from <= time);
  result.duration = count / SAMPLES_PER_SECOND;
  result.highlightFrom = result.duration;

  return result;
}
