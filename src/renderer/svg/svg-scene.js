import { inkLite, SETTLE } from "./lite.js";
import { rgbOf, transmittance } from "./lite-svg.js";
import { markBitmaps } from "./bitmap-pictures.js";
import { SvgCompositorClient, supportsCompositor } from "./svg-compositor-client.js";
import { coversView, createPenRecorder, findPixelsPerMillimetre, markFromPenStroke, pageToPixels, planPenStrokes } from "./pen-mark.js";
import { scaleTip } from "./swept-nib.js";

/*
   The playground's SVG backend: it draws the same pen-down strokes as the WebGL renderer, at the same times,
   but with light ink's SVG and canvas picture instead of the simulation. Planned writing comes from the same
   performance the hand plays; freehand and calligraphy are recorded as they are drawn. The sheet's clock moves
   with the playground's, so a stroke is revealed only once its pen gets there.
*/

/** A live stroke is rebuilt after a pan this large, rather than sliding its antialiased picture; small moves translate. */
const PAN_REBUILD_PIXELS = 40;

/** A view that moves faster than this many of its widths a second would leave a picture of what is seen behind before it is made. */
const TOO_FAST = .2;

/** How many pictures are made at once for the worker. Most of that is waiting for the browser, which does several side by side. */
const BUILDS_AT_ONCE = 3;

/** An old picture shown this much larger than it was made looks blurred, and gets sharp edges until the new one is there. */
const BLURRED = 1.1;

/** After a picture of a line that is still being drawn, the next one waits as long as it took, up to this many ms. */
const LONGEST_REST_MS = 150;

