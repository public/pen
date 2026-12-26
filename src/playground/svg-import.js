import { TOOL_SETTING_KEYS, readPenSvg } from "../export/pen-svg.js";
import { SAMPLES_PER_SECOND } from "../hand/pen-motion.js";
import { PAPER_PRESETS, PAPER_PRESET_KEYS } from "../presets/paper-presets.js";
import { loadCustomPapers } from "./custom-papers.js";
import { nameNib } from "../simulation/felt-nib.js";
import { LEADS } from "../simulation/pencil.js";
import { WAXES } from "../simulation/crayon.js";
import { PENS } from "../simulation/pens.js";
import { DEFAULT_SETTINGS } from "./settings.js";

const TRACE_RATE = 125;
const END_PAUSE = 0.25;
/** The fewest samples of the performance with the pen up between two traces. */
const PEN_UP_SAMPLES = 2;
/**
 * The longest the pen stays up between two traces, or before the first: a longer wait is cut to this. With the usual
 * settings ink is dry after about this long, so a longer wait would add little, and a start time from a file, which
 * can be any number, cannot ask for hours of samples.
 */
const MAX_GAP_SECONDS = 8;
/**
 * The longest drawing that is opened, after the waits are cut: longer than the longest plot Pen makes (about 70
 * minutes), and few enough samples (3.6 million a channel, 72 MB for all five).
 */
const MAX_DURATION_SECONDS = 2 * 60 * 60;

/** Settings that name one of a fixed set. */
const CHOICES = { lead: LEADS, wax: WAXES };

/** A file can hold anything, so a setting is taken from it only if it has the type that setting has here, and names a choice there is. */
function fitsSetting(key, value) {
  return typeof value === typeof DEFAULT_SETTINGS[key] && (!CHOICES[key] || Object.hasOwn(CHOICES[key], value));
}

function toolFromValues(values, traceInk, current) {
  const tool = {};

  // Only what the exporter writes: anything else in the file is not the pen's to set.
  for (const key of TOOL_SETTING_KEYS) {
    if (fitsSetting(key, values?.[key])) {
      tool[key] = values[key];
    }
  }

  // The medium is the pen that actually laid the ink; for an automatic highlighter sweep the tool's `pen`
  // setting still names the writing pen underneath. An unknown pen becomes the default one and not the current one, so that
  // a file opens the same whatever pen was last held: the pen decides how every line looks.
  tool.pen = [values?.medium, tool.pen].find((pen) => Object.hasOwn(PENS, pen)) ?? DEFAULT_SETTINGS.pen;

  if (typeof tool.inkColor !== "string" || tool.inkColor === "") {
    tool.inkColor = traceInk || (typeof values?.ink === "string" && values.ink) || DEFAULT_SETTINGS.inkColor;
  }

  // A nib shape that is missing means an older file, which nameNib() fills in. One that is there but unusable keeps the
  // current setting, and has to be in the tool: opening the drawing names the nibs once more.
  for (const key of ["tipThickness", "corners"]) {
    if (values?.[key] !== undefined && !Object.hasOwn(tool, key)) {
      tool[key] = current[key];
    }
  }

  return nameNib(tool);
}

function paperSettings(paper) {
  const customPapers = typeof window === "undefined" ? [] : loadCustomPapers();
  const presets = [...PAPER_PRESETS, ...customPapers];
  const preset = presets.find((entry) => entry.name === paper?.preset);
  const values = {};

  for (const key of PAPER_PRESET_KEYS) {
    const exported = paper?.values?.[key];

    values[key] = fitsSetting(key, exported)
      ? exported
      : preset?.values?.[key] ?? DEFAULT_SETTINGS[key];
  }

  if (typeof paper?.colour === "string" && paper.colour.trim() !== "") {
    values.paperColor = paper.colour;
  }

  return { values, preset };
}

