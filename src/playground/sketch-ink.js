/**
 * Real ink in the preview of the Sketch screen: a sheet of its own, as large as the paper of the sketch.
 *
 * It shares the graphics context of the page, and with it every compiled shader. That context has one canvas, so the
 * page lends it: a frame is drawn there at the size of the preview, and copied. The page waits meanwhile, which nobody
 * sees, as the screen covers it. The SVG renderer has no such context, and gets a scene of its own.
 */
import { placePlot } from "../plotter/plot.js";
import { performPlot } from "../plotter/plotter-motion.js";
import { SAMPLES_PER_SECOND } from "../hand/pen-motion.js";
import { describeScene } from "../renderer/scene-description.js";
import { mediumAt } from "../renderer/svg/pen-mark.js";
import { SvgScene } from "../renderer/svg/svg-scene.js";
import { describeInkPhysics } from "../simulation/ink-properties.js";
import { InkPace } from "../simulation/ink-pace.js";
import { InkSimulation } from "../simulation/ink-simulation.js";
import { findFootprint, putPenDown } from "../simulation/pen-contact.js";
import { countSteps } from "../simulation/sheet-recording.js";
import { keepPen } from "./kept-pen.js";
import { namePens } from "./named-pens.js";
import { LIGHT_KEYS } from "./plot-pens.js";
import { replayPerformance } from "./replay-performance.js";
import { DEFAULT_SETTINGS } from "./settings.js";

const SHARPEST_SVG = 2;
/** The simulation has room for 8192 touches in one step. */
const MOST_TOUCHES = 6000;
/** Between uses the sheet shrinks to this, which gives its memory back. */
const TINY_PAGE = { width: 2, height: 2 };

/** The paper of a sketch, at the size it would have on the page, with the same drawing on it. */
export function planSheet(plot, { scale, speed, settings }) {
  const page = { width: plot.width * scale, height: plot.height * scale };
  const edges = { left: -page.width / 2, right: page.width / 2, top: page.height / 2, bottom: -page.height / 2 };
  const performance = namePens(performPlot(placePlot(plot, edges), page, { speed }), { ...settings, ...keepPen(DEFAULT_SETTINGS), highlightWords: false });

  return { page, performance };
}

/** The part of the preview that shows, given in shares from its top left, as the renderer wants it: in mm from the middle. */
export function findSheetView(place, page) {
  return { x: (place.x - 0.5) * page.width, y: (0.5 - place.y) * page.height, zoom: place.zoom };
}

export class SketchInk {
  /** `canvas` lies over `preview`, which has the shape of the paper. `place` is the part that shows. */
  constructor(playground, { canvas, preview, place, onChange }) {
    this.playground = playground;
    this.canvas = canvas;
    this.preview = preview;
    this.place = place;
    this.onChange = onChange;
    this.simulation = null;
    this.scene = null;
    this.isActive = false;
    this.paused = false;
    this.busy = false;
    this.time = 0;
    this.performance = null;
    /** What has the sheet until it is done. */
    this.working = Promise.resolve();
    this.run = 0;
  }

  get isDrawing() {
    return this.isActive && !this.busy && this.time < this.performance.duration;
  }

  /** How many lines there will be when it is done. */
  get lineCount() {
    return this.plot?.lines.length ?? 0;
  }

  /** From 0 to 1. */
  get progress() {
    return this.performance?.duration > 0 ? Math.min(1, this.time / this.performance.duration) : 1;
  }

  /** Starts a clean sheet. Throws if the drawing would take too long, with the last one still there. */
  async start(plot, { speed }) {
    const { playground } = this;
    // A sketch may have a paper and a light of its own.
    const settings = { ...playground.settings, ...plot.look };
    const planned = planSheet(plot, { scale: playground.measurePlot(plot).scale, speed, settings });

    this.run += 1;

    const { run } = this;

    await this.working;

    if (run !== this.run) {
      return;
    }

    Object.assign(this, planned, { plot, settings: { ...settings }, quality: playground.quality, time: 0, paused: false, last: null, held: null, pace: new InkPace() });

    if (playground.svg) {
      this.layScene();
    } else {
      // Its paper is its own, as it may differ from that of the page.
      this.simulation ??= new InkSimulation(playground.gl);
      this.simulation.setSheet(this.page, this.quality.detail);
      this.simulation.clear();
      this.simulation.makePaper(this.settings);
    }

    this.redrawAll = true;
    this.needsDrawing = true;
    this.isActive = true;
    this.canvas.hidden = false;
    this.onChange();
  }

  /** Puts the same ink in another light. What `look` leaves out is as on the page. */
  relight(look) {
    if (this.isActive) {
      Object.assign(this.settings, Object.fromEntries(LIGHT_KEYS.map((key) => [key, look[key] ?? this.playground.settings[key]])));
      this.redrawAll = true;
      this.needsDrawing = true;
    }
  }

  layScene() {
    if (!this.scene) {
      const { width, height } = this.measure(SHARPEST_SVG);

      // Once it has drawn, its canvas belongs to a worker and keeps its size.
      Object.assign(this.canvas, { width, height });
      this.scene = new SvgScene(this.canvas, () => {
        this.needsDrawing = true;
      });
    }

    this.scene.reset();
    this.scene.setPlanned(this.performance, this.settings);
    this.scene.seek(0);
  }

  measure(sharpest = Infinity) {
    const cssWidth = Math.max(1, this.preview.clientWidth);
    const cssHeight = Math.max(1, this.preview.clientHeight);
    const affordable = Math.sqrt((this.quality.megapixels * 1e6) / (cssWidth * cssHeight));
    const scale = Math.min(globalThis.devicePixelRatio || 1, affordable, sharpest);

    return { cssWidth, cssHeight, scale, width: Math.max(1, Math.round(cssWidth * scale)), height: Math.max(1, Math.round(cssHeight * scale)) };
  }