/** How far the plain new ink goes back over the end of the picture, in line widths, to hide the ink that pools there. */
const TAIL_OVERLAP = 1.5;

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
    // The canvas is handed over on the first draw, after the page has sized it for this view. Once transferred
    // there is no way back, so browsers without the full set keep today's path.
    this.workerCapable = supportsCompositor(canvas);
    this.compositor = null;
    this.context = this.workerCapable ? null : canvas.getContext("2d");
    this.strokeIds = new WeakMap();
    this.nextStrokeId = 1;
    this.usualSpeeds = new WeakMap();
    this.nextPicture = 1;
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
    this.building = 0;
    this.buildsLeft = 1;
    this.surfaceKey = "";
    this.stableKey = "";
    this.refineTimer = 0;
    this.generation = 0;
    this.rebuildQueue = [];
    this.rebuilding = false;
    this.rebuildTimer = 0;
    this.standIn = null;
    this.shown = null;
    this.environment = null;
  }

  /** The planned writing, then the lines drawn by hand, including the one still under the pen. */
  get strokes() {
    return [...this.planned, ...this.recorder.strokes, ...(this.recorder.current ? [this.recorder.current] : [])];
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

  /** Moves the sheet's clock to a time in the drawing, as when a saved drawing is opened. */
  seek(seconds) {
    const latest = this.strokes.reduce((last, stroke) => Math.max(last, stroke.start + stroke.duration + SETTLE.seconds), 0);

    this.clock = Number.isFinite(seconds) ? Math.max(0, seconds) : latest;
    // the lines drawn by hand are timed by the recorder, which has to tell the same time
    this.recorder.seek(this.clock);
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
    clearTimeout(this.refineTimer);
    clearTimeout(this.rebuildTimer);
    clearTimeout(this.restTimer);
    this.refineTimer = 0;
    this.rebuildTimer = 0;
    this.surfaceKey = "";
    this.stableKey = "";
    this.generation += 1;
    this.rebuildQueue = [];
    this.rebuilding = false;
    this.standIn = null;
    this.shown = null;
    this.environment = null;
    this.compositor?.reset();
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
  draw(input) {
    if (!this.compositor && this.workerCapable) {
      try {
        this.compositor = new SvgCompositorClient(this.canvas);
      } catch {
        // The transfer did not happen; keep today's main-thread path on this canvas.
        this.workerCapable = false;
        this.context = this.canvas.getContext("2d");
      }
    }

    if (this.compositor) {
      this.drawInWorker(input);
      return;
    }

    const { page, view, width, height, dpr, settings, seed = 0 } = input;
    const { canvas, context } = this;
    // A picture depends on the zoom, but not on where the view is panned to: its origin does, and that is
    // cheap to move. Leaving x and y out of the key keeps following the pen from rebuilding every picture.
    // The eased zoom only ever approaches its goal, so its last digits must not keep changing the key.
    const key = [page.width, page.height, width, height, dpr, view.zoom.toFixed(6), settings.surface, settings.paperColor].join("|");

    if (key !== this.surfaceKey) {
      const old = this.shown;
      const sameCanvas = old && old.width === width && old.height === height && old.dpr === dpr;

      this.surfaceKey = key;
      this.generation += 1;
      clearTimeout(this.rebuildTimer);
      this.rebuildTimer = 0;
      this.rebuilding = false;
      this.rebuildQueue = [];

      // Keep the old pictures as stand-ins while a new view settles. The whole last frame is kept as one
      // picture for a zoom: drawing a hundred old marks scaled every frame costs more than drawing one
      // picture, and the sharp ones are built once the view stops. The settled layer is tied to one scale
      // and view, so it is dropped; its strokes fall back to their own pictures until they can bake again.
      if (sameCanvas && this.surfaceKey !== "") {
        this.keepStandIn(old);
      } else {
        this.standIn = null;
        this.stableKey = key;
      }

      this.settled = null;
      this.settledView = null;
      this.baked = new WeakSet();
      this.buildQueue = [];

      for (const stroke of this.strokes) {
        stroke.warming = null;
        stroke.rebuilding = false;
      }

      this.refineAfterSettling();
    }

    // Build at most one new picture this frame: a long wait makes many strokes' pictures at once, and the
    // sheet fills in over the next few frames instead.
    this.buildsLeft = 1;

    const environment = { page, view, width, height, dpr, seed };

    this.environment = environment;

    const reached = strokesReached(this.strokes, this.clock);
    const pixelsPerMillimetre = findPixelsPerMillimetre(page.width, width, view.zoom);

    if (this.standIn && this.stableKey !== this.surfaceKey) {
      // A zoom in progress: the last finished frame, scaled to the new view, stands in for the settled ink.
      // A stroke still being written or drying is drawn over it, so the writing goes on during the zoom
      // instead of freezing and jumping ahead when the view settles.
      context.setTransform(1, 0, 0, 1, 0, 0);
      this.placeStandIn(context, settings);

      for (const stroke of reached) {
        if (this.clock >= stroke.start + stroke.duration + SETTLE.seconds) {
          continue;
        }

        const mark = this.markFor(stroke, environment);

        if (!mark) {
          continue;
        }

        const drawn = this.pictureFor(stroke, mark, environment);

        if (drawn) {
          this.place(context, drawn, stroke, undefined, drawn.from ? this.targetOf(drawn.from, environment) : null);
        }
      }

      this.shown = { view: { ...view }, width, height, dpr, key, page, pixelsPerMillimetre };
      context.globalCompositeOperation = "source-over";

      return;
    }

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

      // An old picture from a moving view is only a stand-in until its rebuilt mark is ready; baking it
      // would put it in the settled layer at the wrong scale for good.
      if (!drawn || drawn.from) {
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
      // the settled layer is kept where it was made; a pan only moves it. Its canvas is in device pixels,
      // as the pictures' origins are, so the pan in CSS pixels is scaled too.
      context.drawImage(this.settled, (this.settledView.x - view.x) * pixelsPerMillimetre * dpr, (view.y - this.settledView.y) * pixelsPerMillimetre * dpr);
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

      this.place(context, drawn, stroke, undefined, drawn.from ? this.targetOf(drawn.from, environment) : null);
    }

    // start a queued picture even if no new stroke asked for one this frame
    this.startBuild();
    this.shown = { view: { ...view }, width, height, dpr, key, page, pixelsPerMillimetre };
    context.globalCompositeOperation = "source-over";
  }

  /**
   * The same scene when the canvas belongs to the compositor worker. The page still decides which strokes are
   * reached, builds their marks and pictures, and keeps the settled layer's bookkeeping; the worker does every
   * pixel of the frame. Only the frame's inputs cross the boundary.
   */
  drawInWorker({ page, view, width, height, dpr, settings, seed = 0 }) {
    // A picture depends on the zoom, but not on where the view is panned to (see draw).
    const key = [page.width, page.height, width, height, dpr, view.zoom.toFixed(6), settings.surface, settings.paperColor].join("|");

    if (key !== this.surfaceKey) {
      const old = this.shown;
      const sameCanvas = old && old.width === width && old.height === height && old.dpr === dpr;

      this.surfaceKey = key;
      this.generation += 1;
      clearTimeout(this.rebuildTimer);
      this.rebuildTimer = 0;
      this.rebuilding = false;
      this.rebuildQueue = [];

      if (sameCanvas && this.surfaceKey !== "") {
        // The worker keeps the pixels of the old frame; the page only records the view they were made at.
        this.keepStandIn(old);
      } else {
        this.standIn = null;
        this.stableKey = key;
      }

      this.settled = null;
      this.settledView = null;
      this.baked = new WeakSet();
      this.buildQueue = [];

      for (const stroke of this.strokes) {
        stroke.warming = null;
        stroke.rebuilding = false;
      }

      this.refineAfterSettling();
    }

    // Build at most one new picture this frame, as on the page's own path.
    this.buildsLeft = 1;

    const environment = { page, view, width, height, dpr, seed }, before = this.drawnView ?? view, now = performance.now();
    const reached = strokesReached(this.strokes, this.clock);
    const pixelsPerMillimetre = findPixelsPerMillimetre(page.width, width, view.zoom);
    const moved = Math.hypot(view.x - before.x, view.y - before.y) * pixelsPerMillimetre;

    this.isRushing = moved * 1000 / Math.max(1, now - (this.drawnAt ?? 0)) > width * TOO_FAST;
    this.drawnAt = now;
    this.drawnView = { x: view.x, y: view.y };
    this.environment = environment;

    // Zooming out shows more than there was in the last frame. The strokes' own pictures have what is around it.
    const showsMore = this.standIn && pixelsPerMillimetre < this.standIn.pixelsPerMillimetre;

    if (this.standIn && this.stableKey !== this.surfaceKey && !showsMore) {
      // A zoom in progress: the worker scales its last finished frame, and the strokes still being written
      // or drying are drawn over it so the writing does not freeze until the view settles.
      const items = [];

      for (const stroke of reached) {
        if (this.clock >= stroke.start + stroke.duration + SETTLE.seconds) {
          continue;
        }

        const mark = this.markFor(stroke, environment);

        if (!mark) {
          continue;
        }

        const item = this.itemFor(stroke, mark, environment);

        if (item) {
          items.push(item);
        }
      }

      this.compositor.frame({
        key, time: this.clock, page, view, width, height, dpr, settings,
        standIn: true, bakes: [], items,
      });
      this.startBuild();
      this.shown = { view: { ...view }, width, height, dpr, key, page, pixelsPerMillimetre };

      return;
    }

    const bakes = [];

    // Bake the run of finished, dry strokes, in order. The page's own path breaks at the first one that is
    // not ready or would be clipped, and so does this one.
    for (const stroke of reached) {
      if (this.baked.has(stroke)) {
        continue;
      }

      const mark = this.markFor(stroke, environment);

      if (!mark || this.clock < stroke.start + stroke.duration + SETTLE.seconds) {
        break;
      }

      const drawn = this.displayForWorker(stroke, mark, environment);

      // As on the page's own path, an old stand-in must not be baked at the new view's scale.
      if (!drawn || drawn.from) {
        break;
      }

      const moved = this.settledView
        ? { x: (view.x - this.settledView.x) * pixelsPerMillimetre, y: (this.settledView.y - view.y) * pixelsPerMillimetre }
        : { x: 0, y: 0 };

      if (!this.fitsSettled(drawn.mark, moved)) {
        break;
      }

      if (!this.settled) {
        this.settled = { inWorker: true };
        this.settledView = { x: view.x, y: view.y };
      }

      bakes.push({
        id: this.idFor(stroke),
        picture: drawn.picture,
        origin: { ...drawn.mark.origin },
        moved,
        kind: stroke.kind,
        view: { x: view.x, y: view.y },
      });
      this.baked.add(stroke);
    }

    const items = [];

    for (const stroke of reached) {
      if (this.baked.has(stroke)) {
        continue;
      }

      const mark = this.markFor(stroke, environment);

      if (!mark) {
        continue;
      }

      const item = this.itemFor(stroke, mark, environment);

      if (item) {
        items.push(item);
      }
    }

    this.compositor.frame({
      key, time: this.clock, page, view, width, height, dpr, settings,
      standIn: false, bakes, items,
    });

    this.startBuild();
    this.shown = { view: { ...view }, width, height, dpr, key, page, pixelsPerMillimetre };
  }

  /** What the worker needs to draw a stroke that is not settled: its newest picture, and the ink that is newer than that. */
  itemFor(stroke, mark, environment) {
    const drawn = this.displayForWorker(stroke, mark, environment);
    const tail = this.tailFor(stroke, mark, drawn && (drawn.from ?? this.marks.get(stroke)), environment);

    if (!drawn && !tail) {
      return null;
    }

    return {
      id: this.idFor(stroke),
      picture: drawn?.picture ?? null,
      start: stroke.start,
      duration: stroke.duration,
      kind: stroke.kind,
      origin: drawn ? { ...drawn.mark.origin } : null,
      // A picture made for an older view is drawn into where that view now sits, not at its old origin.
      ...(drawn?.from && { target: this.targetOf(drawn.from, environment) }),
      ...(tail && { tail }),
      ...(drawn?.from && !tail && this.crispFor(stroke, mark, drawn.from, environment)),
    };
  }

  /** Has the worker make a sharp stand-in for a dry stroke's picture, once, and says where it goes. Null when the old picture will do. */
  crispFor(stroke, mark, from, environment) {
    const entry = this.marks.get(stroke);
    const isWaiting = entry.mark === mark && entry !== from && entry.key === this.surfaceKey;

    if (!isWaiting || this.clock < stroke.start + stroke.duration + SETTLE.seconds) {
      return null;
    }

    if (!entry.crisp) {
      if (entry.pixelsPerMillimetre < from.pixelsPerMillimetre * BLURRED && !from.mark.whole) {
        return null;
      }

      const { kind, colour, surface, theme, dpr, width, height, origin } = mark, newest = this.shownEntry(entry);
      const pictures = (newest === from ? [from] : [from, newest]).map((one) => {
        const { x, y, ...size } = this.targetOf(one, environment);

        return { picture: one.picture, at: { x: x - origin.x * dpr, y: y - origin.y * dpr, ...size } };
      });

      entry.crisp = true;
      this.compositor.crisp({
        id: this.idFor(stroke), picture: entry.picture, key: this.surfaceKey, from: pictures,
        points: mark.strokes[0].points, ink: { kind, colour, surface, theme }, usual: this.usualSpeedOf(mark),
        width, height, dpr,
      });
    }

    return { crisp: { picture: entry.picture, origin: { ...mark.origin } } };
  }

  /** The part of a stroke that the pen has drawn but the picture shown does not have yet, or null. */
  tailFor(stroke, mark, shown, environment) {
    const local = this.clock - stroke.start, { points } = stroke, has = shown?.points ?? 0;

    // a drawing that is opened finished comes picture by picture, but a line seen being drawn must not go away
    if (has >= points.length || (!stroke.hadTail && local >= stroke.duration + SETTLE.seconds)) {
      return null;
    }

    let from = Math.max(0, has - 1);

    for (let back = 0; from > 0 && back < points[from].w * TAIL_OVERLAP; from -= 1) {
      back += Math.hypot(points[from].x - points[from - 1].x, points[from].y - points[from - 1].y);
    }

    const { view, width, height, dpr, page } = environment;
    const pixelsPerMillimetre = findPixelsPerMillimetre(page.width, width, view.zoom);
    const newest = [];

    for (let index = from; index < points.length && points[index].t <= local; index += 1) {
      const { t, v, p, w, tip, ...place } = points[index];

      newest.push({ ...pageToPixels(place, view, width, height, pixelsPerMillimetre), t, v: v * pixelsPerMillimetre, p, w: w * pixelsPerMillimetre, ...(tip && { tip: scaleTip(tip, pixelsPerMillimetre) }) });
    }

    if (!newest.length) {
      return null;
    }

    stroke.hadTail = true;

    const { kind, colour, surface, theme } = mark;

    return { points: newest, ink: { kind, colour, surface, theme }, usual: this.usualSpeedOf(mark), local, dpr };
  }

  /** How fast the pen mostly goes in a mark, in CSS px a second. */
  usualSpeedOf(mark) {
    if (!this.usualSpeeds.has(mark)) {
      const speeds = mark.strokes[0].points.map((p) => Math.max(p.v, 0)).sort((a, b) => a - b);

      this.usualSpeeds.set(mark, Math.max(speeds[speeds.length >> 1], 1));
    }

    return this.usualSpeeds.get(mark);
  }

  /** Whether a line that has grown keeps the mark it has: while the picture of that is made, and for a rest after it. */
  keepsMark(stroke, known) {
    return known.key === this.surfaceKey && (stroke.warming === known.mark || (stroke === this.recorder.current && performance.now() < (stroke.restUntil ?? 0)));
  }

  /** The newest ready picture in a mark entry's chain of stand-ins, if there is one. */
  shownEntry(entry) {
    for (let known = entry; known; known = known.fallback) {
      if (known.mark && this.ready.has(known.mark)) {
        return known;
      }
    }

    return null;
  }

  /** The newest ready picture that has all of its stroke. */
  wholeEntry(entry) {
    let known = entry;

    while (known && !(known.mark && !known.mark.whole && this.ready.has(known.mark))) {
      known = known.fallback;
    }

    return known ?? null;
  }

  /** What to show of an older picture: it, or one with all of the stroke if this view shows more than it has. */
  standInFor(entry, environment) {
    const from = this.shownEntry(entry);

    return from?.mark.whole && !this.covers(from, environment) ? this.wholeEntry(from) ?? from : from;
  }

  /** A new picture is ready, so the older ones can go. One of only a part of the stroke keeps the last one of all of it. */
  dropOlder(entry) {
    entry.fallback = entry.mark.whole ? this.wholeEntry(entry.fallback) : null;
  }

  /** An older picture's mark, as it is in this view. */
  scaledMark(from, environment) {
    const { x, y, width, height } = this.targetOf(from, environment), { dpr } = environment, { mark } = from;
    const scale = width / dpr / mark.width;
    const whole = mark.whole && Object.fromEntries(Object.entries(mark.whole).map(([side, value]) => [side, value * scale]));

    return { origin: { x: x / dpr, y: y / dpr }, width: width / dpr, height: height / dpr, whole };
  }

  covers(from, environment) {
    return coversView(this.scaledMark(from, environment), environment);
  }

  /** The mark version that would be shown for a stroke, without making its reveal pixels. */
  displayForWorker(stroke, mark, environment) {
    const entry = this.marks.get(stroke);

    if (this.ready.has(mark)) {
      // A ready picture made for an older view is still shown, scaled, until the rebuilt one is ready.
      if (entry.key === this.surfaceKey) {
        return { mark, picture: entry.picture };
      }

      const from = this.standInFor(entry, environment);

      return { mark: from.mark, picture: from.picture, from };
    }

    const standIn = entry && entry.mark === mark && entry.key !== this.surfaceKey;

    if (!standIn && mark.whole && this.isRushing) {
      clearTimeout(this.restTimer);
      this.restTimer = setTimeout(() => this.onReady(), 100);
    } else if (!standIn) {
      this.warm(stroke, mark, environment);
    }

    const from = this.standInFor(entry, environment);

    if (!from) {
      return null;
    }

    return { mark: from.mark, picture: from.picture, from };
  }

  /** Whether a mark's whole picture can go into the settled layer without being clipped by its canvas. */
  fitsSettled(mark, moved) {
    const scale = mark.dpr;
    const x = Math.round(mark.origin.x * scale + moved.x * scale), y = Math.round(mark.origin.y * scale + moved.y * scale);
    const width = Math.ceil(mark.width * scale), height = Math.ceil(mark.height * scale);

    // the handed-over canvas still tells an old size until the worker has drawn this frame
    const view = this.environment;

    return !(x < 0 || y < 0 || x + width > Math.round(view.width * view.dpr) || y + height > Math.round(view.height * view.dpr));
  }

  /** A stable number for one stroke, which the worker uses to keep its marks and pictures apart. */
  idFor(stroke) {
    let id = this.strokeIds.get(stroke);

    if (!id) {
      id = this.nextStrokeId++;
      this.strokeIds.set(stroke, id);
    }

    return id;
  }

  /**
   * Decode one mark's SVG pictures on the page, then hand them to the worker once. The entry is the one the
   * build was queued for: a live stroke may have moved on to a newer version meanwhile, and this picture is
   * still useful as its stand-in. Only a new view or sheet (a new generation) throws the work away.
   */
  async buildInWorker(stroke, mark, entry, generation) {
    if (!entry || entry.mark !== mark) {
      return false;
    }

    const { lines, whole, strokes } = await markBitmaps(mark);

    if (generation !== this.generation) {
      whole.close?.();
      strokes.forEach((strokePicture) => strokePicture.close?.());

      return false;
    }

    this.dropOlder(entry);
    this.ready.add(mark);
    this.compositor.pictures({
      id: this.idFor(stroke),
      picture: entry.picture,
      mark,
      lines,
      transmittance: mark.theme === "dark" ? null : transmittance(rgbOf(mark.surface), rgbOf(mark.colour)),
      whole,
      strokes,
      ...(entry.fallback && { keep: entry.fallback.picture }),
    });

    return true;
  }

  /** Keep the last finished frame as the one picture that stands in while a zoom settles. */
  keepStandIn(old) {
    if (this.standIn) {
      return;
    }

    if (this.compositor) {
      // The worker has the old frame's pixels and copies them itself when the key changes.
      this.standIn = { view: old.view, width: old.width, height: old.height, dpr: old.dpr, pixelsPerMillimetre: old.pixelsPerMillimetre };

      return;
    }

    const canvas = document.createElement("canvas");

    canvas.width = this.canvas.width;
    canvas.height = this.canvas.height;
    canvas.getContext("2d").drawImage(this.canvas, 0, 0);
    this.standIn = { canvas, view: old.view, width: old.width, height: old.height, dpr: old.dpr, pixelsPerMillimetre: old.pixelsPerMillimetre };
  }

  placeStandIn(context, settings) {
    const from = this.standIn, environment = this.environment;
    const pixelsPerMillimetre = findPixelsPerMillimetre(environment.page.width, environment.width, environment.view.zoom);
    const scale = (pixelsPerMillimetre / from.pixelsPerMillimetre) * (environment.dpr / from.dpr);
    const x = environment.width / 2 + ((0 - from.width / 2) / from.pixelsPerMillimetre + from.view.x - environment.view.x) * pixelsPerMillimetre;
    const y = environment.height / 2 - ((from.height / 2 - 0) / from.pixelsPerMillimetre + from.view.y - environment.view.y) * pixelsPerMillimetre;
    const left = x * environment.dpr, top = y * environment.dpr;
    const width = from.canvas.width * scale, height = from.canvas.height * scale;

    if (settings.surface === "web") {
      context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    } else if (!(left <= 0 && top <= 0 && left + width >= this.canvas.width && top + height >= this.canvas.height)) {
      // Zooming out shows sheet the old frame did not: paper around it. Zooming in, the frame covers all.
      context.fillStyle = settings.paperColor;
      context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    context.drawImage(from.canvas, left, top, width, height);
  }

  /** Where a picture made for an older view sits now, in device pixels. */
  targetOf(from, environment) {
    const pixelsPerMillimetre = findPixelsPerMillimetre(environment.page.width, environment.width, environment.view.zoom);
    const scale = (pixelsPerMillimetre / from.pixelsPerMillimetre) * (environment.dpr / from.mark.dpr);
    const x = environment.width / 2 + ((from.mark.origin.x - from.width / 2) / from.pixelsPerMillimetre + from.view.x - environment.view.x) * pixelsPerMillimetre;
    const y = environment.height / 2 - ((from.height / 2 - from.mark.origin.y) / from.pixelsPerMillimetre + from.view.y - environment.view.y) * pixelsPerMillimetre;

    return { x: x * environment.dpr, y: y * environment.dpr, width: from.mark.width * from.mark.dpr * scale, height: from.mark.height * from.mark.dpr * scale };
  }

  onScreen(from, environment) {
    const { origin, width, height, whole = { left: 0, top: 0, right: width, bottom: height } } = this.scaledMark(from, environment);

    return origin.x + whole.left < environment.width && origin.y + whole.top < environment.height && origin.x + whole.right > 0 && origin.y + whole.bottom > 0;
  }

  /** Replace one stroke's old picture with one for the settled view, a task at a time. */
  startRebuilds() {
    if (this.rebuilding || !this.rebuildQueue.length) {
      return;
    }

    this.rebuilding = true;

    const generation = this.generation;

    this.rebuildTimer = setTimeout(() => {
      this.rebuildTimer = 0;
      this.rebuilding = false;

      const stroke = this.rebuildQueue.shift();

      if (!stroke) {
        return;
      }

      stroke.rebuilding = false;

      if (generation !== this.generation || this.stableKey !== this.surfaceKey) {
        this.rebuildQueue = [];

        return;
      }

      const known = this.marks.get(stroke), environment = this.environment;

      if (!known || !environment || known.key === this.surfaceKey) {
        this.startRebuilds();

        return;
      }

      // Only what is on the sheet now: an off-screen stroke can wait until a pan brings it in.
      if (!this.onScreen(known, environment)) {
        this.startRebuilds();

        return;
      }

      const mark = markFromPenStroke(stroke, environment);
      const entry = {
        version: stroke.version ?? 0,
        picture: this.nextPicture++,
        mark,
        view: { x: environment.view.x, y: environment.view.y },
        key: this.surfaceKey,
        pixelsPerMillimetre: findPixelsPerMillimetre(environment.page.width, environment.width, environment.view.zoom),
        width: environment.width,
        height: environment.height,
        points: stroke.points.length,
        fallback: known,
      };

      this.marks.set(stroke, entry);

      if (mark) {
        this.warm(stroke, mark, environment);
      }

      this.startRebuilds();
    }, 0);
  }

  /** Put a picture on a canvas, with the highlighter's dye going over what is already there. */
  place(context, drawn, stroke, moved = { x: 0, y: 0 }, target = null) {
    const origin = drawn.mark.origin ?? { x: 0, y: 0 };
    const scale = drawn.mark.dpr;

    context.globalCompositeOperation = stroke.kind === "band" ? "multiply" : "source-over";

    if (target) {
      context.drawImage(drawn.picture, target.x, target.y, target.width, target.height);

      return;
    }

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
        // opaque: the layer is paper and ink all the way across, so it can be drawn without blending
        const context = this.settled.getContext("2d", { alpha: false });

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

  /** Once the view stops changing, rebuild its pictures at the final scale; until then old pictures stand in. */
  refineAfterSettling() {
    clearTimeout(this.refineTimer);
    this.refineTimer = setTimeout(() => {
      this.refineTimer = 0;

      if (this.stableKey === this.surfaceKey) {
        return;
      }

      this.stableKey = this.surfaceKey;
      this.buildQueue = [];
      this.standIn = null;

      for (const stroke of this.strokes) {
        stroke.warming = null;
        stroke.rebuilding = false;
      }

      this.onReady();
    }, 70);
  }

  /** One stroke as a light-ink mark for the view shown now. */
  markFor(stroke, environment) {
    const known = this.marks.get(stroke);
    const version = stroke.version ?? 0;
    const pixelsPerMillimetre = findPixelsPerMillimetre(environment.page.width, environment.width, environment.view.zoom);
    const view = { x: environment.view.x, y: environment.view.y };

    if (known && (known.version === version || (this.compositor && known.mark && this.keepsMark(stroke, known)))) {
      if (!known.mark) {
        return null;
      }

      if (known.key !== this.surfaceKey) {
        // The view is still changing: the old picture, drawn scaled, is the best there is until it settles.
        if (this.stableKey !== this.surfaceKey) {
          return known.mark;
        }

        // Build one stroke's new picture per task, starting with what is on the sheet now. Mark creation
        // itself is work, so it is spread too: doing every reached stroke in this frame is a long task.
        if (!stroke.rebuilding && this.onScreen(known, environment)) {
          stroke.rebuilding = true;
          this.rebuildQueue.push(stroke);
          this.startRebuilds();
        }

        return known.mark;
      }

      // A baked stroke is in the settled layer, which is moved as a whole. A live stroke is rebuilt after a
      // large pan instead: reusing its picture can move an antialiased edge by less than a pixel but change
      // which side of a filter threshold a sample falls on. Small moves only translate, so following the
      // pen does not rebuild pictures every frame.
      const dry = this.clock >= stroke.start + stroke.duration + SETTLE.seconds;
      const moved = Math.hypot(known.view.x - environment.view.x, known.view.y - environment.view.y) * pixelsPerMillimetre;

      // the same picture, moved by the pan since it was made
      known.mark.origin.x += (known.view.x - environment.view.x) * pixelsPerMillimetre;
      known.mark.origin.y += (environment.view.y - known.view.y) * pixelsPerMillimetre;
      known.view = view;

      if (!this.baked.has(stroke) && ((!dry && moved > PAN_REBUILD_PIXELS) || !coversView(known.mark, environment))) {
        // The old picture stays in its place while the rebuilt one is being made.
        const mark = markFromPenStroke(stroke, environment);
        const entry = { version, picture: this.nextPicture++, mark, view, key: this.surfaceKey, pixelsPerMillimetre, width: environment.width, height: environment.height, points: stroke.points.length, fallback: known };

        this.marks.set(stroke, entry);

        return mark;
      }

      return known.mark;
    }

    const mark = markFromPenStroke(stroke, environment);
    const entry = { version, picture: this.nextPicture++, mark, view, key: this.surfaceKey, pixelsPerMillimetre, width: environment.width, height: environment.height, points: stroke.points.length, fallback: known?.mark ? known : null };

    this.marks.set(stroke, entry);

    return mark;
  }

  /**
   * The stroke's picture at the sheet's clock: the whole picture once the pen has finished and the ink has
   * settled, else the finished picture masked to the part drawn so far. Null until the picture is ready;
   * warming it calls onReady, so the playground draws again. While the sharp picture is not ready, the
   * previous one is returned with its `from` view so it can stand in, scaled.
   */
  pictureFor(stroke, mark, environment) {
    const local = this.clock - stroke.start;
    const entry = this.marks.get(stroke);
    let from = null;

    if (!this.ready.has(mark)) {
      const standIn = entry && entry.mark === mark && entry.key !== this.surfaceKey;

      if (!standIn) {
        this.warm(stroke, mark, environment);
      }

      from = this.standInFor(entry, environment);

      if (!from) {
        return null;
      }

      mark = from.mark;
    } else if (entry && entry.key !== this.surfaceKey) {
      // It is ready, but for an older view: draw it where that view sits now until its rebuild arrives.
      from = entry;
    } else {
      stroke.readyMark = mark;
    }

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

    return { picture, mark, ...(from ? { from } : {}) };
  }

  warm(stroke, mark, environment) {
    if (this.ready.has(mark) || stroke.warming === mark) {
      return;
    }

    // Queue every reached stroke that still needs a picture. `startBuild` starts at most one per frame while
    // frames keep coming; once they stop, each finished build starts the next one itself. A live stroke's
    // newer version replaces its older queued work, so a slow build never leaves a long queue of dead marks.
    const entry = this.marks.get(stroke);

    stroke.warming = mark;
    this.buildQueue = this.buildQueue.filter((item) => item.stroke !== stroke);
    this.buildQueue.push({ stroke, mark, entry, generation: this.generation });
    this.startBuild();
  }

  /**
   * Start the next queued picture in a task of its own. A frame gets one start; a finished build gets the
   * next one even if no frame follows, so a reached stroke can never be left waiting for a redraw that never
   * comes. Each completed build also asks for a redraw, which bakes the newly ready strokes.
   */
  startBuild(chained = false) {
    while (this.building < (this.compositor ? BUILDS_AT_ONCE : 1) && this.buildQueue.length) {
      if (!chained && this.buildsLeft <= 0) {
        return;
      }

      const { stroke, mark, entry, generation } = this.buildQueue.shift();

      if (this.ready.has(mark) || !entry || entry.mark !== mark) {
        continue;
      }

      if (!chained) {
        this.buildsLeft -= 1;
      }

      this.building += 1;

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
          this.building -= 1;
          this.startBuild(true);
          this.onReady();
        };

        if (generation !== this.generation) {
          done();
          return;
        }

        if (this.compositor) {
          const began = performance.now();

          this.buildInWorker(stroke, mark, entry, generation).then((built) => {
            if (built) {
              const now = performance.now();

              stroke.restUntil = now + Math.min(now - began, LONGEST_REST_MS);

              if (stroke.warming === mark) {
                stroke.warming = null;
              }
            } else if (stroke.warming === mark) {
              stroke.warming = null;
            }

            done();
          }, () => {
            if (stroke.warming === mark) {
              stroke.warming = null;
            }

            done();
          });

          return;
        }

        const picture = this.ink.frame(mark, frame);

        if (picture && typeof picture.then === "function") {
          picture.then(() => {
            this.ready.add(mark);
            this.dropOlder(entry);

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
          this.dropOlder(entry);
          stroke.warming = null;
          done();
        }
      }, 0);

      return;
    }
  }
}