function sampleTrace(samples, position) {
  const count = samples.x.length;
  const lower = Math.min(count - 1, Math.max(0, Math.floor(position)));
  const upper = Math.min(count - 1, lower + 1);
  const share = Math.min(1, Math.max(0, position - lower));

  return {
    x: samples.x[lower] + (samples.x[upper] - samples.x[lower]) * share,
    y: samples.y[lower] + (samples.y[upper] - samples.y[lower]) * share,
    pressure: samples.pressure[lower] + (samples.pressure[upper] - samples.pressure[lower]) * share,
    turn: samples.turn[lower] + (samples.turn[upper] - samples.turn[lower]) * share,
  };
}

/**
 * Lines drawn by hand are timed by the time spent drawing alone, so in a file each starts where the one before
 * it ended, with no time for the pen to lift, and they would be joined. Moves such a trace, and all after it,
 * later until the pen has lifted, and earlier where it would wait too long. The traces must be in the order
 * they start.
 */
function spaceTraces(traces) {
  // All count samples of the performance: how far traces have moved, the first the next one may touch, and the
  // last one touched so far.
  let shift = 0;
  let free = 0;
  let touched = 0;

  for (const trace of traces) {
    const length = trace.samples.x.length - 1;
    const dot = length === 0;
    let position = trace.start * SAMPLES_PER_SECOND;

    // How far off a sample of the performance a time may be and still count as on it.
    const tolerance = Math.min(0.5, 0.001 * SAMPLES_PER_SECOND / trace.rate);

    // A dot is put on the nearest sample. So is a start that close to one: left where it is, the trace's first
    // sample would come before its own switch of tool, and be drawn with the tool before it.
    if (dot || Math.abs(position - Math.round(position)) <= tolerance + 1e-9) {
      position = Math.round(position);
    }

    const first = Math.ceil(position - tolerance);
    // A dot takes two samples, to stamp at all.
    const last = dot ? first + 1 : Math.floor(position + length * SAMPLES_PER_SECOND / trace.rate + tolerance);

    shift = Math.min(Math.max(shift, free - first), touched + MAX_GAP_SECONDS * SAMPLES_PER_SECOND - first);
    touched = last + shift;
    free = touched + 1 + PEN_UP_SAMPLES;
    trace.start = (position + shift) / SAMPLES_PER_SECOND;
    trace.end = trace.start + length / trace.rate;
  }
}

/** Whether Pen exported this file, with the movements of the pen in it. */
export function isPenSvg(text) {
  return String(text ?? "").includes("<pen:drawing");
}

/**
 * Rebuilds a drawing the playground can open from an SVG exported by this playground. The exported file holds
 * the pen traces and tool settings but no ink, so the drawing is a performance for the simulation to run again
 * (the SVG renderer can show it directly).
 */
