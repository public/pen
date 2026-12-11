import { clamp, hex, markPicture, markSvg, rgbOf, toSrgb, transmittance } from "./lite-svg.js";

/* Light ink: an ink renderer for pen strokes made of SVG filters, with no WebGL.

   Each mark is drawn once: its SVG (see lite-svg.js), at the frame's device-pixel size, goes through an
   <img> (a data: URL) into a canvas, which is kept. A stroke's reveal is that finished picture masked to
   the part of the stroke the pen has reached, with the newest ink still wet: deeper and even, as dye is
   before it soaks in. Every frame after the first is drawn at once. The picture is a data: image drawn into
   a canvas, so the canvas is not tainted. */

/**
 * Ink still wet, on a light surface, while a stroke is drawn in and settles: each point of the line's core is
 * deeper than it will dry by `extra` of its own density, which fades with the point's age (the time since the
 * pen passed it) over a drying time set by how fast the pen went there: the thin film a fast pen leaves
 * (faster than about 600 CSS px/s) dries within a few tenths of a second behind it, ink laid slower stays wet.
 * Ink that covers (dark surfaces) shows no change wet.
 */
const WET = { extra: .55, levels: 10 };

/** drying time, s, of ink laid at `speed` CSS px/s */
export const dryingTime = (speed) => speed <= 600 ? 15 : 2.5 * Math.exp(-(speed - 650) / 420);

/**
 * After the pen lifts, the wet ink stays for a moment, then dries over a few tenths of a second: the share of
 * wetness left at s seconds after the lift (measured the same way), and how long frames are asked for.
 */
export const SETTLE = { holds: .27, dry: .62, seconds: 1 };
export const afterLift = (s) => {
  const u = clamp((s - SETTLE.holds) / (SETTLE.dry - SETTLE.holds));

  return 1 - u * u * (3 - 2 * u);
};

/** the part of a stroke's centreline the pen has drawn by its local time, the last point interpolated */
export function drawnSoFar(points, local) {
  const out = [];

  for (const p of points) {
    if (p.t > local) {
      const a = out.at(-1);

      if (a) {
        const u = (local - a.t) / Math.max(p.t - a.t, 1e-6);

        out.push({ x: a.x + (p.x - a.x) * u, y: a.y + (p.y - a.y) * u, t: local, ...(p.w !== undefined && { w: p.w }), ...(p.speed !== undefined && { speed: p.speed }), ...(p.rel !== undefined && { rel: p.rel }) });
      }

      break;
    }

    out.push(p);
  }

  return out;
}

/** a canvas the size of another, kept on `entry` under `name`, and its context */
function spare(entry, name, of) {
  const kept = entry.scratch ??= {};
  let [canvas, context] = kept[name] ?? [];

  if (!canvas) {
    canvas = document.createElement("canvas");
    context = canvas.getContext("2d");
    kept[name] = [canvas, context];
  }

  if (canvas.width !== of.width || canvas.height !== of.height) {
    canvas.width = of.width;
    canvas.height = of.height;
  }

  return [canvas, context];
}

/* Making a mark's SVG off the main thread: the worker returns the same picture, and the page is free for
   frames while a long stroke's filters and paths are built. Tests and old browsers without Worker fall back
   to the plain function. */
let pictureWorker = null, pictureId = 0;
const pictureWaiters = new Map();

function workerPicture(mark) {
  if (typeof Worker === "undefined") {
    return Promise.resolve(markPicture(mark));
  }

  if (!pictureWorker) {
    try {
      pictureWorker = new Worker(new URL("./mark-worker.js", import.meta.url), { type: "module" });
      pictureWorker.onmessage = ({ data }) => {
        const waiter = pictureWaiters.get(data.id);

        if (!waiter) {
          return;
        }

        pictureWaiters.delete(data.id);
        data.error ? waiter.reject(new Error(data.error)) : waiter.resolve(data.picture);
      };
      pictureWorker.onerror = (event) => {
        for (const waiter of pictureWaiters.values()) {
          waiter.reject(new Error(event.message || "the SVG picture worker failed"));
        }

        pictureWaiters.clear();
        pictureWorker = null;
      };
    } catch {
      pictureWorker = null;
    }
  }

  if (!pictureWorker) {
    return Promise.resolve(markPicture(mark));
  }

  return new Promise((resolve, reject) => {
    const id = ++pictureId;

    pictureWaiters.set(id, { resolve, reject });
    pictureWorker.postMessage({ id, mark });
  });
}