  pause(paused = !this.paused) {
    this.paused = paused;
    this.onChange();
  }

  /** Draws all of it at once. */
  finish() {
    if (!this.isDrawing) {
      return this.working;
    }

    const { run, performance } = this;

    this.busy = true;
    this.working = (async () => {
      try {
        await this.playground.ready;

        if (run !== this.run) {
          return;
        }

        if (this.scene) {
          this.scene.seek(Infinity);
        } else {
          await replayPerformance(this.simulation, performance, this.settings, this.quality, Infinity, { fast: true });
          this.held = mediumAt(performance, this.settings, performance.duration);
        }
      } finally {
        this.busy = false;
        this.time = performance.duration;
        this.paused = false;
        this.redrawAll = true;
        this.needsDrawing = true;
      }
    })();
    this.onChange();

    return this.working.finally(() => this.onChange());
  }

  /** Puts the ink away, and gives the canvas back to the page. */
  stop() {
    this.run += 1;

    if (!this.isActive) {
      return;
    }

    this.isActive = false;
    this.canvas.hidden = true;
    this.playground.takeCanvasBack();
    this.onChange();

    const { run } = this;

    this.working = this.working.catch(() => {}).then(() => {
      if (run === this.run) {
        this.simulation?.setSheet(TINY_PAGE, this.quality.detail);
      }
    });
  }

  frame(seconds) {
    if (this.busy || this.playground.inkIsWaiting) {
      return;
    }

    const wasDrawing = this.isDrawing;
    // The speed setting is for the page too.
    const scaled = seconds * this.settings.speed;

    if (this.scene) {
      this.moveScene(scaled);
    } else {
      this.moveInk(scaled);
    }

    const view = findSheetView(this.place, this.page);
    const size = this.measure(this.scene ? SHARPEST_SVG : Infinity);
    const shown = JSON.stringify([view, size]);

    if (shown !== this.shown) {
      this.shown = shown;
      this.needsDrawing = true;
    }

    if (this.needsDrawing) {
      this.needsDrawing = false;
      this.draw(view, size);
    }

    if (wasDrawing) {
      this.onChange();
    }
  }

  moveScene(seconds) {
    if (this.paused) {
      return;
    }

    this.time = Math.min(this.performance.duration, this.time + seconds);
    this.scene.advance(seconds);
    this.needsDrawing ||= this.time < this.performance.duration || this.scene.isAnimating;
  }

  moveInk(seconds) {
    const { simulation, performance, playground } = this;

    if (!this.paused && this.time < performance.duration) {
      const { until } = playground.findTool(this.time, performance);
      const end = Math.min(performance.duration, until, this.time + seconds);
      const step = 1 / SAMPLES_PER_SECOND;
      const held = mediumAt(performance, this.settings, this.time);
      let previous = playground.readPerformance(this.time, performance);
      let { time } = this;

      // Ink that is there already stops following a pen that has been put down.
      if (this.held && JSON.stringify(this.held.toolSettings) !== JSON.stringify(held.toolSettings)) {
        const { toolSettings, medium } = this.held;

        if (simulation.stampCount > 0) {
          this.stepInk(0, { now: true });
        }

        simulation.keepInk(toolSettings, describeInkPhysics(toolSettings), medium.delivery(toolSettings));
        this.redrawAll = true;
      }

      this.held = held;

      while (time < end && simulation.stampCount < MOST_TOUCHES) {
        const span = Math.min(step, end - time);
        const next = playground.readPerformance(time + span, performance);

        if (previous.touching && next.touching) {
          putPenDown(simulation, findFootprint(held.medium, held.toolSettings, next.pressure, next.turn), previous, next, span, next.pressure);
        }

        previous = next;
        time += span;
      }

      this.time = time < end ? time : end;
    }

    if (this.held) {
      this.stepInk(seconds);
    }
  }

  stepInk(seconds, options) {
    const due = this.pace.take(this.quality, seconds, options);

    if (due === 0) {
      return;
    }

    const { toolSettings, medium } = this.held;
    const changed = this.simulation.advance(due, countSteps(this.quality, due), describeInkPhysics(toolSettings), medium.delivery(toolSettings));

    if (changed) {
      this.changedArea = changed;
      this.needsDrawing = true;
    }
  }

  draw(view, { cssWidth, cssHeight, scale, width, height }) {
    const { playground, canvas, simulation, page, settings } = this;

    if (this.scene) {
      this.scene.draw({ page, view, width: cssWidth, height: cssHeight, dpr: scale, settings, seed: playground.seed });
      return;
    }

    const { gl, renderer } = playground;
    const look = { ...settings, ...this.held?.toolSettings, ...Object.fromEntries(LIGHT_KEYS.map((key) => [key, settings[key]])) };

    if (playground.lendCanvas(width, height)) {
      // The last picture is of something else, or of another size.
      this.redrawAll = true;
    }

    const area = this.redrawAll ? null : this.changedArea;

    if (this.redrawAll || area) {
      simulation.updateOptics(area ?? null, look);
    }

    renderer.draw(simulation, describeScene(look, { view, scatterTaps: this.quality.scatterTaps }), settings.surface === "web" ? "on-white" : "everything", area ? simulation.measureArea(area) : null);
    gl.flushBatch?.();
    this.redrawAll = false;
    this.changedArea = null;

    if (canvas.width !== width || canvas.height !== height) {
      Object.assign(canvas, { width, height });
    }

    canvas.getContext("2d", { alpha: false }).drawImage(gl.canvas, 0, 0);
  }
}
