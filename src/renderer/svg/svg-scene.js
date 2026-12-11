import { inkLite, SETTLE } from "./lite.js";
import { createPenRecorder, markFromPenStroke, planPenStrokes } from "./pen-mark.js";

/*
   The playground's SVG backend: it draws the same pen-down strokes as the WebGL renderer, at the same times,
   but with light ink's SVG and canvas picture instead of the simulation. Planned writing comes from the same
   performance the hand plays; freehand and calligraphy are recorded as they are drawn. The sheet's clock moves
   with the playground's, so a stroke is revealed only once its pen gets there.
*/

/** The strokes whose pen has landed by `time`: only these are revealed, in the order they were drawn. */
export function strokesReached(strokes, time) {
  return strokes.filter((stroke) => time >= stroke.start);
}

/** A scratch canvas for one stroke's reveal, and a place to put the picture before it goes on the sheet. */
function createSurface(width, height) {
  const canvas = document.createElement("canvas");

  canvas.width = width;
  canvas.height = height;

  return { canvas, context: canvas.getContext("2d") };
}

export class SvgScene {
  constructor(canvas, onReady) {
    this.canvas = canvas;
    this.onReady = onReady;
    this.context = canvas.getContext("2d");
    this.ink = inkLite();
    this.recorder = createPenRecorder();
    this.planned = [];
    this.clock = 0;
    this.marks = new WeakMap();
    this.scratches = new WeakMap();
    this.ready = new WeakSet();
    this.surfaceKey = "";
  }

  /** The planned writing, then the lines drawn by hand. */
  get strokes() {
    return [...this.planned, ...this.recorder.strokes];
  }

  /** The sheet's clock, in the performance's seconds. */
  get time() {
    return this.clock;
  }

  /** Replaces the planned strokes with the ones in a performance (text, examples, highlighter sweeps). */
  setPlanned(performance, settings) {
    this.planned = planPenStrokes(performance, settings);
  }

  /** Records one live pen-down segment, in the sheet's millimetres. */
  penDown(from, to, seconds, pressure, settings, medium, turn = 0) {
    this.recorder.penDown(from, to, seconds, pressure, settings, medium, turn);
  }

  /** Moves the sheet's clock on, and lets the pen recorder finish a stroke the pen has left. */
  advance(seconds) {
    this.clock += seconds;
    this.recorder.advance(seconds);
  }

  reset() {
    this.clock = 0;
    this.planned = [];
    this.recorder.reset();
    this.marks = new WeakMap();
    this.scratches = new WeakMap();
    this.ready = new WeakSet();
  }

  /** True while a stroke is being drawn, or its ink is still settling. */
  get isAnimating() {
    let latest = 0;

    for (const stroke of this.strokes) {
      latest = Math.max(latest, stroke.start + stroke.duration + SETTLE.seconds);
    }

    return this.clock < latest;
  }

  /** The paper, and every stroke the pen has reached, at the sheet's clock. */
  draw({ page, view, width, height, dpr, settings, seed = 0 }) {
    const { canvas, context } = this;
    const key = [page.width, page.height, width, height, dpr, view.x, view.y, view.zoom, settings.surface, settings.paperColor].join("|");

    if (key !== this.surfaceKey) {
      this.surfaceKey = key;
      this.marks = new WeakMap();
      this.scratches = new WeakMap();
      this.ready = new WeakSet();

      // pictures kept for the old view would put the ink in the wrong place
      for (const stroke of this.strokes) {
        stroke.readyMark = null;
        stroke.warming = null;
      }
    }

    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);

    if (settings.surface !== "web") {
      context.fillStyle = settings.paperColor;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }

    const environment = { page, view, width, height, dpr, seed };

    for (const stroke of strokesReached(this.strokes, this.clock)) {
      const mark = this.markFor(stroke, environment);

      if (!mark) {
        continue;
      }

      const drawn = this.pictureFor(stroke, mark, environment);

      if (!drawn) {
        continue;
      }

      // a highlighter's dye goes over what is already there, so the words under it still show
      const origin = drawn.mark.origin ?? { x: 0, y: 0 };
      const scale = drawn.mark.dpr;

      context.globalCompositeOperation = stroke.kind === "band" ? "multiply" : "source-over";
      context.drawImage(drawn.picture, Math.round(origin.x * scale), Math.round(origin.y * scale));
    }

    context.globalCompositeOperation = "source-over";
  }

  /** A canvas the size of one mark's cropped picture, kept for its reveal frames. */
  scratchFor(mark) {
    let scratch = this.scratches.get(mark);

    if (!scratch) {
      scratch = createSurface(Math.ceil(mark.width * mark.dpr), Math.ceil(mark.height * mark.dpr));
      this.scratches.set(mark, scratch);
    }

    return scratch;
  }

  /** One stroke as a light-ink mark for the view shown now. */
  markFor(stroke, environment) {
    const known = this.marks.get(stroke);
    const version = stroke.version ?? 0;

    if (known && known.version === version) {
      return known.mark;
    }

    const mark = markFromPenStroke(stroke, environment);
    const entry = { version, mark };

    this.marks.set(stroke, entry);

    return mark;
  }

  /**
   * The stroke's picture at the sheet's clock: the whole picture once the pen has finished and the ink has
   * settled, else the finished picture masked to the part drawn so far. Null until the picture is ready;
   * warming it calls onReady, so the playground draws again.
   */
  pictureFor(stroke, mark, environment) {
    let local = this.clock - stroke.start;

    if (!this.ready.has(mark)) {
      this.warm(stroke, mark, environment);

      // while a growing stroke's new picture is being made, its last one still shows
      if (stroke.readyMark && stroke.readyMark !== mark) {
        mark = stroke.readyMark;
        this.warm(stroke, mark, environment);
        local = this.clock - stroke.start;
      } else {
        return null;
      }
    }

    stroke.readyMark = mark;

    const scratch = this.scratchFor(mark);
    const frame = {
      t: Math.min(local, mark.duration + SETTLE.seconds),
      final: local >= mark.duration + SETTLE.seconds,
      canvas: scratch.canvas,
      context: scratch.context,
      signal: new AbortController().signal,
    };

    const picture = this.ink.frame(mark, frame);

    if (picture && typeof picture.then === "function") {
      picture.then((ready) => {
        if (ready) {
          this.onReady();
        }
      });

      return null;
    }

    return { picture, mark };
  }

  warm(stroke, mark, environment) {
    if (this.ready.has(mark) || stroke.warming === mark) {
      return;
    }

    stroke.warming = mark;

    const scratch = this.scratchFor(mark);
    const frame = {
      t: mark.duration + SETTLE.seconds,
      final: true,
      canvas: scratch.canvas,
      context: scratch.context,
      signal: new AbortController().signal,
    };
    const picture = this.ink.frame(mark, frame);

    if (picture && typeof picture.then === "function") {
      picture.then(() => {
        this.ready.add(mark);

        if (stroke.warming === mark) {
          stroke.warming = null;
        }

        this.onReady();
      }, () => {
        if (stroke.warming === mark) {
          stroke.warming = null;
        }
      });
    } else {
      this.ready.add(mark);
      stroke.warming = null;
    }
  }
}
