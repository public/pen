import { drawnSoFar, dryingTime, afterLift, maskWidth, sweptMask, WET } from "./ink-drying.js";
import { hex, markPicture, rgbOf, toSrgb, transmittance } from "./lite-svg.js";

/*
   Light ink's frames as SVG, with no canvas: the 'svg' output of inkLite (lite.js). The mark's picture is an
   <image> of its own SVG (a data: URL), masked by paths along the drawn-so-far centreline; the wet ink is a
   darker copy of what is shown, masked to the wet runs. A still mark is its picture's SVG as it is.
   Each mark keeps one <svg> element, changed in place every frame.

   Also the plain line drawn under forced colours, for both outputs.
*/

const NS = "http://www.w3.org/2000/svg";
const n3 = (x) => (Math.round(x * 1000) / 1000).toString();

/** a polyline as path data; empty for fewer than two points (as on a canvas, a lone moveTo draws nothing) */
const pathOf = (pts) => pts.length < 2 ? "" : pts.map((p, i) => `${i ? "L" : "M"}${n3(p.x)} ${n3(p.y)}`).join("");

let svgIds = 0;

/**
 * Forced colours: a plain line in the system colour, with no texture; a band becomes a thin line under its
 * text. Each stroke's line, and its width.
 * @param {import("./lite-svg.js").InkMark} mark
 */
function plainLines(mark) {
  const nib = (Math.max(...mark.strokes.map((s) => s.width)) + Math.min(...mark.strokes.map((s) => s.min))) / 2;
  const under = mark.kind === "band";

  return mark.strokes.filter((st) => st.points.length).map((st) => ({
    width: under ? 1.5 : Math.max(nib, .3 * 96 / 25.4),
    pts: st.points.map((p) => ({ x: p.x, y: under ? st.box.y + st.box.height - 1 : p.y })),
  }));
}

/** forced colours, on a canvas */
export function plainOnCanvas(mark, context) {
  context.strokeStyle = mark.colour;
  context.lineCap = "round";
  context.lineJoin = "round";

  for (const { width, pts } of plainLines(mark)) {
    context.lineWidth = width;
    context.beginPath();
    pts.forEach((p, i) => (i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y)));
    context.stroke();
  }
}

/** forced colours, as SVG */
export function plainSvg(mark) {
  const paths = plainLines(mark).map(({ width, pts }) => {
    const d = pathOf(pts);

    return d ? `<path d="${d}" stroke-width="${n3(width)}"/>` : "";
  }).join("");

  return `<svg xmlns="${NS}" width="${n3(mark.width)}" height="${n3(mark.height)}" viewBox="0 0 ${n3(mark.width)} ${n3(mark.height)}" overflow="hidden">`
    + `<g fill="none" stroke="${mark.colour}" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>`;
}

/**
 * The wet ink at time t: runs of the line drawn so far at one wetness each, in drawing order (later runs
 * cover earlier ones). Empty when nothing is wet.
 */
function wetRuns(mark, lines, t, T) {
  const out = [];

  mark.strokes.forEach((st, k) => {
    const local = t - st.start, pts = [];

    for (const p of lines[k] ?? []) {
      if (p.t > local) {
        const a = pts.at(-1);

        if (a) {
          const u = (local - a.t) / Math.max(p.t - a.t, 1e-6);

          pts.push({ ...p, x: a.x + (p.x - a.x) * u, y: a.y + (p.y - a.y) * u, t: local });
        }

        break;
      }

      pts.push(p);
    }

    if (!pts.length) {
      return;
    }

    // each point deeper by WET.extra of its own density, fading with its age over its drying time, and all of
    // it drying once the pen has lifted
    const lifted = afterLift(t - mark.duration);
    const extra = pts.map((p) => WET.extra * p.rel * Math.exp(-(local - p.t) / dryingTime(p.speed)) * lifted);
    const level = extra.map((x) => Math.round(x / (WET.extra * 1.5) * WET.levels));

    for (let a = 0; a < pts.length;) {
      let b = a;

      while (b < pts.length - 1 && level[b + 1] === level[a]) {
        b++;
      }

      const x = level[a] / WET.levels * WET.extra * 1.5;

      if (x > .01) {
        const line = [pts[a]];

        for (let i = a + 1; i <= Math.min(b + 1, pts.length - 1); i++) {
          line.push(pts[i]);
        }

        if (b === a) {
          line.push({ ...pts[a], x: pts[a].x + .01 });
        }

        // wet ink is deepest in the line's core, where the film is thickest; its edges are thin film already
        out.push({ colour: hex(T.map((c) => toSrgb(c ** x))), width: pts.slice(a, b + 1).reduce((most, p) => Math.max(most, p.w), 0) * .7, pts: line });
      }

      a = b + 1;
    }
  });

  return out;
}

