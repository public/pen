/*
   The page side of the SVG compositor worker. The visible canvas is transferred once; after that the worker
   owns its pixels. Here the page sends only frame inputs (time, view, reached strokes and their state) and
   the pictures, decoded once and transferred as ImageBitmaps.

   The worker gets one frame at a time. The page can make them faster than it draws them, and in a queue the ink
   would fall further and further behind the pen, so only the newest one waits.
*/

/** Whether this canvas and browser can hand the SVG compositor's canvas to a worker. */
export function supportsCompositor(canvas, environment = globalThis) {
  return Boolean(
    canvas &&
    typeof canvas.transferControlToOffscreen === "function" &&
    typeof environment.Worker === "function" &&
    typeof environment.OffscreenCanvas === "function" &&
    typeof environment.createImageBitmap === "function"
  );
}

export class SvgCompositorClient {
  constructor(canvas, { createWorker } = {}) {
    this.worker = createWorker
      ? createWorker()
      : new Worker(new URL("./svg-compositor-worker.js", import.meta.url), { type: "module" });
    this.sent = 0;
    this.drawn = 0;
    this.posted = 0;
    this.waiting = null;
    this.worker.onmessage = ({ data }) => {
      if (data?.type === "drawn") {
        this.drawn = data.seq;
      } else if (data?.type === "error") {
        // that frame is lost, but the ones after it must go on
        this.drawn = this.posted;
      }

      if (this.drawn >= this.posted) {
        this.post();
      }
    };
    this.worker.onerror = (event) => {
      // The canvas has already been transferred, so there is no main-thread canvas to fall back to. Report it
      // clearly rather than silently freezing.
      console.error("SVG compositor worker failed:", event?.message ?? event);
    };

    const offscreen = canvas.transferControlToOffscreen();

    this.worker.postMessage({ type: "init", canvas: offscreen }, [offscreen]);
  }

  /** A mark's decoded pictures and the centreline the wet stage reads. */
  pictures({ id, picture, mark, lines, transmittance, whole, strokes, keep }) {
    // the frame that waits still shows the picture this one replaces
    this.post();
    this.worker.postMessage({ type: "pictures", id, picture, mark, lines, transmittance, whole, strokes, keep }, [whole, ...strokes]);
  }

  /** What a sharp stand-in for a picture is made from. */
  crisp(stroke) {
    this.worker.postMessage({ type: "crisp", ...stroke });
  }

  /** One frame's inputs. */
  frame(frame) {
    this.sent += 1;

    const message = { type: "frame", ...frame, seq: this.sent }, skipped = this.waiting;

    if (skipped && skipped.key === frame.key) {
      // what a skipped frame would have settled still has to be
      message.bakes = [...(skipped.bakes ?? []), ...(frame.bakes ?? [])];
      message.changed = skipped.changed;
    } else if (skipped) {
      // the view changed in between, and perhaps back again
      message.changed = true;
    }

    this.waiting = message;

    if (this.drawn >= this.posted) {
      this.post();
    }
  }

  /** Sends the frame that waits, if there is one. */
  post() {
    if (this.waiting) {
      this.posted = this.waiting.seq;
      this.worker.postMessage(this.waiting);
      this.waiting = null;
    }
  }

  reset() {
    this.waiting = null;
    this.worker.postMessage({ type: "reset" });
  }
}
