import test from "node:test";
import assert from "node:assert/strict";

import { SAMPLES_PER_SECOND, createTremor } from "../src/hand/pen-motion.js";
import { DEFAULT_PARAMETERS } from "../src/presets/default-parameters.js";
import { TRACE_SAMPLE_RATE, decodeSamples, describePaper, encodeSamples, exportPenSvg, readPenSvg, reduceSamples, strokesFromPerformance } from "../src/export/pen-svg.js";

/* The SVG export and its reader are pure functions over a performance: no browser, no canvas, no DOM. */

const PAGE = { width: 100, height: 50 };
const settings = (changes = {}) => ({ ...DEFAULT_PARAMETERS, ...changes });

/** A performance from lists of touching [x, y, pressure, turn] samples, each stroke after some time in the air. */
function performanceOf(runs, rest = 10) {
  const x = [];
  const y = [];
  const height = [];
  const pressure = [];
  const turn = [];

  for (const points of runs) {
    for (let index = 0; index < rest; index += 1) {
      x.push(x.at(-1) ?? 0);
      y.push(y.at(-1) ?? 0);
      height.push(10);
      pressure.push(0);
      turn.push(0);
    }

    for (const [px, py, p = 0.5, t = 0] of points) {
      x.push(px);
      y.push(py);
      height.push(0);
      pressure.push(p);
      turn.push(t);
    }
  }

  return {
    x: Float32Array.from(x),
    y: Float32Array.from(y),
    height: Float32Array.from(height),
    pressure: Float32Array.from(pressure),
    turn: Float32Array.from(turn),
    tools: [],
    duration: x.length / SAMPLES_PER_SECOND,
  };
}

function exported(performance, changes = {}) {
  const choice = settings(changes);

  return exportPenSvg({ strokes: strokesFromPerformance(performance, choice), page: PAGE, paper: describePaper(choice) });
}

test("a drawing exports and reads back at the trace rate within the rounding", () => {
  const performance = performanceOf([
    [
      [-7.25, 3.1, 0.2, -4],
      [-7.1, 3.16, 0.55, -3.5],
      [-6.9, 3.21, 0.8, -2],
      [-6.5, 3.2, 0.95, 0],
      [-6.1, 3.1, 0.7, 1.5],
    ],
    [
      [2.333, -1.111, 0.44, 12.34],
      [2.5, -1.2, 0.5, 12.4],
      [3, -1.5, 0.62, 12.5],
    ],
  ]);
  const text = exported(performance);
  const read = readPenSvg(text);
  const original = strokesFromPerformance(performance, settings());

  assert.equal(read.strokes.length, original.length);
  assert.equal(read.paper.preset, "Cream office");
  assert.equal(read.paper.colour, DEFAULT_PARAMETERS.paperColor);
  assert.equal(read.width, PAGE.width);
  assert.equal(read.height, PAGE.height);
  assert.equal(read.rate, TRACE_SAMPLE_RATE);

  for (const [index, trace] of read.strokes.entries()) {
    const source = original[index];
    const reduced = reduceSamples(source.samples, source.rate);

    assert.equal(trace.start, source.start);
    assert.equal(trace.rate, TRACE_SAMPLE_RATE);
    assert.equal(trace.ink, source.ink);
    assert.equal(trace.samples.x.length, reduced.x.length);

    for (let sample = 0; sample < trace.samples.x.length; sample += 1) {
      assert.ok(Math.abs(trace.samples.x[sample] - reduced.x[sample]) <= 0.005 + 1e-9);
      assert.ok(Math.abs(trace.samples.y[sample] - reduced.y[sample]) <= 0.005 + 1e-9);
      assert.ok(Math.abs(trace.samples.pressure[sample] - reduced.pressure[sample]) <= 1 / 510 + 1e-9);
      assert.ok(Math.abs(trace.samples.turn[sample] - reduced.turn[sample]) <= 0.05 + 1e-9);
    }
  }
});

