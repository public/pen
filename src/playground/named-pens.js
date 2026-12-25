/**
 * A performance leaves out its pen where it uses the one in the settings. Before another one can follow it on the same
 * sheet, each part has to name its own pen, or it would turn into whichever pen is picked up next.
 */
import { SAMPLES_PER_SECOND } from "../hand/pen-motion.js";
import { describeWordHighlighter } from "../simulation/felt-nib.js";
import { keepPen } from "./kept-pen.js";

const CHANNELS = ["x", "y", "height", "pressure", "turn"];

/** The same performance with every pen named. The highlighter's part becomes a pen like the others, or goes. */
export function namePens(performance, settings, { highlights = false } = {}) {
  const pen = keepPen(settings);
  const highlightFrom = performance.highlightFrom ?? performance.duration;
  const named = new Map([[null, pen], [undefined, pen]]);
  const tools = [{ from: 0, tool: pen }];
  const result = {};

  for (const { from, tool } of performance.tools) {
    if (from >= highlightFrom) {
      break;
    }

    if (!named.has(tool)) {
      named.set(tool, { ...pen, ...tool });
    }

    tools.push({ from, tool: named.get(tool) });
  }

  if (highlights && highlightFrom < performance.duration) {
    tools.push({ from: highlightFrom, tool: { ...pen, ...describeWordHighlighter(settings), pen: "highlighter" } });
  }

  const length = highlights ? performance.x.length : Math.min(performance.x.length, Math.round(highlightFrom * SAMPLES_PER_SECOND) + 1);

  for (const channel of CHANNELS) {
    result[channel] = performance[channel].slice(0, length);
  }

  const duration = (length - 1) / SAMPLES_PER_SECOND;

  return { ...result, tools, duration, highlightFrom: duration };
}

/** Plays one performance after another. */
export function followPerformance(first, second) {
  const start = first.x.length / SAMPLES_PER_SECOND;
  const result = { tools: [...first.tools, { from: start, tool: null }, ...second.tools.map(({ from, tool }) => ({ from: from + start, tool }))] };

  for (const channel of CHANNELS) {
    result[channel] = new Float32Array(first[channel].length + second[channel].length);
    result[channel].set(first[channel]);
    result[channel].set(second[channel], first[channel].length);
  }

  result.duration = (result.x.length - 1) / SAMPLES_PER_SECOND;
  result.highlightFrom = result.duration;

  return result;
}