/**
 * A light ink renderer: one per page is enough (each mark's picture is kept while the mark is shown).
 * @typedef {object} Entry
 * @property {HTMLCanvasElement | null} canvas
 * @property {HTMLCanvasElement[]} strokes
 * @property {Promise<HTMLCanvasElement>} ready
 * @property {[number, number, number] | null} transmittance
 * @property {object[]} lines
 * @property {number} ms
 */

/** A light ink renderer, keeping each mark's finished picture while the mark is shown. */
export function inkLite() {
  const cache = new WeakMap();

  function finished(mark) {
    const known = cache.get(mark);

    if (known) {
      return known;
    }

    const started = performance.now();
    const draw = (src) => {
      const image = new Image();
      // A blob URL hands the SVG straight to the image loader; a data URL first percent-encodes the whole
      // document on the main thread, which a long stroke's paths and filters make expensive.
      const url = typeof URL.createObjectURL === "function" && typeof Blob !== "undefined"
        ? URL.createObjectURL(new Blob([src], { type: "image/svg+xml" }))
        : "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src);

      image.src = url;

      return image.decode().then(() => {
        const canvas = document.createElement("canvas");

        canvas.width = Math.ceil(mark.width * mark.dpr);
        canvas.height = Math.ceil(mark.height * mark.dpr);
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);

        return canvas;
      }).finally(() => {
        if (url.startsWith("blob:")) {
          URL.revokeObjectURL(url);
        }
      });
    };
    const entry = {
      canvas: null,
      strokes: [],
      scratch: {},
      ms: 0,
      lines: [],
      transmittance: mark.theme === "dark" ? null : transmittance(rgbOf(mark.surface), rgbOf(mark.colour)),
      ready: workerPicture(mark).then(({ svg, lines, strokeSvgs }) => {
        entry.lines = lines;

        // the strokes' own pictures are only for a reveal: a finished mark needs the whole one alone
        const reveals = strokeSvgs.length > 1;

        return Promise.all([draw(svg), ...(reveals ? strokeSvgs.map(draw) : [])]).then(([canvas, ...own]) => {
          entry.canvas = canvas;
          entry.strokes = own;
          entry.ms = performance.now() - started;

          return canvas;
        });
      }),
    };

    entry.ready.catch(() => {
      if (cache.get(mark) === entry) {
        cache.delete(mark);
      }
    });
    cache.set(mark, entry);

    return entry;
  }

  /**
   * What the wet ink looks like at f.t, as the levels the wet stage would paint: equal levels mean an identical
   * frame. Null once the ink is dry and there is no wet stage at all.
   */
  function wetKeyOf(mark, frame, entry) {
    if (!entry.transmittance || frame.t >= mark.duration + SETTLE.dry) {
      return null;
    }

    const lifted = afterLift(frame.t - mark.duration);
    let key = "";

    // by this point the pen has finished every stroke of the mark, so every point counts
    mark.strokes.forEach((st, k) => {
      const local = frame.t - st.start;

      for (const p of entry.lines[k] ?? []) {
        const extra = WET.extra * p.rel * Math.exp(-(local - p.t) / dryingTime(p.speed)) * lifted;

        key += Math.round(extra / (WET.extra * 1.5) * WET.levels) + ",";
      }

      key += "|";
    });

    return key;
  }

  /** the finished picture masked to the part of each stroke the pen has reached by f.t, the newest ink wet */
  function reveal(mark, frame, picture, entry) {
    if (frame.t >= mark.duration) {
      // the pen has finished: the whole picture, with what is still wet settling on it. Once the wet levels
      // stop changing, the frame made for the last one is still exactly right: no redraw and no readback.
      const key = wetKeyOf(mark, frame, entry);

      if (key === null) {
        return picture;
      }

      if (key === entry.wetKey && entry.wetCanvas === frame.canvas) {
        return frame.canvas;
      }

      const { context } = frame;

      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, frame.canvas.width, frame.canvas.height);
      context.drawImage(picture, 0, 0, frame.canvas.width, frame.canvas.height);
      context.restore();

      wetStage(mark, frame, entry);
      entry.wetKey = key;
      entry.wetCanvas = frame.canvas;

      return frame.canvas;
    }

    const { context } = frame;

    if (entry.strokes.length) {
      // each stroke from its own picture, through its own mask, laid in stroke order: where a later stroke
      // starts on an earlier one, its ink shows only once its own pen gets there
      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, frame.canvas.width, frame.canvas.height);

      const [one, o] = spare(entry, "one", frame.canvas), [mask, m] = spare(entry, "mask", frame.canvas);

      mark.strokes.forEach((st, k) => {
        const pts = drawnSoFar(entry.lines[k]?.length ? entry.lines[k] : st.points, frame.t - st.start);

        if (!pts.length || !entry.strokes[k]) {
          return;
        }

        // the stroke's mask on a canvas of its own, applied as an image: a path that draws nothing (the
        // instant the pen lands) would not mask at all if stroked straight onto the picture
        m.setTransform(1, 0, 0, 1, 0, 0);
        m.clearRect(0, 0, mask.width, mask.height);
        m.setTransform(mark.dpr, 0, 0, mark.dpr, 0, 0);
        m.lineCap = "round";
        m.lineJoin = "round";
        m.strokeStyle = "#000";
        m.lineWidth = st.width * 1.08 + 2 / mark.dpr;
        m.beginPath();
        pts.forEach((p, i) => (i ? m.lineTo(p.x, p.y) : m.moveTo(p.x, p.y)));
        m.stroke();
        o.globalCompositeOperation = "source-over";
        o.clearRect(0, 0, one.width, one.height);
        o.drawImage(entry.strokes[k], 0, 0, one.width, one.height);
        o.globalCompositeOperation = "destination-in";
        o.drawImage(mask, 0, 0);
        context.drawImage(one, 0, 0);
      });
      context.restore();

      if (entry.transmittance) {
        wetStage(mark, frame, entry);
      }

      return frame.canvas;
    }

    // one mask for every stroke the pen has reached (masking stroke by stroke would erase the earlier ones)
    const [mask, m] = spare(entry, "mask", frame.canvas);

    m.setTransform(mark.dpr, 0, 0, mark.dpr, 0, 0);
    m.lineCap = "round";
    m.lineJoin = "round";
    m.strokeStyle = "#000";

    mark.strokes.forEach((st, k) => {
      // the filled-in centreline: samples can be far apart where the pen is fast, and straight lines between
      // them would cut off the curve's ink
      const pts = drawnSoFar(entry.lines[k]?.length ? entry.lines[k] : st.points, frame.t - st.start);

      if (!pts.length) {
        return;
      }

      // the line's own width and two device pixels: any wider, and where a stroke passes near its start the
      // finished end would show before the pen gets there
      m.lineWidth = st.width * 1.08 + 2 / mark.dpr;
      m.beginPath();
      pts.forEach((p, i) => (i ? m.lineTo(p.x, p.y) : m.moveTo(p.x, p.y)));
      m.stroke();
    });

    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, frame.canvas.width, frame.canvas.height);
    context.drawImage(picture, 0, 0, frame.canvas.width, frame.canvas.height);
    context.globalCompositeOperation = "destination-in";
    context.drawImage(mask, 0, 0);
    context.restore();

    if (entry.transmittance) {
      wetStage(mark, frame, entry);
    }

    return frame.canvas;
  }

  /** The wet ink over a reveal frame: runs of the line drawn so far at one wetness each, multiplied into the frame's colour as more of the same dye. */
  function wetStage(mark, frame, entry) {
    // after the lift the ink is dry by SETTLE.dry; past it there is no wet layer to make at all
    if (frame.t >= mark.duration + SETTLE.dry) {
      return;
    }

    const T = entry.transmittance;
    // the wet ink as its own layer: empty where dry, painted opaque where wet (later runs cover earlier ones,
    // so nothing is laid twice), then multiplied in once
    const [layer, w] = spare(entry, "wet", frame.canvas);
    let wet = false;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;

    w.setTransform(1, 0, 0, 1, 0, 0);
    w.globalCompositeOperation = "source-over";
    w.clearRect(0, 0, layer.width, layer.height);
    w.setTransform(mark.dpr, 0, 0, mark.dpr, 0, 0);
    w.lineCap = "round";
    w.lineJoin = "round";

    mark.strokes.forEach((st, k) => {
      const local = frame.t - st.start, pts = [];

      for (const p of entry.lines[k] ?? []) {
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
      const lifted = afterLift(frame.t - mark.duration);
      const extra = pts.map((p) => WET.extra * p.rel * Math.exp(-(local - p.t) / dryingTime(p.speed)) * lifted);
      const level = extra.map((x) => Math.round(x / (WET.extra * 1.5) * WET.levels));

      for (let a = 0; a < pts.length;) {
        let b = a;

        while (b < pts.length - 1 && level[b + 1] === level[a]) {
          b++;
        }

        const x = level[a] / WET.levels * WET.extra * 1.5;

        if (x > .01) {
          wet = true;
          w.strokeStyle = hex(T.map((t) => toSrgb(t ** x)));
          // wet ink is deepest in the line's core, where the film is thickest; its edges are thin film already
          w.lineWidth = Math.max(...pts.slice(a, b + 1).map((p) => p.w)) * .7;

          const reach = w.lineWidth * .5;

          for (let i = a; i <= Math.min(b + 1, pts.length - 1); i++) {
            left = Math.min(left, pts[i].x - reach);
            right = Math.max(right, pts[i].x + reach);
            top = Math.min(top, pts[i].y - reach);
            bottom = Math.max(bottom, pts[i].y + reach);
          }

          w.beginPath();
          w.moveTo(pts[a].x, pts[a].y);

          for (let i = a + 1; i <= Math.min(b + 1, pts.length - 1); i++) {
            w.lineTo(pts[i].x, pts[i].y);
          }

          if (b === a) {
            w.lineTo(pts[a].x + .01, pts[a].y);
          }

          w.stroke();
        }

        a = b + 1;
      }
    });

    if (!wet) {
      return;
    }

    // multiply the colour where the layer is wet, leaving every pixel's opacity as it is (canvas compositing
    // cannot: it would change the edges' opacity or tint them). Any wet coverage counts in full, as it did
    // before; blending by the wet layer's antialiased alpha made its edges visibly lighter.
    const { context } = frame, scale = mark.dpr;
    const x = Math.max(0, Math.floor(left * scale) - 2), y = Math.max(0, Math.floor(top * scale) - 2);
    const width = Math.min(frame.canvas.width, Math.ceil(right * scale) + 2) - x;
    const height = Math.min(frame.canvas.height, Math.ceil(bottom * scale) + 2) - y;

    if (width <= 0 || height <= 0) {
      return;
    }

    const image = context.getImageData(x, y, width, height), px = image.data, wl = w.getImageData(x, y, width, height).data;

    for (let i = 0; i < px.length; i += 4) {
      if (!wl[i + 3] || !px[i + 3]) {
        continue;
      }

      px[i] = px[i] * wl[i] / 255;
      px[i + 1] = px[i + 1] * wl[i + 1] / 255;
      px[i + 2] = px[i + 2] * wl[i + 2] / 255;
    }

    context.putImageData(image, x, y);
  }

  return {
    timeout: 3000,
    settle: SETTLE.seconds,
    frame(mark, frame) {
      const entry = finished(mark);
      const whole = Boolean(frame.final);

      if (entry.canvas) {
        return whole ? entry.canvas : reveal(mark, frame, entry.canvas, entry);
      }

      // an aborted frame answers nothing usable
      return entry.ready.then((canvas) => (frame.signal?.aborted ? null : whole ? canvas : reveal(mark, frame, canvas, entry)));
    },
    release(mark) {
      cache.delete(mark);
    },
    timings(mark) {
      const entry = cache.get(mark);

      return entry?.canvas ? { ms: entry.ms } : null;
    },
    svgOf: (mark) => markSvg(mark),
  };
}