test("traces are stored at the stated rate, and read back at it", () => {
  const points = [];

  for (let index = 0; index < 201; index += 1) {
    points.push([index * 0.03, Math.sin(index / 17) * 2]);
  }

  const text = exported(performanceOf([points]));
  const read = readPenSvg(text);
  const trace = read.strokes[0];

  assert.equal(read.rate, TRACE_SAMPLE_RATE);
  assert.equal(trace.rate, TRACE_SAMPLE_RATE);
  assert.equal(trace.samples.x.length, Math.ceil(200 / (SAMPLES_PER_SECOND / TRACE_SAMPLE_RATE)) + 1);
  assert.match(text, new RegExp(`<pen:trace[^>]*rate="${TRACE_SAMPLE_RATE}"`));
});

test("a recorded stroke's reduced trace interpolates back within 0.02 mm", () => {
  // A pen path as a tablet would record it at 500 Hz: a slow curve, a faster sweep, and the hand's 8 Hz tremor.
  const tremor = createTremor(23);
  const points = [];

  for (let index = 0; index <= SAMPLES_PER_SECOND; index += 1) {
    const time = index / SAMPLES_PER_SECOND;
    const shake = tremor(time, 0.05);

    points.push([
      Math.sin(time * Math.PI * 1.6) * 7 + time * 5 + shake.x,
      Math.cos(time * Math.PI * 2.2) * 3 + Math.sin(time * Math.PI * 0.7) * 1.5 + shake.y,
      0.5 + Math.sin(time * 6) * 0.2,
      12 + Math.sin(time * 2) * 3,
    ]);
  }

  const performance = performanceOf([points]);
  const trace = readPenSvg(exported(performance)).strokes[0];
  const source = strokesFromPerformance(performance, settings())[0];
  let worst = 0;

  assert.equal(trace.rate, TRACE_SAMPLE_RATE);

  for (let sample = 0; sample < source.samples.x.length; sample += 1) {
    const time = source.start + sample / source.rate;
    const place = (time - trace.start) * trace.rate;
    const index = Math.min(trace.samples.x.length - 2, Math.max(0, Math.floor(place)));
    const share = Math.min(1, Math.max(0, place - index));
    const x = trace.samples.x[index] + (trace.samples.x[index + 1] - trace.samples.x[index]) * share;
    const y = trace.samples.y[index] + (trace.samples.y[index + 1] - trace.samples.y[index]) * share;

    worst = Math.max(worst, Math.hypot(x - source.samples.x[sample], y - source.samples.y[sample]));
  }

  assert.ok(worst < 0.02, `the interpolated trace strays ${worst} mm from the recorded stroke`);
});

test("the trace text is a delta encoding, and smaller than plain rounded numbers", () => {
  const samples = { x: [1, 1.05, 1.1], y: [-2, -2.03, -2.06], pressure: [0.5, 0.5, 0.75], turn: [10, 10.2, 9.8] };
  const encoded = encodeSamples(samples);

  // hundredths of a millimetre, 1/255 pressure, tenths of a degree; each sample from the one before
  assert.equal(encoded, "100,-200,128,100;5,-3,0,2;5,-3,63,-4");
  assert.deepEqual(decodeSamples(encoded), {
    x: [1, 1.05, 1.1],
    y: [-2, -2.03, -2.06],
    pressure: [128 / 255, 128 / 255, 191 / 255],
    turn: [10, 10.2, 9.8],
  });

  const many = { x: [], y: [], pressure: [], turn: [] };

  for (let index = 0; index < 120; index += 1) {
    many.x.push(20 + Math.sin(index / 9) * 3 + index * 0.02);
    many.y.push(-4 + Math.cos(index / 7) * 1.5 + index * 0.01);
    many.pressure.push(0.45 + Math.sin(index / 11) * 0.2);
    many.turn.push(12 + Math.cos(index / 13) * 2);
  }

  const plain = many.x.map((_, index) => `${many.x[index].toFixed(2)},${many.y[index].toFixed(2)},${many.pressure[index].toFixed(3)},${many.turn[index].toFixed(1)}`).join(";");
  const packed = encodeSamples(many);

  assert.ok(packed.length < plain.length * 0.8, `${packed.length} is not well under ${plain.length}`);
  assert.doesNotMatch(packed, /\./, "the trace holds integer deltas, not plain decimals");
});

