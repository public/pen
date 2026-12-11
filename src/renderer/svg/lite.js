import { drawnSoFar, dryingTime, afterLift, SETTLE } from "./ink-drying.js";
import { reveal } from "./ink-render.js";
import { markPicture, markSvg, rgbOf, transmittance } from "./lite-svg.js";

export { drawnSoFar, dryingTime, SETTLE, afterLift };

/* Light ink: an ink renderer for pen strokes made of SVG filters, with no WebGL.

   Each mark is drawn once: its SVG (see lite-svg.js), at the frame's device-pixel size, goes through an
   <img> (a data: URL) into a canvas, which is kept. A stroke's reveal is that finished picture masked to
   the part of the stroke the pen has reached, with the newest ink still wet: deeper and even, as dye is
   before it soaks in. Every frame after the first is drawn at once. The picture is a data: image drawn into
   a canvas, so the canvas is not tainted. */

/* Making a mark's SVG off the main thread: the worker returns the same picture, and the page is free for
   frames while a long stroke's filters and paths are built. Tests and old browsers without Worker fall back
   to the plain function. */
let pictureWorker = null, pictureId = 0;
const pictureWaiters = new Map();

export function markPictureInWorker(mark) {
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
      ready: markPictureInWorker(mark).then(({ svg, lines, strokeSvgs }) => {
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