/**
 * What is shown, deeper where the ink is wet, at the opacity it had: a copy for dry and one for each wetness, its colour
 * multiplied by more of the same dye, each through a mask of its share of every pixel, added up (plus-lighter).
 *
 * The shares come from one picture of the wet runs, each in the grey of its wetness's place in the list, later runs
 * covering earlier ones: a pixel's grey is then the mix of the runs that share it, as the canvas's wet layer has it,
 * and any touch counts in full, as in the canvas's multiply. Each mask picks its place out of that grey, and between
 * two places the two masks add up to one, so no pixel is left to neither.
 *
 * Where the canvas's wet layer covers 8/255 of a pixel or more, this is to be no more than about 24 levels of
 * luminance lighter than the canvas output (measured in Chromium only).
 */
function wetStage(id, mark, shown, runs) {
  // dry, then the wetnesses from the least to the most
  const colours = ["#ffffff", ...new Set(runs.map((r) => r.colour))].sort((a, b) => depth(a) - depth(b));
  const region = `x="0" y="0" width="${n3(mark.width)}" height="${n3(mark.height)}"`;
  const filter = (name, body) => `<filter id="${id}${name}" filterUnits="userSpaceOnUse" ${region} color-interpolation-filters="sRGB">${body}</filter>`;
  // Dry is black, and every wetness is in the upper half: where runs cover next to nothing of a pixel, its grey is
  // rounded to white or so, and it stays wet
  const wettest = colours.length - 1;
  const greyOf = (j) => hex([1, 1, 1].map(() => (wettest + j) / (2 * wettest)));
  // which place has the grey at each of the table's steps, from black to white
  const places = Array.from({ length: 2 * wettest + 1 }, (_, k) => (k ? Math.max(1, k - wettest) : 0));
  const wet = runs.map((run) => `<path d="${pathOf(run.pts)}" stroke="${greyOf(colours.indexOf(run.colour))}" stroke-width="${n3(run.width)}"/>`).join("");
  const any = `0 ${"1 ".repeat(255).trim()}`;
  let masks = "", copies = "";

  colours.forEach((colour, j) => {
    const [r, g, b] = rgbOf(colour);
    const own = places.map((place) => (place === j ? 1 : 0)).join(" ");

    // any pixel touched, at its full grey; black where none is; then this place's share of that grey
    masks += filter(`k${j}`, `<feComponentTransfer result="touched"><feFuncA type="discrete" tableValues="${any}"/></feComponentTransfer><feFlood flood-color="#000" result="dry"/><feMerge><feMergeNode in="dry"/><feMergeNode in="touched"/></feMerge><feComponentTransfer><feFuncR type="table" tableValues="${own}"/><feFuncG type="table" tableValues="${own}"/><feFuncB type="table" tableValues="${own}"/></feComponentTransfer>`)
      + `<mask id="${id}w${j}" maskUnits="userSpaceOnUse" ${region}><use href="#${id}wet" filter="url(#${id}k${j})"/></mask>`
      + filter(`d${j}`, `<feColorMatrix type="matrix" values="${n3(r)} 0 0 0 0 0 ${n3(g)} 0 0 0 0 0 ${n3(b)} 0 0 0 0 0 1 0"/>`);
    copies += `<use href="#${id}rev" filter="url(#${id}d${j})" mask="url(#${id}w${j})" data-adds=""/>`;
  });

  return `<defs><g id="${id}rev">${shown}</g><g id="${id}wet" fill="none" stroke-linecap="round" stroke-linejoin="round">${wet}</g></defs>${masks}<g data-apart="">${copies}</g>`;
}

/** how much a wetness's colour takes away, to put them in order */
const depth = (colour) => 3 - rgbOf(colour).reduce((sum, c) => sum + c, 0);

/**
 * The mark's pictures as SVG images, made once: the whole picture, and each stroke's own for a reveal of
 * more than one stroke, each an <image> of its own SVG (a data: URL), so the browser draws its filters as
 * an image rather than as part of the frame. A still mark (see inkLite's `still`) is its picture's SVG.
 */