export function drawingFromPenSvg(svgText, baseSettings = DEFAULT_SETTINGS) {
  const current = { ...DEFAULT_SETTINGS, ...baseSettings };
  const text = String(svgText ?? "");

  if (!isPenSvg(text)) {
    throw new Error("That file is not a pen SVG exported from this playground.");
  }

  const parsed = readPenSvg(text);
  const page = { width: parsed.width, height: parsed.height };

  if (!(page.width > 0) || !(page.height > 0)) {
    throw new Error("The SVG drawing has no page size.");
  }

  const toolsById = new Map();
  const traces = [];

  for (const values of parsed.tools) {
    if (typeof values.id === "string" && values.id !== "") {
      toolsById.set(values.id, toolFromValues(values, "", current));
    }
  }

  for (const trace of parsed.strokes) {
    const samples = trace.samples;

    if (!samples.x.length) {
      continue;
    }

    const rate = trace.rate > 0 ? trace.rate : parsed.rate > 0 ? parsed.rate : TRACE_RATE;
    // No later than a billion seconds: beyond that, numbers are too coarse to tell one sample from the next.
    const start = Number.isFinite(trace.start) && trace.start > 0 ? Math.min(trace.start, 1e9) : 0;

    let tool = toolsById.get(trace.tool);

    if (!tool) {
      tool = toolFromValues({}, trace.ink, current);
      toolsById.set(trace.tool || `trace-${traces.length}`, tool);
    } else if (!tool.inkColor && trace.ink) {
      tool.inkColor = trace.ink;
    }

    traces.push({ start, rate, samples, tool });
  }

  traces.sort((a, b) => a.start - b.start);
  spaceTraces(traces);

  // The timeline of switches: going back to an earlier pen is a switch like any other.
  const tools = [];

  for (const trace of traces) {
    if (tools.at(-1)?.tool !== trace.tool) {
      tools.push({ from: trace.start, tool: trace.tool });
    }
  }

  const lastEnd = traces.reduce((latest, trace) => Math.max(latest, trace.end), 0);
  const duration = Math.max(END_PAUSE, lastEnd + END_PAUSE);

  if (!(duration <= MAX_DURATION_SECONDS)) {
    throw new Error(`That drawing takes more than ${MAX_DURATION_SECONDS / 3600} hours to draw, too long to open`);
  }
  const count = Math.max(2, Math.ceil(duration * SAMPLES_PER_SECOND) + 1);
  const restX = page.width * 0.4;
  const restY = -page.height * 0.36;
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const height = new Float32Array(count);
  const pressure = new Float32Array(count);
  const turn = new Float32Array(count);

  x.fill(restX);
  y.fill(restY);
  height.fill(12);

  for (const trace of traces) {
    const sampleCount = trace.samples.x.length;
    const end = trace.end;
    const first = Math.max(0, Math.floor(trace.start * SAMPLES_PER_SECOND) - 1);
    const last = Math.min(count - 1, Math.ceil(end * SAMPLES_PER_SECOND) + 1);

    for (let index = first; index <= last; index += 1) {
      const time = index / SAMPLES_PER_SECOND;
      const position = (time - trace.start) * trace.rate;

      if (position < -0.001 || position > sampleCount - 1 + 0.001) {
        continue;
      }

      const sample = sampleTrace(trace.samples, Math.min(sampleCount - 1, Math.max(0, position)));

      x[index] = sample.x;
      y[index] = sample.y;
      height[index] = 0;
      pressure[index] = sample.pressure;
      turn[index] = sample.turn;
    }

    // A single-sample dot still needs two touching samples to stamp when replayed.
    if (sampleCount === 1) {
      const index = Math.min(count - 1, Math.max(0, Math.round(trace.start * SAMPLES_PER_SECOND)));
      const next = Math.min(count - 1, index + 1);

      x[index] = trace.samples.x[0];
      y[index] = trace.samples.y[0];
      height[index] = 0;
      pressure[index] = trace.samples.pressure[0];
      turn[index] = trace.samples.turn[0];

      if (height[next] !== 0) {
        x[next] = trace.samples.x[0];
        y[next] = trace.samples.y[0];
        height[next] = 0;
        pressure[next] = trace.samples.pressure[0];
        turn[next] = trace.samples.turn[0];
      }
    }
  }

  const performance = {
    x,
    y,
    height,
    pressure,
    turn,
    tools,
    duration: count / SAMPLES_PER_SECOND,
    highlightFrom: count / SAMPLES_PER_SECOND,
  };

  const { values: paperValues } = paperSettings(parsed.paper);
  const lastTool = traces.length > 0 ? traces.at(-1).tool : null;
  const settings = {
    ...DEFAULT_SETTINGS,
    ...baseSettings,
    ...paperValues,
    ...(lastTool ?? {}),
    content: "freehand",
    highlightWords: false,
    calligraphy: false,
    loop: false,
  };
  return {
    settings,
    seed: 1,
    time: performance.duration,
    view: { x: 0, y: 0 },
    tip: { x: restX, y: restY },
    // The strokes are in the performance, with their pressure and timing. Lines here would be planned after it, a second time.
    drawnLines: [],
    tool: null,
    lastTool,
    highlightedLast: false,
    recording: null,
    ink: null,
    page,
    performance,
    usePerformance: true,
  };
}