test("the default SVG shows finished, filled strokes without animation", () => {
  const performance = performanceOf([
    [
      [0, 0, 0.5],
      [1, 0, 0.6],
      [2, 0, 0.7],
    ],
  ]);
  const text = exported(performance);
  const style = text.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "";
  const group = text.match(/<g id="ink-fountain-pen-1d429c"[^>]*>/)?.[0] ?? "";
  const outline = text.match(/<path id="s1"[^>]*>/)?.[0] ?? "";

  assert.match(group, /fill="#1d429c"/);
  assert.match(outline, /mask="url\(#mask-s1\)"/);
  assert.doesNotMatch(outline, /fill="none"/);
  assert.doesNotMatch(style.replace(/@keyframes[^}]*\{[\s\S]*?\}\}/g, ""), /opacity\s*:\s*0(?![.\d])/);
  // The base rule has no dash offset, so a viewer that ignores the keyframes shows the whole line.
  const baseRule = style.match(/\.pen-reveal-s1\{([^}]*)\}/)?.[1] ?? "";

  assert.match(baseRule, /stroke-dasharray:/);
  assert.doesNotMatch(baseRule, /stroke-dashoffset/);
});

test("a stroke shorter than its reveal width is hidden until its start, and shown without animation", () => {
  // A dot: the pen lands and lifts at one point, so the centreline has no length to dash.
  const text = exported(performanceOf([[[1, 1, 0.5]]]));
  const style = text.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "";
  const baseRule = style.match(/\.pen-reveal-s1\{([^}]*)\}/)?.[1] ?? "";
  const keyframes = style.match(/@keyframes reveal-s1\{([^\n]*)\}/)?.[1] ?? "";

  assert.match(keyframes, /from\{opacity:0\}/, "the animated stroke waits invisible");
  assert.match(keyframes, /to\{opacity:1\}/, "the stroke appears when the pen makes it");
  assert.doesNotMatch(baseRule, /stroke-dasharray:/, "a dot has no dash to hide it");
  assert.doesNotMatch(baseRule, /opacity\s*:\s*0(?![.\d])/, "the base style still shows the dot");
});

test("reduced motion turns the reveal animation off", () => {
  const text = exported(performanceOf([[[0, 0], [1, 0]]]));
  const style = text.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "";

  assert.match(style, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(style, /@media \(prefers-reduced-motion: reduce\)\{\.pen-reveal\{animation:none!important\}\}/);
});

test("keyframe stops follow the stroke's time-to-distance, so a slowing pen lingers near the end", () => {
  const points = [[0, 0]];

  // Ten quick millimetres, then ten slow tenths of a millimetre: the same time, very different distance.
  for (let index = 1; index <= 10; index += 1) {
    points.push([index, 0]);
  }

  for (let index = 1; index <= 10; index += 1) {
    points.push([10 + index * 0.1, 0]);
  }

  const text = exported(performanceOf([points]));
  const style = text.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "";
  const block = style.match(/@keyframes reveal-s1\{([\s\S]*?)\n\.pen-reveal-s1\{/)?.[1] ?? "";
  const stops = [...block.matchAll(/(from|to|[\d.]+%)\{stroke-dashoffset:([\d.]+)\}/g)].map(([, place, offset]) => ({
    percent: place === "from" ? 0 : place === "to" ? 100 : Number(place.replace("%", "")),
    offset: Number(offset),
  }));
  const at = (percent) => stops.find((stop) => Math.abs(stop.percent - percent) < 1e-6)?.offset;

  assert.ok(at(0) > 10, "the line starts hidden");
  assert.equal(at(100), 0);
  const firstQuarter = at(0) - at(25);
  const lastQuarter = at(75) - at(100);

  assert.ok(firstQuarter > lastQuarter * 5, `${firstQuarter} should dwarf ${lastQuarter}`);
});
