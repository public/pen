import { SETTLE } from "./ink-drying.js";
import { drawCrisp, drawTail, newCanvas, reveal } from "./ink-render.js";

/*
   The worker's half of the SVG scene: the settled layer and its moves, each reached stroke's reveal through
   its mask, the wet stage's readback, and the final blit. It never asks the page for pixels; pictures arrive
   once as ImageBitmaps and are kept by stroke id and picture number.
*/
export class SvgCompositor {
  constructor(canvas, { canvasFactory = newCanvas } = {}) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.canvasFactory = canvasFactory;
    this.entries = new Map();
    this.crisps = new Map();
    this.baked = new Set();
    this.key = null;
    this.width = 0;
    this.height = 0;
    this.dpr = 0;
    this.settled = null;
    this.settledView = null;
    this.standIn = null;
    this.last = null;
  }

  entry(id, picture) {
    return this.entries.get(`${id}:${picture}`);
  }

  handle(message) {
    if (message.type === "pictures") {
      this.pictures(message);
    } else if (message.type === "frame") {
      this.frame(message);
    } else if (message.type === "crisp") {
      this.crisp(message);
    } else if (message.type === "reset") {
      this.reset();
    }
  }

  pictures({ id, picture, mark, lines, transmittance, whole, strokes, keep }) {
    const key = `${id}:${picture}`;

    // Several are made at once, so one can come after the one that replaces it.
    if ([...this.entries.keys()].some((known) => known.startsWith(`${id}:`) && Number(known.split(":")[1]) > picture)) {
      return;
    }

    if ((this.crisps.get(id)?.picture ?? Infinity) <= picture) {
      this.crisps.delete(id);
    }

    // The page only wants the newest picture for a stroke once it is ready; older ones were its fallbacks. One that
    // shows only a part of the stroke leaves the last picture of all of it (`keep`), for when the view moves on.
    for (const known of this.entries.keys()) {
      if (known !== key && known !== `${id}:${keep}` && known.startsWith(`${id}:`)) {
        this.entries.delete(known);
      }
    }

    this.entries.set(key, {
      mark, lines, transmittance,
      canvas: whole,
      strokes: strokes ?? [],
      scratch: {},
    });
  }

  /** Makes a sharp stand-in for a picture that is on its way, from those that a stroke has. */
  crisp({ id, picture, key, from, width, height, ...stroke }) {
    const pictures = from.map((one) => ({ picture: this.entry(id, one.picture)?.canvas, at: one.at })).filter((one) => one.picture);

    if (pictures.length) {
      const canvas = this.canvasFactory(Math.ceil(width * stroke.dpr), Math.ceil(height * stroke.dpr));

      drawCrisp(canvas, stroke, pictures);
      this.crisps.set(id, { picture, key, canvas });
    }
  }

  reset() {
    this.entries.clear();
    this.crisps.clear();
    this.baked.clear();
    this.key = null;
    this.settled = null;
    this.settledView = null;
    this.standIn = null;
    this.last = null;
  }

  fail() {
    // Nothing on the page can draw into a transferred canvas, but at least let a bad frame be seen.
    throw new Error("the SVG compositor has no canvas");
  }

  /** A copy of the visible canvas, kept while a zoom or resize settles. */
  keepStandIn() {
    if (this.standIn || !this.last || !this.canvas) {
      return;
    }

    const { width, height } = this.canvas;
    const canvas = this.canvasFactory(width, height);

    canvas.getContext("2d").drawImage(this.canvas, 0, 0);

    this.standIn = {
      canvas,
      view: this.last.view,
      width: this.last.width,
      height: this.last.height,
      dpr: this.last.dpr,
      pixelsPerMillimetre: this.last.pixelsPerMillimetre,
    };
  }

  placeStandIn(context, { page, view, width, height, dpr, settings }) {
    const from = this.standIn;
    const pixelsPerMillimetre = width * view.zoom / page.width;
    const scale = (pixelsPerMillimetre / from.pixelsPerMillimetre) * (dpr / from.dpr);
    const x = width / 2 + ((0 - from.width / 2) / from.pixelsPerMillimetre + from.view.x - view.x) * pixelsPerMillimetre;
    const y = height / 2 - ((from.height / 2 - 0) / from.pixelsPerMillimetre + from.view.y - view.y) * pixelsPerMillimetre;
    const left = x * dpr, top = y * dpr;
    const drawWidth = from.canvas.width * scale, drawHeight = from.canvas.height * scale;

    if (settings.surface === "web") {
      context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    } else if (!(left <= 0 && top <= 0 && left + drawWidth >= this.canvas.width && top + drawHeight >= this.canvas.height)) {
      // Zooming out shows sheet the old frame did not: paper around it. Zooming in, the frame covers all.
      context.fillStyle = settings.paperColor;
      context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    context.drawImage(from.canvas, left, top, drawWidth, drawHeight);
  }

  /** Draw a whole mark picture, with the highlighter's dye multiplying over what is there. */
  place(context, picture, mark, kind, origin, moved = { x: 0, y: 0 }, target = null) {
    const scale = mark.dpr;

    context.globalCompositeOperation = kind === "band" ? "multiply" : "source-over";

    if (target) {
      context.drawImage(picture, target.x, target.y, target.width, target.height);

      return;
    }

    context.drawImage(picture, Math.round(origin.x * scale + moved.x * scale), Math.round(origin.y * scale + moved.y * scale));
  }

  /** Add a finished, dry stroke to the settled layer. The page has already checked that it fits. */
  bake({ id, picture, origin, moved, kind, view }, { settings }) {
    const entry = this.entry(id, picture);

    if (!entry) {
      return;
    }

    if (!this.settled) {
      this.settled = this.canvasFactory(this.canvas.width, this.canvas.height);
      this.settledView = { x: view.x, y: view.y };

      if (settings.surface !== "web") {
        // opaque: the layer is paper and ink all the way across, so it can be drawn without blending
        const context = this.settled.getContext("2d", { alpha: false });

        context.fillStyle = settings.paperColor;
        context.fillRect(0, 0, this.settled.width, this.settled.height);
      }
    }

    const context = this.settled.getContext("2d");

    this.place(context, entry.canvas, entry.mark, kind, origin, moved);
    context.globalCompositeOperation = "source-over";
    this.baked.add(id);
  }

  /** The mark's reveal at the sheet's clock, from its finished picture and its centreline. */
  picture(item, time) {
    const entry = this.entry(item.id, item.picture);

    if (!entry) {
      return null;
    }

    const mark = entry.mark;
    const local = time - item.start;

    if (!entry.frame) {
      entry.frame = this.canvasFactory(Math.ceil(mark.width * mark.dpr), Math.ceil(mark.height * mark.dpr));
      entry.frameContext = entry.frame.getContext("2d");
    }

    const lift = Math.max(mark.duration, item.duration);
    const frame = {
      t: Math.min(local, lift + SETTLE.seconds),
      final: local >= lift + SETTLE.seconds,
      lift,
      canvas: entry.frame,
      context: entry.frameContext,
      signal: new AbortController().signal,
    };

    return reveal(mark, frame, entry.canvas, entry);
  }

  /** One stroke that is not in the settled layer yet: its picture as far as the pen has got, and the ink that is newer than that. */
  drawItem(context, item, time) {
    const crisp = item.crisp && this.crisps.get(item.id);

    if (crisp && crisp.picture === item.crisp.picture) {
      this.place(context, crisp.canvas, { dpr: this.dpr }, item.kind, item.crisp.origin);

      return;
    }

    const entry = this.entry(item.id, item.picture);
    const picture = this.picture(item, time);
    const place = (onto, kind) => entry && picture && this.place(onto, picture, entry.mark, kind, item.origin, { x: 0, y: 0 }, item.target);

    if (!item.tail) {
      place(context, item.kind);

      return;
    }

    if (item.kind !== "band") {
      place(context, item.kind);
      drawTail(context, item.tail);

      return;
    }

    // a highlighter darkens what is under it, but not its own line where the two pieces meet
    const { width, height } = this.canvas;

    if (this.layer?.width !== width || this.layer?.height !== height) {
      this.layer = this.canvasFactory(width, height);
    }

    const layer = this.layer.getContext("2d");

    layer.setTransform(1, 0, 0, 1, 0, 0);
    layer.clearRect(0, 0, width, height);
    place(layer, "stroke");
    drawTail(layer, item.tail);
    context.globalCompositeOperation = "multiply";
    context.drawImage(this.layer, 0, 0);
  }

  /** The page cannot size a canvas it has handed over, so it is sized here for the frame that is about to fill it. */
  fitCanvas(width, height) {
    // setting a size, even the same one, clears a canvas
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  frame(message) {
    if (!this.canvas) {
      this.fail();
    }

    const { key, time, page, view, width, height, dpr, settings, standIn, bakes = [], items = [], changed = false } = message;

    this.fitCanvas(Math.round(width * dpr), Math.round(height * dpr));

    if (key !== this.key || changed) {
      const sameCanvas = this.key !== null && this.width === width && this.height === height && this.dpr === dpr;

      if (sameCanvas) {
        // Keep the last frame (not a newer stand-in) as the one picture a moving zoom draws.
        if (!this.standIn) {
          this.keepStandIn();
        }
      } else {
        this.standIn = null;
      }

      this.key = key;
      this.width = width;
      this.height = height;
      this.dpr = dpr;
      this.settled = null;
      this.settledView = null;
      this.baked.clear();

      for (const [id, crisp] of this.crisps) {
        if (crisp.key !== key) {
          this.crisps.delete(id);
        }
      }
    }

    const context = this.context;

    context.setTransform(1, 0, 0, 1, 0, 0);

    if (standIn && this.standIn && this.last) {
      this.placeStandIn(context, { page, view, width, height, dpr, settings });

      // The writable ink is not in the old finished frame for long: draw the strokes still being written or
      // drying over the stand-in, so writing carries on during the zoom rather than waiting for it to settle.
      for (const item of items) {
        if (this.baked.has(item.id)) {
          continue;
        }

        this.drawItem(context, item, time);
      }

      this.last = { view: { ...view }, width, height, dpr, page, pixelsPerMillimetre: width * view.zoom / page.width };
      this.context.globalCompositeOperation = "source-over";

      return;
    }

    if (!standIn) {
      this.standIn = null;
    }

    // The page has already decided which dry strokes fit and should bake; do that before this frame's blit.
    for (const bake of bakes) {
      this.bake({ view, ...bake }, { settings });
    }

    context.clearRect(0, 0, this.canvas.width, this.canvas.height);

    if (settings.surface !== "web") {
      context.fillStyle = settings.paperColor;
      context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    if (this.settled) {
      const pixelsPerMillimetre = width * view.zoom / page.width;

      // the settled layer is kept where it was made; a pan only moves it. It is a device-pixel canvas, so
      // the CSS-pixel pan is scaled to device pixels as every mark origin is.
      context.drawImage(this.settled, (this.settledView.x - view.x) * pixelsPerMillimetre * dpr, (view.y - this.settledView.y) * pixelsPerMillimetre * dpr);
    }

    for (const item of items) {
      if (this.baked.has(item.id)) {
        continue;
      }

      this.drawItem(context, item, time);
    }

    context.globalCompositeOperation = "source-over";
    this.last = { view: { ...view }, width, height, dpr, page, pixelsPerMillimetre: width * view.zoom / page.width };
  }
}
