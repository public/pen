import test from "node:test";
import assert from "node:assert/strict";

import { SAMPLES_PER_SECOND, createTremor } from "../src/hand/pen-motion.js";
import { DEFAULT_PARAMETERS } from "../src/presets/default-parameters.js";
import { TRACE_SAMPLE_RATE, decodeSamples, describePaper, encodeSamples, exportPenSvg, readPenSvg, reduceSamples, strokesFromPerformance } from "../src/export/pen-svg.js";
import { drawingFromPenSvg } from "../src/playground/svg-import.js";
import { PENS, inkColourOf } from "../src/simulation/pens.js";
import { findFootprint } from "../src/simulation/pen-contact.js";
import { PointerResampler } from "../src/hand/pointer-resampling.js";
import { SpringyPen } from "../src/playground/springy-pen.js";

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

/** The declarations a selector gets in the style block, merged in document order. */
function rulesFor(style, selector) {
  const declarations = {};

  for (const [, body] of style.matchAll(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`, "g"))) {
    for (const declaration of body.split(";")) {
      const [property, value] = declaration.split(":");

      if (property?.trim() && value !== undefined) {
        declarations[property.trim()] = value.trim();
      }
    }
  }

  return declarations;
}

/**
 * What a stroke's reveal mask computes to at `time`, read from the exported style as a browser would: the
 * `.pen-reveal` and `.pen-reveal-<id>` rules, then the animation's keyframes with fill-mode `both`, so the
 * first frame holds through the delay. A property a keyframe leaves out keeps the value last named for it.
 */
function revealStateAt(style, id, time) {
  const rule = { ...rulesFor(style, ".pen-reveal"), ...rulesFor(style, `.pen-reveal-${id}`) };
  const animation = (rule.animation ?? "").split(/\s+/);
  const seconds = animation.filter((token) => /^[\d.]+s$/.test(token)).map((token) => Number(token.slice(0, -1)));
  const duration = seconds[0] ?? 0;
  const delay = seconds[1] ?? 0;
  const held = animation.includes("both") || animation.includes("backwards");
  const progress = duration > 0 ? (held ? Math.min(100, Math.max(0, ((time - delay) / duration) * 100)) : ((time - delay) / duration) * 100) : time < delay ? 0 : 100;
  const block = style.match(new RegExp(`@keyframes ${animation[0]}\\{([\\s\\S]*?)\\n\\.`))?.[1] ?? "";
  const frames = [...block.matchAll(/(from|to|[\d.]+%)\{([^}]*)\}/g)].map(([, place, body]) => ({
    percent: place === "from" ? 0 : place === "to" ? 100 : Number(place.slice(0, -1)),
    declarations: Object.fromEntries(body.split(";").map((declaration) => declaration.split(":").map((part) => part.trim()))),
  }));

  function animated(property, fallback) {
    const track = frames.filter((frame) => property in frame.declarations);

    if (track.length === 0) {
      return fallback;
    }

    if (progress <= track[0].percent) {
      return Number(track[0].declarations[property]);
    }

    for (let index = 1; index < track.length; index += 1) {
      if (progress <= track[index].percent) {
        const before = track[index - 1];
        const after = track[index];
        const share = (progress - before.percent) / (after.percent - before.percent || 1);
        const from = Number(before.declarations[property]);
        const to = Number(after.declarations[property]);

        return from + (to - from) * share;
      }
    }

    return Number(track.at(-1).declarations[property]);
  }

  return {
    opacity: animated("opacity", rule.opacity === undefined ? 1 : Number(rule.opacity)),
    dashOffset: animated("stroke-dashoffset", Number(rule["stroke-dashoffset"] ?? 0)),
    dashArray: Number(rule["stroke-dasharray"] ?? 0),
    lineCap: rule["stroke-linecap"],
    duration,
    delay,
    held,
  };
}

/** The corners of the first stroke's swept outline. */
function outlineOf(svg) {
  const data = svg.match(/<path id="s1"[^>]*? d="M([^"]+)Z"/)[1];

  return data.split("ZM").map((ring) => ring.split("L").map((pair) => pair.split(" ").map(Number)));
}

/** Whether the non-zero fill that SVG uses paints the point. */
function isPainted(rings, [x, y]) {
  let winding = 0;

  for (const corners of rings) {
    for (let index = 0; index < corners.length; index += 1) {
      const [ax, ay] = corners[index];
      const [bx, by] = corners[(index + 1) % corners.length];
      const side = (bx - ax) * (y - ay) - (x - ax) * (by - ay);

      if (ay <= y && by > y && side > 0) {
        winding += 1;
      } else if (ay > y && by <= y && side < 0) {
        winding -= 1;
      }
    }
  }

  return winding !== 0;
}

/** The pen as the playground hands it out: its crayon is much wider than the default nib. */
const nibOf = (pen) => (pen === "crayon" ? { pen, nibWidth: 3 } : { pen });

/** Places on the line, and most of the way to either side of it, that the exported outline leaves bare. */
function bareSpots(pen, points) {
  const choice = nibOf(pen);
  const rings = outlineOf(exported(performanceOf([points]), choice));
  const half = findFootprint(PENS[pen], settings(choice), 0.5, 0).across * 0.85;

  return points.slice(1).flatMap(([x, y], index) => {
    const [fromX, fromY] = points[index];
    const length = Math.hypot(x - fromX, y - fromY) || 1;

    return [-half, 0, half]
      .map((across) => [x - ((y - fromY) / length) * across, y + ((x - fromX) / length) * across])
      .filter((spot) => !isPainted(rings, spot));
  });
}

/**
 * Where the spring pen goes for a pointer that draws a wave at `speed` mm/s, holds still for 0.3 s at x = 20 and
 * lifts at x = `lift`. It steps back up to a millimetre or so where the pointer waits.
 */
function heldLine(speed, lift) {
  const at = (x) => ({ x, y: 10 + 3 * Math.sin(x / 4) });
  const resampler = new PointerResampler({ spacing: 0.3 });
  const pen = new SpringyPen(at(0));
  const points = [];
  const record = () => points.push([pen.x, pen.y]);
  const follow = (samples) => samples.forEach((sample) => pen.follow(sample));
  let x = 0;
  let held = 0;

  resampler.start(at(0));

  while (x < lift || (lift === 20 && held < 0.3)) {
    for (let move = 0; move < 2; move += 1) {
      if (x >= 20 && held < 0.3) {
        held += 1 / 120;
      } else if (x < lift) {
        x = Math.min(x + speed / 120, held < 0.3 ? 20 : lift);
        follow(resampler.push(at(x)));
      }
    }

    pen.move(1 / 60, record);
  }

  follow(resampler.finish());
  pen.finish(record);

  return points;
}

for (const pen of ["crayon", "pencil"]) {
  test(`the ${pen}'s outline has no holes where the spring pen stepped back`, () => {
    const points = [];

    // Every 1.2 mm the hand waits: the pen slows, creeps 0.025 mm back over 20 samples, and goes on.
    for (let stop = 10; stop < 30; stop += 1.2) {
      const slowing = Array.from({ length: 20 }, (_, index) => stop + 1.2 * Math.sin(((index + 1) / 20) * (Math.PI / 2)));
      const back = Array.from({ length: 20 }, (_, index) => stop + 1.2 - 0.025 * Math.sin(((index + 1) / 20) * (Math.PI / 2)));

      points.push(...[...slowing, ...back].map((x) => [x, 10 + Math.sin(x / 3)]));
    }

    assert.deepEqual(bareSpots(pen, points), []);
  });

  test(`the ${pen}'s outline has no holes where a hand held still and then moved on or let go`, () => {
    for (const speed of [45, 60, 80, 100]) {
      for (const lift of [20, 40]) {
        assert.deepEqual(bareSpots(pen, heldLine(speed, lift)), [], `at ${speed} mm/s, lifting at ${lift} mm`);
      }
    }
  });

  test(`the ${pen}'s outline has no holes where the pen stepped back off its line`, () => {
    const points = [];

    // A stop every 4 mm: the pen loops back half a millimetre, straying to one side, and goes on.
    for (let stop = 10; stop < 30; stop += 4) {
      for (let way = 0.1; way <= 4.001; way += 0.1) {
        points.push([stop + way, 10 + Math.sin((stop + way) / 3)]);
      }

      for (let index = 1; index <= 60; index += 1) {
        const turn = (index / 60) * Math.PI;
        const x = stop + 4 - 0.5 * Math.sin(turn);

        points.push([x, 10 + Math.sin(x / 3) + 0.1 * (1 - Math.cos(turn))]);
      }
    }

    assert.deepEqual(bareSpots(pen, points), []);
  });

  test(`the ${pen}'s outline covers both ways of a line that turns back on itself`, () => {
    const out = Array.from({ length: 101 }, (_, index) => [10 + index * 0.1, 10]);
    const home = Array.from({ length: 100 }, (_, index) => [19.9 - index * 0.1, 10]);
    const tip = Math.max(...outlineOf(exported(performanceOf([[...out, ...home]]), nibOf(pen))).flat().map(([x]) => x));

    assert.deepEqual(bareSpots(pen, [...out, ...home]), []);
    assert.ok(tip > 20 && tip <= 20 + findFootprint(PENS[pen], settings(nibOf(pen)), 0.5, 0).across + 0.01, `the tip ends at ${tip}`);
  });

  test(`the ${pen}'s outline puts no ink where the pen never went`, () => {
    // A small horseshoe, retraced to where it began, and then on downwards: nothing may bridge its arms.
    const bend = Array.from({ length: 101 }, (_, index) => [20 - 0.8 * Math.cos((Math.PI * index) / 100), 20 - 0.8 * Math.sin((Math.PI * index) / 100)]);
    const down = Array.from({ length: 100 }, (_, index) => [19.2, 20 + (index + 1) * 0.03]);
    const rings = outlineOf(exported(performanceOf([[...bend, ...bend.toReversed(), ...down]]), { pen }));

    assert.equal(isPainted(rings, [20, 20]), false);
  });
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

test("a long stroke's mask is fully hidden before its start, not only its dash", () => {
  // Two long strokes: while the first is drawn the second has not begun, so anything its mask shows during
  // that wait — the round cap of a zero-length dash — would be a dot of ink where the pen has not arrived.
  const first = [];

  for (let index = 0; index < 200; index += 1) {
    first.push([index * 0.02, 0, 0.5]);
  }

  const second = [];

  for (let index = 0; index < 100; index += 1) {
    second.push([0, -3 + index * 0.02, 0.5]);
  }

  const text = exported(performanceOf([first, second]));
  const style = text.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "";
  const trace = readPenSvg(text).strokes.find((entry) => entry.id === "s2");

  assert.ok(trace, "the later stroke was exported");

  const waiting = revealStateAt(style, "s2", trace.start / 2);

  assert.equal(waiting.lineCap, "round", "the reveal draws with a round cap, which shows a dot for a zero dash");
  assert.ok(waiting.dashArray > 0 && waiting.dashOffset >= waiting.dashArray, "the dash is fully offset, so only a cap could show");
  assert.equal(waiting.opacity, 0, "the mask holds nothing during the wait");

  // Every moment before the pen lands: the mask must be empty, however the dash is offset then.
  for (let step = 0; step < 20; step += 1) {
    const time = (trace.start * step) / 20;
    const state = revealStateAt(style, "s2", time);

    assert.equal(state.opacity, 0, `the mask shows at ${time}s, before the stroke begins at ${trace.start}s`);
  }

  // And once it is drawn the whole mask is there, so the finished drawing shows every stroke.
  const drawn = revealStateAt(style, "s2", trace.start + waiting.duration);

  assert.equal(drawn.opacity, 1, "the drawn stroke's mask is opaque");
  assert.equal(drawn.dashOffset, 0, "the drawn stroke's dash covers its whole centreline");
  assert.ok(waiting.held, "the animation holds its first frame through the delay");

  // No stroke of the drawing may show before its start, short or long, pen or highlighter.
  for (const entry of readPenSvg(text).strokes) {
    const state = revealStateAt(style, entry.id, entry.start - 1e-6);

    assert.equal(state.opacity, 0, `${entry.id} shows before its start at ${entry.start}s`);
  }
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
  const stops = [...block.matchAll(/(from|to|[\d.]+%)\{stroke-dashoffset:([\d.]+)[;}]/g)].map(([, place, offset]) => ({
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

const line = (y) => Array.from({ length: 20 }, (_, index) => [index - 10, y]);

/** Strokes drawn one after another, each with the tool given for it. */
function exportedWith(tools) {
  const performance = performanceOf(tools.map((_, run) => line(run * 5)));

  performance.tools = tools.map((tool, run) => ({ from: (run * 30) / SAMPLES_PER_SECOND, tool }));

  return exported(performance);
}

const countOf = (svg, pattern) => [...svg.matchAll(pattern)].length;
const NO_PICTURE = ["embossing-tool", "smudge", "water", "blow", "eraser"];

for (const pen of NO_PICTURE) {
  const tool = { pen, inkColor: "#123456" };

  test(`a drawing made only with the ${pen} has no picture, but keeps its trace`, () => {
    const svg = exportedWith([tool]);

    assert.doesNotMatch(svg, /class="ink-|<path|<mask|@keyframes|pen-reveal-/);
    assert.equal(countOf(svg, /<pen:tool /g), 1);
    assert.equal(countOf(svg, /<pen:trace /g), 1);
  });
}

for (const pen of ["pencil", "coloured-pencil", "crayon"]) {
  test(`a ${pen} line is drawn in its own colour`, () => {
    const tool = { pen, inkColor: "#123456" };
    const svg = exportedWith([tool]);
    const colour = inkColourOf(PENS[pen], settings(tool));

    assert.match(svg, new RegExp(`<g id="ink-${pen}-[^"]*" class="ink-pen" fill="${colour}">`));
    assert.match(svg, /<path id="s1"/);
  });
}

test("a mixed drawing shows only the lines there are to see", () => {
  const tools = ["fountain-pen", ...NO_PICTURE, "crayon"].map((pen) => ({ pen, inkColor: "#aa0000" }));
  const svg = exportedWith(tools);

  assert.deepEqual([...svg.matchAll(/<path id="(s\d+)"/g)].map(([, id]) => id).sort(), ["s1", `s${tools.length}`]);
  assert.equal(countOf(svg, /<g id="ink-/g), 2);
  assert.equal(countOf(svg, /<pen:trace /g), tools.length);

  // Every mask, group and style belongs to a line that is there.
  for (const [, id] of svg.matchAll(/(?:url\(#mask-|id="mask-|pen-reveal-|@keyframes reveal-)(s\d+)/g)) {
    assert.ok(id === "s1" || id === `s${tools.length}`, id);
  }
});

test("a pen run dry draws nothing, though it shares its ink's group with strokes that did", () => {
  const wet = { pen: "fountain-pen", inkColor: "#aa0000" };
  const svg = exportedWith([wet, { ...wet, flow: 0 }]);

  assert.equal(countOf(svg, /<path id="/g), 1);
  assert.doesNotMatch(svg, /reveal-s2|mask-s2/);
  assert.equal(countOf(svg, /<pen:trace /g), 2);
});

test("opening an exported drawing keeps the embossing", () => {
  const drawing = drawingFromPenSvg(exportedWith([{ pen: "fountain-pen", inkColor: "#aa0000" }, { pen: "embossing-tool" }]));

  assert.deepEqual(drawing.performance.tools.map(({ tool }) => tool.pen), ["fountain-pen", "embossing-tool"]);
  assert.equal(strokesFromPerformance(drawing.performance).length, 2);
});
