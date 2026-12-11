import { inkLite, SETTLE } from "./lite.js";
import { createPenRecorder, findPixelsPerMillimetre, markFromPenStroke, planPenStrokes } from "./pen-mark.js";

/*
   The playground's SVG backend: it draws the same pen-down strokes as the WebGL renderer, at the same times,
   but with light ink's SVG and canvas picture instead of the simulation. Planned writing comes from the same
   performance the hand plays; freehand and calligraphy are recorded as they are drawn. The sheet's clock moves
   with the playground's, so a stroke is revealed only once its pen gets there.
*/

/** A live stroke is rebuilt after a pan this large, rather than sliding its antialiased picture; small moves translate. */
const PAN_REBUILD_PIXELS = 40;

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
    this.settled = null;
    this.settledView = null;
    this.baked = new WeakSet();
    this.buildQueue = [];
    this.building = false;
    this.buildsLeft = 1;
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
    this.settled = null;
    this.settledView = null;
    this.baked = new WeakSet();
    this.buildQueue = [];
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
    // A picture depends on the zoom, but not on where the view is panned to: its origin does, and that is
    // cheap to move. Leaving x and y out of the key keeps following the pen from rebuilding every picture.
    // The eased zoom only ever approaches its goal, so its last digits must not keep changing the key.
    const key = [page.width, page.height, width, height, dpr, view.zoom.toFixed(6), settings.surface, settings.paperColor].join("|");

    if (key !== this.surfaceKey) {
      this.surfaceKey = key;
      this.marks = new WeakMap();
      this.scratches = new WeakMap();
      this.ready = new WeakSet();
      this.settled = null;
      this.settledView = null;
      this.baked = new WeakSet();
      this.buildQueue = [];

      // pictures kept for the old view would put the ink in the wrong place
      for (const stroke of this.strokes) {
        stroke.readyMark = null;
        stroke.warming = null;
      }
    }

    // Build at most one new picture this frame: a long wait makes many strokes' pictures at once, and the
    // sheet fills in over the next few frames instead.
    this.buildsLeft = 1;

    const environment = { page, view, width, height, dpr, seed };
    const reached = strokesReached(this.strokes, this.clock);
    const pixelsPerMillimetre = findPixelsPerMillimetre(page.width, width, view.zoom);

    // Bake the run of finished, dry strokes into one layer, in order. Later frames draw that layer once
    // instead of every stroke again, and the pictures are not even asked for.
    for (const stroke of reached) {
      if (this.baked.has(stroke)) {
        continue;
      }

      const mark = this.markFor(stroke, environment);

      if (!mark || this.clock < stroke.start + stroke.duration + SETTLE.seconds) {
        break;
      }

      const drawn = this.pictureFor(stroke, mark, environment);

      if (!drawn) {
        break;
      }

      const moved = this.settledView
        ? { x: (view.x - this.settledView.x) * pixelsPerMillimetre, y: (this.settledView.y - view.y) * pixelsPerMillimetre }
        : { x: 0, y: 0 };

      // Leave a stroke that does not fit completely inside the settled canvas in the frame layer: the
      // settled layer is clipped to its canvas, so baking a partly off-screen picture would lose the part
      // that a later pan brings into view. Keep the order too: no later stroke is baked past this one.
      if (!this.bake(drawn, stroke, settings, moved, view)) {
        break;
      }

      this.baked.add(stroke);
    }

    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);

    if (settings.surface !== "web") {
      context.fillStyle = settings.paperColor;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }

    if (this.settled) {
      // the settled layer is kept where it was made; a pan only moves it
      context.drawImage(this.settled, (this.settledView.x - view.x) * pixelsPerMillimetre, (view.y - this.settledView.y) * pixelsPerMillimetre);
    }

    for (const stroke of reached) {
      if (this.baked.has(stroke)) {
        continue;
      }

      const mark = this.markFor(stroke, environment);

      if (!mark) {
        continue;
      }

      const drawn = this.pictureFor(stroke, mark, environment);

      if (!drawn) {
        continue;
      }

      this.place(context, drawn, stroke);
    }

    // start a queued picture even if no new stroke asked for one this frame
    this.startBuild();
    context.globalCompositeOperation = "source-over";
  }

  /** Put a picture on a canvas, with the highlighter's dye going over what is already there. */
  place(context, drawn, stroke, moved = { x: 0, y: 0 }) {
    const origin = drawn.mark.origin ?? { x: 0, y: 0 };
    const scale = drawn.mark.dpr;

    context.globalCompositeOperation = stroke.kind === "band" ? "multiply" : "source-over";
    context.drawImage(drawn.picture, Math.round(origin.x * scale + moved.x * scale), Math.round(origin.y * scale + moved.y * scale));
  }

  /**
   * Add one finished, dry stroke to the settled layer, at the view that layer was made for. Returns false,
   * without baking, when the picture would have to be clipped by the settled canvas.
   */
  bake(drawn, stroke, settings, moved, view) {
    const origin = drawn.mark.origin ?? { x: 0, y: 0 };
    const scale = drawn.mark.dpr;
    const x = Math.round(origin.x * scale + moved.x * scale), y = Math.round(origin.y * scale + moved.y * scale);
    const width = drawn.picture.width, height = drawn.picture.height;

    if (x < 0 || y < 0 || x + width > this.canvas.width || y + height > this.canvas.height) {
      return false;
    }

    if (!this.settled) {
      this.settled = document.createElement("canvas");
      this.settled.width = this.canvas.width;
      this.settled.height = this.canvas.height;
      this.settledView = { x: view.x, y: view.y };

      if (settings.surface !== "web") {
        const context = this.settled.getContext("2d");

        context.fillStyle = settings.paperColor;
        context.fillRect(0, 0, this.settled.width, this.settled.height);
      }
    }

    const context = this.settled.getContext("2d");

    this.place(context, drawn, stroke, moved);
    context.globalCompositeOperation = "source-over";

    return true;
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
      if (!known.mark) {
        return null;
      }

      const pixelsPerMillimetre = findPixelsPerMillimetre(environment.page.width, environment.width, environment.view.zoom);

      // A baked stroke is in the settled layer, which is moved as a whole. A live stroke is rebuilt after a
      // large pan instead: reusing its picture can move an antialiased edge by less than a pixel but change
      // which side of a filter threshold a sample falls on. Small moves only translate, so following the
      // pen does not rebuild pictures every frame.
      const dry = this.clock >= stroke.start + stroke.duration + SETTLE.seconds;
      const moved = Math.hypot(known.view.x - environment.view.x, known.view.y - environment.view.y) * pixelsPerMillimetre;
      if (!this.baked.has(stroke) && !dry && moved > PAN_REBUILD_PIXELS) {
        // Keep the old picture in its new place while the rebuilt one is being made.
        known.mark.origin.x += (known.view.x - environment.view.x) * pixelsPerMillimetre;
        known.mark.origin.y += (environment.view.y - known.view.y) * pixelsPerMillimetre;

        const mark = markFromPenStroke(stroke, environment);
        const entry = { version, mark, view: { x: environment.view.x, y: environment.view.y } };

        this.marks.set(stroke, entry);

        return mark;
      }

      // the same picture, moved by the pan since it was made
      known.mark.origin.x += (known.view.x - environment.view.x) * pixelsPerMillimetre;
      known.mark.origin.y += (environment.view.y - known.view.y) * pixelsPerMillimetre;
      known.view = { x: environment.view.x, y: environment.view.y };

      return known.mark;
    }

    const mark = markFromPenStroke(stroke, environment);
    const entry = { version, mark, view: { x: environment.view.x, y: environment.view.y } };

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

    // Queue every reached stroke that still needs a picture. `startBuild` starts at most one per frame while
    // frames keep coming; once they stop, each finished build starts the next one itself.
    stroke.warming = mark;
    this.buildQueue.push({ stroke, mark });
    this.startBuild();
  }

  /**
   * Start the next queued picture in a task of its own. A frame gets one start; a finished build gets the
   * next one even if no frame follows, so a reached stroke can never be left waiting for a redraw that never
   * comes. Each completed build also asks for a redraw, which bakes the newly ready strokes.
   */
  startBuild(chained = false) {
    while (!this.building && this.buildQueue.length) {
      if (!chained && this.buildsLeft <= 0) {
        return;
      }

      const { stroke, mark } = this.buildQueue.shift();

      if (this.ready.has(mark) || stroke.warming !== mark) {
        continue;
      }

      if (!chained) {
        this.buildsLeft -= 1;
      }

      this.building = true;

      const scratch = this.scratchFor(mark);
      const frame = {
        t: mark.duration + SETTLE.seconds,
        final: true,
        canvas: scratch.canvas,
        context: scratch.context,
        signal: new AbortController().signal,
      };

      // Build in a task of its own, after this frame: one big picture cannot then make a long task out of a
      // frame's drawing and motion graphs as well. A new view or sheet drops the work before it starts.
      setTimeout(() => {
        const done = () => {
          this.building = false;
          this.startBuild(true);
          this.onReady();
        };

        if (stroke.warming !== mark) {
          done();
          return;
        }

        const picture = this.ink.frame(mark, frame);

        if (picture && typeof picture.then === "function") {
          picture.then(() => {
            this.ready.add(mark);

            if (stroke.warming === mark) {
              stroke.warming = null;
            }

            done();
          }, () => {
            if (stroke.warming === mark) {
              stroke.warming = null;
            }

            done();
          });
        } else {
          this.ready.add(mark);
          stroke.warming = null;
          done();
        }
      }, 0);

      return;
    }
  }
}