export function svgEntry(mark, still = false) {
  const started = performance.now();
  const { svg, lines, strokeSvgs } = markPicture(mark);
  const entry = {
    el: null, frame: null, markup: null, id: `ink-${++svgIds}-`, strokes: 0, done: false, ms: 0, lines, ready: Promise.resolve(),
    transmittance: mark.theme === "dark" ? null : transmittance(rgbOf(mark.surface), rgbOf(mark.colour)),
  };

  if (still) {
    entry.markup = svg;
    entry.done = true;
    entry.ms = performance.now() - started;

    return entry;
  }

  const reveals = !mark.reducedMotion && strokeSvgs.length > 1;
  const urls = [svg, ...(reveals ? strokeSvgs : [])].map((src) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src));
  const el = document.createElementNS(NS, "svg");

  for (const [k, v] of Object.entries({ width: n3(mark.width), height: n3(mark.height), viewBox: `0 0 ${n3(mark.width)} ${n3(mark.height)}`, overflow: "hidden" })) {
    el.setAttribute(k, v);
  }

  const defs = document.createElementNS(NS, "defs");
  urls.forEach((url, k) => {
    const image = document.createElementNS(NS, "image");

    for (const [a, v] of Object.entries({ id: `${entry.id}p${k}`, href: url, width: n3(mark.width), height: n3(mark.height), preserveAspectRatio: "none" })) {
      image.setAttribute(a, v);
    }

    defs.append(image);
  });

  const frame = document.createElementNS(NS, "g");

  el.append(defs, frame);
  entry.el = el;
  entry.frame = frame;
  entry.strokes = urls.length - 1;
  // the pictures are decoded before the first frame is answered
  entry.ready = Promise.all(urls.map((url) => {
    const image = new Image();

    image.src = url;

    return image.decode();
  })).then(() => {
    entry.done = true;
    entry.ms = performance.now() - started;
  });

  return entry;
}

/**
 * The frame at f.t as SVG: the finished picture, or the picture masked to the part of each stroke the pen
 * has reached, with a darker copy over the ink still wet.
 */
export function svgFrame(mark, frame, entry) {
  if (entry.markup) {
    return entry.markup;
  }

  const id = entry.id, W = n3(mark.width), H = n3(mark.height);
  const region = `maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"`;
  const line = (d, width, colour = "#fff") => d ? `<path d="${d}" stroke="${colour}" stroke-width="${n3(width)}"/>` : "";
  const pen = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
  // the part of a stroke the pen has reached: the shape of its nib wherever it has been, or a line for a round pen
  const reached = (st, k) => {
    const local = frame.t - st.start, swept = sweptMask(entry, mark, k, local);

    return swept
      ? `<path d="${swept.settled}${swept.newest}" fill="#fff"/>`
      : line(pathOf(drawnSoFar(entry.lines[k]?.length ? entry.lines[k] : st.points, local)), maskWidth(st.width, mark.dpr));
  };
  let body;

  if (frame.final || mark.reducedMotion) {
    body = `<use href="#${id}p0"/>`;
  } else {
    let shown;

    if (frame.t >= mark.duration) {
      shown = `<use href="#${id}p0"/>`;
    } else if (entry.strokes) {
      // each stroke from its own picture, through its own mask, laid in stroke order: where a later stroke
      // starts on an earlier one, its ink shows only once its own pen gets there
      shown = mark.strokes.map((st, k) => {
        const shape = reached(st, k);

        return shape && k < entry.strokes
          ? `<mask id="${id}r${k}" ${region}><g ${pen}>${shape}</g></mask><use href="#${id}p${k + 1}" mask="url(#${id}r${k})"/>`
          : "";
      }).join("");
    } else {
      // one mask for every stroke the pen has reached
      const paths = mark.strokes.map(reached).join("");

      shown = `<mask id="${id}r" ${region}><g ${pen}>${paths}</g></mask><use href="#${id}p0" mask="url(#${id}r)"/>`;
    }

    const runs = entry.transmittance ? wetRuns(mark, entry.lines, frame.t, entry.transmittance) : [];

    body = runs.length ? wetStage(id, mark, shown, runs) : `<g>${shown}</g>`;
  }

  entry.frame.innerHTML = body;
  // the blending is set through the CSSOM: a page whose CSP refuses inline styles refuses style attributes
  entry.frame.querySelectorAll("[data-adds]").forEach((copy) => { copy.style.mixBlendMode = "plus-lighter"; });
  entry.frame.querySelectorAll("[data-apart]").forEach((group) => { group.style.isolation = "isolate"; });

  return entry.el;
}
