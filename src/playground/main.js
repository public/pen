import { EXAMPLE_GROUPS, findExample, layOutExample } from "../hand/examples.js";
import { HANDWRITING_MARGIN_MM, layOutHandwriting, listWords } from "../hand/handwriting.js";
import { layOutHighlights } from "../hand/highlight-sweeps.js";
import { LearnedHandwriting } from "../hand/learned-hands.js";
import { SAMPLES_PER_SECOND, bearDown, createTremor, joinPerformances, performPaths, pressWith } from "../hand/pen-motion.js";
import { createPenPath } from "../hand/pen-path.js";
import { PAPER_PRESET_KEYS } from "../presets/paper-presets.js";
import { PEN_PRESET_KEYS } from "../presets/pen-presets.js";
import { QUALITY_LEVELS } from "../presets/quality-levels.js";
import { describeScene } from "../renderer/scene-description.js";
import { SceneRenderer } from "../renderer/scene-renderer.js";
import { SvgScene } from "../renderer/svg/svg-scene.js";
import { highlighter } from "../simulation/highlighter.js";
import { FILM_UNIT_MM, describeInkPhysics } from "../simulation/ink-properties.js";
import { InkSimulation } from "../simulation/ink-simulation.js";
import { addAllTiles, addTilesForArea, beginGpuSnapshot, cancelGpuSnapshot, deleteGpuInk, drainGpuTrash, estimateGpuSnapshotBytes, finishGpuSnapshot, putGpuInkBack, putInkBack, stepGpuSnapshot, takeGpuInk, takeInk } from "../simulation/ink-snapshot.js";
import { describeLine, findFootprint, putPenDown } from "../simulation/pen-contact.js";
import { PENS, inkColourOf } from "../simulation/pens.js";
import { SheetRecording } from "../simulation/sheet-recording.js";
import { PointerConditioner, PressureSmoother, orientationFromPointer } from "../hand/pointer-conditioning.js";
import { MouseBalancer, PointerResampler } from "../hand/pointer-resampling.js";
import { CalligraphyPen } from "./calligraphy-pen.js";
import { createControlPanel } from "./control-panel.js";
import { applyPagePalette, watchPagePalette } from "./page-background.js";
import { AutomaticQuality, FrameTimer } from "./frame-timer.js";
import { FrameHistory, summarize } from "./frame-history.js";
import { nextView } from "./follow-camera.js";
import { HistoryStack } from "./history.js";
import { keepPen } from "./kept-pen.js";
import { recordFrame, stepFrameInk } from "./ink-step.js";
import { connectLightPad } from "./light-pad.js";
import { ModelOverlay } from "./model-overlay.js";
import { connectModelReadout } from "./model-readout.js";
import { LineGraph, MotionGraph } from "./motion-graph.js";
import { updateOlderDrawing } from "./older-highlighter.js";
import { chooseRenderer, findRendererName, isSoftwareRenderer } from "./renderer-choice.js";
import { replayPerformance } from "./replay-performance.js";
import { connectSavedDrawings } from "./saved-drawings.js";
import { connectSaving } from "./saving.js";
import { ScaleRuler } from "./scale-ruler.js";
import { createSettingHelp } from "./setting-help.js";
import { SettingsLink, chooseSettings, rememberForReload } from "./settings-link.js";
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from "./settings.js";
import { updateOlderView } from "./views.js";
import { SpringyPen } from "./springy-pen.js";
import { TipOutlines } from "./tip-outline.js";
import { WebPage } from "./web-page.js";

// The sheet takes the shape of the window, and is always big enough for the sketches.
const SMALLEST_PAGE = { width: 132, height: 95 };
const FRESH_SHEET_SECONDS = 0.45;
/** Strokes closer than this are kept in one undo step. */
const HISTORY_PAUSE_MS = 150;
const WIDEST_WEB_HIGHLIGHT_MM = 3;
const DOT_MM = 0.15;
/** The SVG preview's backing store: two device pixels for each CSS pixel is plenty. */
const SVG_MAX_SCALE = 2;

const REPLAN_KEYS = new Set([
  "pace", "fluency", "cornerCutting", "variation", "looseness", "drawingLooseness", "drawingFluency", "drawingLift", "drawingBuildUp", "drawingDownstrokes", "pressure", "pressureVariation", "downstrokes", "hesitation",
  "letters", "slant", "letterSize", "lineSpacing", "joined", "text", "sketch", "content", "highlightWidth", "surface",
]);
/** These change how text is written in calligraphy. Your own lines are never written again for them. */
const CALLIGRAPHY_KEYS = new Set(["calligraphySmoothing", "calligraphySwell", "calligraphyTurning", "pen", "stub", "nibAngle"]);
/** These change the looks of all the ink from the pen in use, so drawing only what changed would leave patches. */
const INK_LOOK_KEYS = new Set(["inkColor", "strength", "deepening", "thickColor", "edgeDarkening", "sheen", "sheenColor", "shimmer"]);
const PAPER_KEYS = new Set(["fibres", "strands", "laid", "toothSize", "tooth", "pressing", "fibreLength", "fibreWidth", "fibreAlignment"]);

function byId(id) {
  return document.getElementById(id);
}

/** How long the note stays once its line is finished. */
const NOTE_LINGERS_MS = 200;
/** In WebGL, how long the note shows at least, and the times of its swipes in style.css, so that it does not go halfway through one. */
const LEAST_NOTE_MS = 1500;
const TURN_MS = 1600;
const SWIPE_MS = 1010;

function wait(milliseconds) {
  return new Promise((resolve) => { setTimeout(resolve, milliseconds); });
}

/** Lets the browser show what changed before a script keeps it busy. A page in the background gets no frames. */
function waitForPaint() {
  return Promise.race([new Promise((resolve) => { requestAnimationFrame(() => setTimeout(resolve)); }), wait(100)]);
}

/** Also brings out the paper, which style.css keeps back while the note is there. */
function hideCompiling() {
  byId("compiling").hidden = true;
}

function showProblem(message) {
  hideCompiling();
  byId("problem").hidden = false;
  byId("problem-text").textContent = message;
}

/** A dot has a single point, so the pen gets somewhere to go. */
function listLinePoints({ points }) {
  const [first] = points;

  return points.length === 1 ? [first, { x: first.x + DOT_MM, y: first.y }] : points;
}

export class Playground {
  constructor(gl, canvas, settings = chooseSettings(loadSettings(), location.hash), mode = gl ? "webgl" : "svg") {
    this.gl = gl;
    this.canvas = canvas;
    this.svg = mode === "svg";
    if (settings.wetTool === "smudge") {
      settings.pen = "smudge";
      settings.wetTool = "none";
    }

    this.settings = settings;
    this.toolSettings = this.settings;
    /** What the pen in use keeps from before a preset was chosen, or null if it follows the settings. */
    this.tool = null;
    /** The same for the pen that wrote last, whose ink can still change its looks. */
    this.lastTool = null;
    this.medium = PENS[this.settings.pen];
    this.lastMedium = this.medium;

    if (this.svg) {
      this.simulation = null;
      this.renderer = null;
      this.overlay = null;
      this.timer = null;
      this.svgScene = new SvgScene(canvas, () => {
        this.redrawAll = true;
        this.needsDrawing = true;
      });
    } else {
      this.simulation = new InkSimulation(gl);
      this.simulation.recording = new SheetRecording();
      this.renderer = new SceneRenderer(gl, () => {
        this.redrawAll = true;
        this.needsDrawing = true;
      });
      this.overlay = new ModelOverlay(gl);
      this.timer = new FrameTimer(gl);
      this.svgScene = null;
    }

    this.webPage = new WebPage({ stage: document.querySelector(".stage"), content: byId("web-page"), lightCanvas: byId("light-layer") });
    this.reducedMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    this.automaticQuality = new AutomaticQuality();
    this.graph = new MotionGraph(byId("motion-graph"));
    this.lineGraph = new LineGraph(byId("line-graph"));
    this.learnedHandwriting = new LearnedHandwriting(() => {
      if (this.settings.content !== "text" || this.settings.letters === "own") {
        return;
      }

      if (this.opened) {
        this.planPerformance();
      } else {
        this.restart({ fade: false });
      }
    });
    this.tip = { x: 0, y: 0 };
    this.page = this.measurePage();

    this.seed = 7;
    this.playing = true;
    this.time = 0;
    this.finishedFor = 0;
    this.freshSheet = null;
    /** True while the sheet is a saved drawing, which a hand that is still loading must not write again. */
    this.opened = false;
    this.view = { x: 0, y: 0 };
    this.shownView = { x: 0, y: 0, zoom: this.settings.zoom };
    this.freehand = null;
    this.drawnLines = [];
    /** The lines drawn with the pointer since the last replay, kept for the SVG export while they are not in the performance. */
    this.freehandStrokes = [];
    this.freehandClock = 0;
    this.freehandRun = null;
    /** True on a new sheet for your own lines. The last ones are kept until you draw, so that they can still be replayed. */
    this.blank = false;
    this.penSpeed = 0;
    this.penPressure = 0;
    this.frameIntervalMilliseconds = 16.7;
    this.frameCpuMilliseconds = 0;
    this.frameHistory = new FrameHistory();
    /** In mm above the paper, or null when a mouse or finger moves the pen and nothing says how high it is. */
    this.penHeight = 0;
    /** Degrees from how the pen is usually held. */
    this.penTurn = 0;
    this.penDirection = { x: 1, y: 0 };
    this.line = null;
    this.redrawAll = true;
    this.needsDrawing = true;
    /** True while the graphics card still compiles what the first ink needs. */
    this.inkIsWaiting = false;

    this.applyQuality();
    this.applySurface();
    watchPagePalette(this.settings);
    this.planPerformance();
    this.history = this.svg ? null : new HistoryStack({
      limit: 256,
      dispose: (state) => this.disposeHistoryState(state),
    });
    this.historyState = null;
    this.historyPrevious = null;
    this.historyDirtyTiles = new Set();
    this.lastStrokeEndedAt = -Infinity;
    this.historyTimer = null;
    this.historyScheduled = false;
    this.historyJob = null;
    this.historyJobTimer = null;
    this.historyJobIdle = null;
    this.historyJobCancel = null;
    this.gpuHistoryBudget = 0;
    this.updateHistoryBudget();
    this.onHistoryChange = null;
    this.updateHistoryButtons();
  }

  updateHistoryButtons() {
    this.onHistoryChange?.();
  }

  updateHistoryBudget() {
    if (!this.history) {
      return;
    }

    const mb = 1024 * 1024;
    const estimate = estimateGpuSnapshotBytes(this.simulation);
    const override = Number(this.settings.undoBuffer);
    const overrideBytes = Number.isFinite(override) && override > 0 ? override * 1024 * mb : 0;
    // Expected graphics memory at each quality: low 6 GB, medium 8 GB, high 12 GB, ultra/finest 16 GB.
    // Keep 15% for undo history, but always enough for three undo entries plus the cached current state.
    const vramGb = { low: 6, medium: 8, high: 12, ultra: 16, finest: 16 }[this.qualityName] ?? 8;

    this.gpuHistoryBudget = overrideBytes > 0
      ? overrideBytes
      : Math.max(vramGb * 1024 * mb * 0.15, estimate * 4.25);
    this.history.limit = 256;
  }

  disposeHistoryState(state) {
    if (state?.gpu && state.ink === this.historyPrevious) {
      this.historyPrevious = null;
    }

    if (this.historyState === state) {
      this.historyState = null;
    }

    if (state?.gpu && this.simulation) {
      deleteGpuInk(this.simulation, state.ink);
    }
  }

  resetHistoryTiles({ dropCache = true } = {}) {
    this.cancelHistoryJob();
    this.historyPrevious = null;
    this.historyDirtyTiles.clear();

    if (!dropCache) {
      return;
    }

    const cached = this.historyState;

    this.historyState = null;

    if (cached?.gpu && this.simulation && this.history &&
        !this.history.undoEntries.some((entry) => entry.state === cached) &&
        !this.history.redoEntries.some((entry) => entry.state === cached)) {
      deleteGpuInk(this.simulation, cached.ink);
    }
  }

  markHistoryDirty(area) {
    if (this.simulation) {
      addTilesForArea(this.simulation, area, this.historyDirtyTiles);
    }
  }

  markAllHistoryDirty() {
    if (this.simulation) {
      addAllTiles(this.simulation, this.historyDirtyTiles);
    }
  }

  clearHistoryJobHandle() {
    if (this.historyJobTimer !== null) {
      clearTimeout(this.historyJobTimer);
      this.historyJobTimer = null;
    }

    if (this.historyJobIdle !== null) {
      if (typeof cancelIdleCallback === "function") {
        cancelIdleCallback(this.historyJobIdle);
      }
      this.historyJobIdle = null;
    }

    if (this.historyJobCancel !== null) {
      this.historyJobCancel();
      this.historyJobCancel = null;
    }
  }

  cancelHistoryJob() {
    if (!this.historyJob) {
      this.clearHistoryJobHandle();
      return;
    }

    const task = this.historyJob;

    this.historyJob = null;
    this.clearHistoryJobHandle();
    cancelGpuSnapshot(task.job);

    // The tiles that snapshot was going to copy are still changed relative to the previous cached
    // snapshot, so whoever cancels it (a new stroke, a newer snapshot) must capture them next time.
    if (task.dirtyTiles) {
      for (const tile of task.dirtyTiles) {
        this.historyDirtyTiles.add(tile);
      }
    }
  }

  adoptHistorySnapshot(task, ink) {
    const previous = task.previousCache;

    this.historyState = { gpu: true, ink, drawnLines: task.drawnLines, blank: task.blank };
    this.historyPrevious = ink;

    if (previous?.gpu && previous !== this.historyState && this.simulation &&
        !this.history.undoEntries.some((entry) => entry.state === previous) &&
        !this.history.redoEntries.some((entry) => entry.state === previous)) {
      deleteGpuInk(this.simulation, previous.ink);
    }

    this.trimHistory();
  }

  scheduleHistoryJobStep(task) {
    if (this.historyJob !== task) {
      return;
    }

    this.clearHistoryJobHandle();

    const run = () => {
      this.historyJobCancel = null;
      this.runHistoryJobStep(task, null);
    };

    // Timers are clamped to 4 ms once nested, which stretches a sliced snapshot into a long pause. A
    // message task yields to the frame without that clamp, so tiles finish within the 150 ms stroke pause.
    if (typeof MessageChannel === "function") {
      const channel = new MessageChannel();
      let cancelled = false;

      channel.port1.onmessage = () => {
        channel.port1.close();
        channel.port2.close();

        if (!cancelled) {
          run();
        }
      };
      channel.port2.postMessage(null);
      this.historyJobCancel = () => {
        cancelled = true;
        channel.port1.close();
        channel.port2.close();
      };
    } else {
      const timer = setTimeout(run, 0);

      this.historyJobCancel = () => clearTimeout(timer);
    }
  }

  runHistoryJobStep(task, deadline) {
    if (this.historyJob !== task) {
      return;
    }

    if (this.freehand?.down) {
      this.scheduleHistoryJobStep(task);
      return;
    }

    const budget = deadline ? Math.max(1, Math.min(4, deadline.timeRemaining())) : this.simulation?.gl?.isWebGpu ? 1.5 : 3;
    let done = false;

    try {
      done = stepGpuSnapshot(task.job, budget);
    } catch {
      this.historyJob = null;
      this.clearHistoryJobHandle();
      return;
    }

    if (!done) {
      this.scheduleHistoryJobStep(task);
      return;
    }

    this.historyJob = null;
    this.clearHistoryJobHandle();
    this.adoptHistorySnapshot(task, task.job.ink);
  }

  flushHistoryJob() {
    if (!this.historyJob) {
      return;
    }

    const task = this.historyJob;

    this.historyJob = null;
    this.clearHistoryJobHandle();

    let ink;

    try {
      ink = finishGpuSnapshot(task.job);
    } catch {
      return;
    }

    this.adoptHistorySnapshot(task, ink);
  }

  trimHistory() {
    if (!this.history || this.svg) {
      return;
    }

    const gpuEntries = [...this.history.undoEntries, ...this.history.redoEntries].filter((entry) => entry.state?.gpu);

    while (gpuEntries.length > 3 && this.simulation.historyBytes > this.gpuHistoryBudget) {
      this.history.remove(gpuEntries.shift());
    }

    this.history.trim();
  }

  scheduleHistorySnapshot(delay = HISTORY_PAUSE_MS) {
    if (this.svg || !this.simulation) {
      return;
    }

    // An unfinished snapshot is of a state the new one is about to replace (the sheet has changed since);
    // drop it instead of finishing its copies synchronously here, which would stall the stroke for tens of ms.
    if (this.historyJob) {
      this.cancelHistoryJob();
    }

    clearTimeout(this.historyTimer);
    this.historyTimer = setTimeout(() => {
      if (this.svg || !this.simulation || this.freehand?.down) {
        return;
      }

      // The last line is not on the sheet yet, so a snapshot would miss it.
      if (this.inkIsWaiting && this.simulation.stampCount > 0) {
        this.scheduleHistorySnapshot();
        return;
      }

      const previousCache = this.historyState;
      const drawnLines = structuredClone(this.drawnLines);
      const blank = this.blank;
      const dirtyTiles = this.historyDirtyTiles;
      let job;

      try {
        job = beginGpuSnapshot(this.simulation, {
          previous: this.historyPrevious,
          dirtyTiles,
        });
      } catch {
        return;
      }

      this.historyDirtyTiles = new Set();

      if (job.done) {
        this.adoptHistorySnapshot({ previousCache, drawnLines, blank }, job.ink);
        return;
      }

      const task = { job, previousCache, drawnLines, blank, dirtyTiles };

      this.historyJob = task;
      this.scheduleHistoryJobStep(task);
    }, delay);
  }

  takeHistoryState() {
    if (this.svg || !this.simulation) {
      return null;
    }

    try {
      const ink = takeGpuInk(this.simulation, {
        previous: this.historyPrevious,
        dirtyTiles: this.historyDirtyTiles,
      });

      this.historyPrevious = ink;
      this.historyDirtyTiles.clear();
      return {
        gpu: true,
        ink,
        drawnLines: structuredClone(this.drawnLines),
        blank: this.blank,
      };
    } catch {
      this.historyPrevious = null;
      this.historyDirtyTiles.clear();
      return null;
    }
  }

  /** The snapshot just kept for the current sheet, or a fresh one when none is ready yet. */
  takeCurrentHistoryState() {
    this.flushHistoryJob();
    const cached = this.historyState;

    this.historyState = null;

    if (cached?.gpu && cached.ink?.tiled) {
      this.historyPrevious = cached.ink;
    }

    const current = this.takeHistoryState();

    if (cached?.gpu && cached.ink !== current?.ink && this.simulation &&
        !this.history.undoEntries.some((entry) => entry.state === cached) &&
        !this.history.redoEntries.some((entry) => entry.state === cached)) {
      deleteGpuInk(this.simulation, cached.ink);
    }

    return current;
  }

  /** Saves the state before a drawing action, so undo can return to it. */
  rememberHistory({ coalesce = true } = {}) {
    if (this.svg || !this.simulation || !this.history) {
      return;
    }

    clearTimeout(this.historyTimer);

    const state = this.historyState;

    this.historyState = null;

    if (state) {
      // A snapshot still running belongs to the state after this one; it cannot keep reading the live
      // sheet while the new stroke changes it, so drop it and let this cached state stand.
      if (this.historyJob) {
        this.cancelHistoryJob();
      }

      this.history.remember("Stroke", state);
      this.updateHistoryButtons();
      return;
    }

    if (this.historyJob) {
      // The previous stroke's snapshot has not finished yet. Do not finish its tile copies synchronously
      // (that is the 50 ms stall on stroke start): merge this stroke into the earlier undo step instead,
      // and let one fresh snapshot at its end cover both.
      this.cancelHistoryJob();

      if (!coalesce) {
        const fresh = this.takeHistoryState();

        if (fresh) {
          this.history.remember("Stroke", fresh);
          this.updateHistoryButtons();
        }
      }

      return;
    }

    if (coalesce && performance.now() - this.lastStrokeEndedAt < HISTORY_PAUSE_MS) {
      return;
    }

    if (coalesce && this.simulation.gl?.isWebGpu) {
      // A blank sheet is cheap to snapshot synchronously; larger sheets let the stroke finish and schedule a
      // background snapshot instead, so pointerdown does not stall allocating hundreds of tile textures.
      const blank = !this.simulation.inkedTiles.inked.some((value) => value !== 0);
      if (blank) {
        const fresh = this.takeHistoryState();
        if (fresh) {
          this.history.remember("Stroke", fresh);
          this.updateHistoryButtons();
        }
      }
      return;
    }

    const fresh = this.takeHistoryState();

    if (fresh) {
      this.history.remember("Stroke", fresh);
      this.updateHistoryButtons();
    }
  }

  restoreHistory(state, fromInk = null) {
    if (!state?.gpu || this.svg || !this.simulation) {
      return false;
    }

    this.finishFreehandLine();
    putGpuInkBack(this.simulation, state.ink, fromInk);

    this.drawnLines = structuredClone(state.drawnLines);
    this.blank = state.blank;
    this.freehand = null;
    this.freshSheet = null;
    this.changedArea = null;
    this.redrawAll = true;
    this.needsDrawing = true;
    clearTimeout(this.historyTimer);

    // The restored snapshot was popped out of the history, so it is now the cached state of the sheet.
    this.historyState = state;
    this.historyPrevious = state.ink?.tiled ? state.ink : null;
    this.historyDirtyTiles.clear();
    this.updateHistoryButtons();
    return true;
  }

  undo() {
    if (this.svg || !this.simulation || !this.history?.canUndo) {
      return false;
    }

    const current = this.takeCurrentHistoryState();

    if (!current) {
      return false;
    }

    const target = this.history.undo(current);

    return this.restoreHistory(target, current.ink);
  }

  redo() {
    if (this.svg || !this.simulation || !this.history?.canRedo) {
      return false;
    }

    const current = this.takeCurrentHistoryState();

    if (!current) {
      return false;
    }

    const target = this.history.redo(current);

    return this.restoreHistory(target, current.ink);
  }

  get qualityName() {
    return this.settings.quality === "auto" ? this.automaticQuality.level : this.settings.quality;
  }

  get quality() {
    return QUALITY_LEVELS[this.qualityName];
  }

  /** True from the first mark to the last of a text, an example, a replay or a calligraphy line, even while paused. */
  get isPlayingPen() {
    if (this.freehand) {
      return this.freehand.calligraphy?.isOnPaper ?? false;
    }

    return !this.blank && this.time > 0 && this.time < this.playedDuration;
  }

  /** The highlighter's part is always planned, so it can be switched on after the writing is done. */
  get playedDuration() {
    const { highlightWords } = this.settings;

    return highlightWords ? this.performance.duration : this.performance.highlightFrom;
  }

  measurePage() {
    const aspect = Math.max(1, this.canvas.clientWidth) / Math.max(1, this.canvas.clientHeight);
    const width = Math.max(SMALLEST_PAGE.width, SMALLEST_PAGE.height * aspect);

    return { width, height: width / aspect };
  }

  /** Cuts a new sheet when the window changes shape, then draws the same thing again. */
  fitPage() {
    const page = this.measurePage();

    if (Math.abs(page.width - this.page.width) + Math.abs(page.height - this.page.height) < 1) {
      return;
    }

    this.page = page;
    this.applyQuality();
    this.restart({ fade: false });
    if (this.gl?.isWebGpu && this.renderer) this.draw();
  }

  /** Compiles what the pens need ahead of time, so that the first line does not stop the page. */
  async rehearsePens() {
    this.inkIsWaiting = true;
    let progress = null;

    try {
      const { rehearsePens } = await import("./rehearse-pens.js");
      const { gl, simulation, renderer, settings } = this;

      progress = await this.startProgress();

      const { ready, finished } = rehearsePens({ gl, simulation, renderer, settings, describeScene: () => this.describeScene(), sooner: progress?.prepare() });

      finished.catch((error) => console.warn("Not every pen could be rehearsed; the first line of some may lag.", error));
      await ready;
    } catch (error) {
      console.warn("The pens could not be rehearsed; the first line may lag.", error);
    } finally {
      await progress?.finish();
      await wait(NOTE_LINGERS_MS);
      // The writing starts once its paper can be seen.
      this.inkIsWaiting = false;
      hideCompiling();
    }
  }

  /** The note with the highlighter, for while shaders compile. WebGL compiles in one go, so there the line is written before that, and only uncovered meanwhile. */
  async startProgress() {
    const element = byId("compiling");

    try {
      if (this.gl.isWebGpu) {
        const { HighlightedProgress } = await import("../webgpu/highlighted-progress.js");

        return new HighlightedProgress(this.gl, this.simulation, element, this.settings, { still: this.reducedMotion });
      }

      const { describeNote, drawInkedNote, drawNote } = await import("./sticky-note.js");
      const note = describeNote(element, this.settings);

      drawNote(this.gl, this.simulation, note);
      await waitForPaint();
      drawInkedNote(this.gl, this.simulation, note);
      element.classList.add("looping");
      await waitForPaint();
    } catch (error) {
      console.warn("The highlighter could not draw the progress bar.", error);
    } finally {
      if (!this.gl.isWebGpu) {
        this.redrawAll = true;
        this.draw();
      }
    }

    const shown = performance.now();

    return {
      prepare: () => null,
      finish() {
        const passed = performance.now() - shown;
        const turns = Math.ceil((Math.max(passed, LEAST_NOTE_MS) - SWIPE_MS) / TURN_MS);

        return wait(turns * TURN_MS + SWIPE_MS - passed);
      },
    };
  }

  /** Keeps the view on the sheet. */
  limitView(view, zoom) {
    const reachX = (this.page.width / 2) * (1 - 1 / zoom);
    const reachY = (this.page.height / 2) * (1 - 1 / zoom);

    return {
      x: Math.max(-reachX, Math.min(reachX, view.x)),
      y: Math.max(-reachY, Math.min(reachY, view.y)),
    };
  }

  applyQuality() {
    if (this.svg) {
      this.redrawAll = true;
      this.resizeCanvas();

      return;
    }

    const oldWidth = this.simulation.width;
    const oldHeight = this.simulation.height;
    const oldPageWidth = this.simulation.page?.width;
    const oldPageHeight = this.simulation.page?.height;

    this.simulation.setSheet(this.page, this.quality.detail);
    this.simulation.makePaper(this.settings);
    this.redrawAll = true;
    this.resizeCanvas();
    this.updateHistoryBudget();

    if (this.history && (oldWidth !== this.simulation.width || oldHeight !== this.simulation.height ||
        (oldPageWidth !== undefined && (oldPageWidth !== this.page.width || oldPageHeight !== this.page.height)))) {
      this.cancelHistoryJob();
      this.history.clear();
      const cached = this.historyState;

      this.historyState = null;
      if (cached?.gpu && this.simulation) {
        deleteGpuInk(this.simulation, cached.ink);
      }
      this.resetHistoryTiles({ dropCache: false });
      this.historyScheduled = false;
      this.updateHistoryButtons();
    }
  }

  resizeCanvas() {
    const { canvas } = this;
    const cssWidth = Math.max(1, canvas.clientWidth);
    const cssHeight = Math.max(1, canvas.clientHeight);
    const wanted = window.devicePixelRatio || 1;
    // The SVG preview is cheap, but not free: two device pixels for each CSS pixel is plenty, while the pen
    // writes and while the view moves. It never drops below that to buy frames.
    const affordable = this.svg ? Math.min(wanted, SVG_MAX_SCALE) : Math.sqrt((this.quality.megapixels * 1e6) / (cssWidth * cssHeight));
    const scale = Math.min(wanted, affordable);
    const width = Math.round(cssWidth * scale);
    const height = Math.round(cssHeight * scale);

    if (this.svg && this.svgScene?.compositor && (canvas.width !== width || canvas.height !== height)) {
      // A canvas handed to the compositor cannot be resized. Keep its backing store and let CSS scale it; a
      // new size is redrawn once at the new logical size, not resized every frame.
      if (this.svgDesiredSize !== `${width}x${height}`) {
        this.svgDesiredSize = `${width}x${height}`;
        this.needsDrawing = true;
      }

      return;
    }

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      this.needsDrawing = true;
    }
  }

  get overWebPage() {
    return this.settings.surface === "web";
  }

  applySurface() {
    this.webPage.show(this.overWebPage);
    applyPagePalette(this.settings);

    if (this.overWebPage) {
      this.webPage.follow(this.shownView, this.page);
      this.settings.highlightWidth = Math.min(this.settings.highlightWidth, WIDEST_WEB_HIGHLIGHT_MM);
    }
  }

  /** Writes the text in the chosen hand. The sheet stays empty until a learned hand is ready. */
  writeText(page) {
    const { settings } = this;

    if (settings.letters === "own") {
      return layOutHandwriting(settings.text, settings, page, this.seed);
    }

    const learnedWords = this.learnedHandwriting.find(settings.text, settings.letters);

    return learnedWords ? layOutHandwriting(settings.text, settings, page, this.seed, learnedWords) : [];
  }

  writeInNoteArea() {
    const area = this.webPage.findNoteArea(this.page);
    const size = {
      width: area.right - area.left + HANDWRITING_MARGIN_MM * 2,
      height: area.top - area.bottom + HANDWRITING_MARGIN_MM * 2,
    };
    const paths = this.writeText(size);

    for (const path of paths) {
      for (let index = 0; index < path.xs.length; index += 1) {
        path.xs[index] += (area.left + area.right) / 2;
        path.ys[index] += (area.top + area.bottom) / 2;
      }
    }

    return paths;
  }

  planPerformance() {
    const { settings } = this;
    let paths;
    let sweeps = [];

    if (settings.content === "sketch") {
      paths = layOutExample(settings.sketch, this.seed);
    } else if (settings.content === "freehand") {
      paths = [];

      for (const line of this.blank ? [] : this.drawnLines) {
        // A pen that was lifted at once, such as to move the view with two fingers, left nothing.
        if (line.points.length === 0) {
          continue;
        }

        paths.push(createPenPath(listLinePoints(line), { pressureSeed: 5 + paths.length, detail: 5, tool: line.tool }));
      }
    } else if (this.overWebPage) {
      paths = this.writeInNoteArea();
      sweeps = layOutHighlights(this.webPage.findWords(this.page), settings, this.seed);
    } else {
      paths = this.writeText(this.page);
      sweeps = layOutHighlights(listWords(paths), settings, this.seed);
    }

    const writing = performPaths(paths, settings, this.page, this.seed, {
      calligraphic: settings.calligraphy && settings.content === "text",
    });
    const steadyHand = { ...settings, pace: settings.pace * 0.6, pressureVariation: 0, looseness: 0 };

    this.usePerformance(joinPerformances(writing, performPaths(sweeps, steadyHand, this.page, this.seed + 1)));
  }

  /** The performance on the sheet: what the hand plans to draw, which either renderer can draw or run again. */
  usePerformance(performance) {
    this.performance = performance;
    this.tremor = createTremor(this.seed);
    this.svgScene?.setPlanned(performance, this.settings);
    // Planned writing now says what is on the sheet; the pointer's own lines only matter until it is planned.
    this.freehandStrokes = [];
    this.freehandClock = 0;
    this.freehandRun = null;
  }

  /** Starts again on a clean sheet. */
  restart({ fade = true, newVariation = false } = {}) {
    if (newVariation) {
      this.seed += 1;
    }

    clearTimeout(this.replanTimer);
    this.svgScene?.reset();
    this.planPerformance();
    this.toolSettings = this.settings;
    this.time = 0;
    this.finishedFor = 0;
    this.playing = true;
    this.freehand = null;
    this.opened = false;
    this.resetHistoryTiles();

    if (fade && !this.svg) {
      this.freshSheet = { elapsed: 0 };
    } else {
      this.freshSheet = null;
      this.simulation?.clear();
    }

    this.redrawAll = true;
    this.needsDrawing = true;
  }

  /** Ends the fade to a clean sheet at once, so that nothing new lands on the old ink. */
  layFreshSheet() {
    if (this.freshSheet) {
      this.freshSheet = null;
      this.simulation?.clear();
      this.resetHistoryTiles();
      this.redrawAll = true;
      this.needsDrawing = true;

      // A blank sheet's GPU snapshot is instant and has no tiles. Cache it now so the first stroke
      // on a new sheet gets its own undo step even if drawn before the fade finishes.
      if (!this.svg && this.simulation && this.history) {
        const fresh = this.takeHistoryState();
        if (fresh) {
          this.historyState = fresh;
          this.historyScheduled = true;
        }
      }
    }
  }

  startNewSheet() {
    this.rememberHistory({ coalesce: false });
    this.blank = this.settings.content === "freehand";
    this.restart({ newVariation: true });
    this.scheduleHistorySnapshot(600);
  }

  replayLines() {
    this.blank = false;
    this.restart({ newVariation: true });
  }

  /** A copy of everything needed to carry on with this sheet later, or to make it again. The ink itself is slow to copy. */
  takeDrawing({ withInk }) {
    this.layFreshSheet();
    this.writeWaitingLines();

    const { settings, page, seed, time, view, shownView, tip, freehand, drawnLines, tool, lastTool, simulation, performance } = this;

    return structuredClone({
      settings,
      page,
      shownView,
      quality: this.qualityName,
      seed,
      time: freehand ? Infinity : time,
      view,
      tip,
      drawnLines: this.blank ? [] : drawnLines,
      tool,
      lastTool,
      highlightedLast: this.lastMedium === highlighter,
      // What the hand planned to draw: the SVG renderer draws it, and the simulation can run it again, so a
      // drawing kept without ink can still be opened.
      performance,
      recording: simulation?.recording.complete ? simulation.recording.take() : null,
      webGpu: Boolean(simulation?.gl?.isWebGpu),
      // WebGPU ink is read back asynchronously by the save path; this synchronous copy is for WebGL.
      ink: !withInk || !simulation || simulation.gl?.isWebGpu ? null : takeInk(simulation),
    });
  }

  /** Puts a saved drawing back on the sheet, with whichever renderer the page uses. */
  async openDrawing(drawing) {
    const { settings: savedSettings, quality: savedQuality, seed, time, view, tip, drawnLines, tool, lastTool, highlightedLast, recording, ink, page: savedPage, performance, usePerformance: useSavedPerformance } = updateOlderDrawing(drawing);
    const settings = updateOlderView(savedSettings);
    // Ink saved on a finer grid would lose its detail on this one.
    const finer = Boolean(ink) && QUALITY_LEVELS[savedQuality]?.detail > this.quality.detail;
    const quality = finer ? savedQuality : this.settings.quality;
    const page = ink?.page ?? savedPage ?? this.page;
    const samePage = Math.abs(page.width - this.page.width) + Math.abs(page.height - this.page.height) < 1;

    // Repeat would soon swap the drawing for a fresh one.
    Object.assign(this.settings, DEFAULT_SETTINGS, settings, { quality, loop: false });
    clearTimeout(this.replanTimer);

    this.seed = seed;
    this.drawnLines = drawnLines;
    this.blank = false;
    this.tool = tool;
    this.lastTool = lastTool;
    this.toolSettings = this.describeTool(tool);
    this.lastMedium = highlightedLast ? highlighter : PENS[this.describeTool(lastTool).pen];
    this.medium = this.lastMedium;
    this.freehand = null;
    this.freshSheet = null;
    this.opened = true;
    this.playing = true;
    this.finishedFor = 0;
    this.view = this.limitView(view, this.settings.zoom);
    this.tip = tip;

    this.applySurface();

    // Nothing of the sheet before this one belongs on its scene: its settled ink and the pointer's live strokes.
    this.svgScene?.reset();

    // The saved performance is the drawing itself, which is what the SVG renderer has to draw. The pointer's
    // own lines were not in the plan when it was kept, so a drawing of them is planned again from them; the
    // simulation plans from the settings as it always has, and puts its ink back instead.
    if (performance && ((this.svg && this.settings.content !== "freehand") || useSavedPerformance)) {
      this.usePerformance(performance);
    } else {
      this.planPerformance();
    }

    // Text is laid out to fit the sheet, so on another size the pen would carry on in the wrong place.
    // A performance rebuilt from an exported file is already laid out on its own page, so it keeps its time.
    this.time = samePage || useSavedPerformance ? time : Infinity;

    if (settings.quality === "auto") {
      this.automaticQuality = new AutomaticQuality();
    }
    this.applyQuality();
    this.redrawAll = true;
    this.needsDrawing = true;

    if (this.svg) {
      // The SVG renderer has no ink to put back: it draws the performance it has, up to the sheet's time.
      this.svgScene.seek(this.time);
    } else if (ink) {
      putInkBack(this.simulation, ink);
      this.simulation.recording.resume(recording);
    } else {
      // Kept by the SVG renderer, which has no ink: run the pen over the sheet again to make it.
      await replayPerformance(this.simulation, this.performance, this.settings, this.quality, this.time, { fast: useSavedPerformance });
    }

    saveSettings(this.settings);

    if (this.gl?.isWebGpu && this.renderer) {
      this.draw();
    }
  }

  /** Gives a calligraphy piece the nib it needs, and gives you your own back afterwards. */
  pickUpPen() {
    const { settings } = this;
    const examplePen = settings.content === "sketch" ? (findExample(settings.sketch).pen ?? {}) : {};

    Object.assign(settings, settings.ownPen);
    settings.ownPen = {};

    for (const [key, value] of Object.entries(examplePen)) {
      settings.ownPen[key] = settings[key];
      settings[key] = value;
    }

    this.needsDrawing = true;
    saveSettings(settings);
  }

  /** What is already drawn stays with the pen that drew it. Call this before the settings turn into another pen. */
  putPenAway() {
    const tool = keepPen(this.settings);

    this.writeWaitingLines();

    for (const line of this.drawnLines) {
      line.tool ??= tool;
    }

    this.lastTool ??= tool;
  }

  /** Swaps pen and ink, and leaves the sheet and what is on it. Writing under way goes on with the new pen. */
  applyPen(preset) {
    const { settings } = this;

    this.putPenAway();
    Object.assign(settings, settings.ownPen);

    for (const key of PEN_PRESET_KEYS) {
      settings[key] = preset.values[key] ?? DEFAULT_SETTINGS[key];
    }

    settings.ownPen = {};
    this.pickUpPen();
    this.applySurface();
    this.finishedFor = 0;
    this.redrawAll = true;
    this.svgScene?.setPlanned(this.performance, settings);
    saveSettings(settings);
  }

  /** Swaps the sheet under the ink, and leaves the pen and what it wrote. */
  applyPaper(preset) {
    const { settings } = this;

    for (const key of PAPER_PRESET_KEYS) {
      settings[key] = preset.values[key] ?? DEFAULT_SETTINGS[key];
    }

    this.simulation?.makePaper(settings);
    this.redrawAll = true;
    this.svgScene?.setPlanned(this.performance, settings);

    // Over a web page there is no sheet to see.
    this.change("surface", "paper", { restarts: this.overWebPage });
  }

  needsWritingAgain(key) {
    const { content, calligraphy } = this.settings;

    if (content === "text" && (key === "calligraphy" || (calligraphy && CALLIGRAPHY_KEYS.has(key)))) {
      return true;
    }

    return REPLAN_KEYS.has(key);
  }

  change(key, value, { restarts = this.needsWritingAgain(key) } = {}) {
    if (key === "pen") {
      this.putPenAway();
    }

    this.settings[key] = value;

    if (key === "paperColor") {
      applyPagePalette(this.settings);
    }

    if (PAPER_KEYS.has(key)) {
      this.simulation?.makePaper(this.settings);
      this.redrawAll = true;
    }

    if (INK_LOOK_KEYS.has(key)) {
      this.redrawAll = true;
    }

    if (this.svg && (PAPER_KEYS.has(key) || INK_LOOK_KEYS.has(key))) {
      this.svgScene.setPlanned(this.performance, this.settings);
    }

    if (key === "renderer") {
      // The two backends keep different state; start the page again with the new one.
      rememberForReload(this.settings);
      location.reload();

      return;
    }

    if (key === "quality") {
      this.automaticQuality = new AutomaticQuality();
      this.applyQuality();
    }

    if (key === "undoBuffer") {
      this.updateHistoryBudget();
      this.trimHistory();
    }

    if (key === "surface") {
      this.applySurface();
    }

    if (key === "highlightWords") {
      this.finishedFor = 0;
    }

    if (restarts) {
      // Wait for the slider or typing to settle before starting the page again.
      clearTimeout(this.replanTimer);
      this.replanTimer = setTimeout(() => this.restart(), 350);
    }

    this.needsDrawing = true;
    saveSettings(this.settings);

    if (key === "quality" && this.gl?.isWebGpu && this.renderer && this.performance) {
      this.draw();
    }
  }

  /** Swaps every setting at once and starts on a clean sheet. */
  useSettings(settings) {
    const rendererChanged = settings.renderer !== this.settings.renderer;

    Object.assign(this.settings, settings);

    if (rendererChanged) {
      // The two backends keep different state; start the page again with the new one.
      rememberForReload(this.settings);
      location.reload();

      return;
    }

    this.view = { x: 0, y: 0 };
    this.applySurface();
    this.simulation?.makePaper(this.settings);
    this.change("quality", settings.quality);
    this.restart();
  }

  describeTool(tool) {
    return tool ? { ...this.settings, ...tool } : this.settings;
  }

  /** Once another pen touches the sheet, the ink already there stops following the settings. */
  keepEarlierInk() {
    if (!this.simulation || this.simulation.stampCount === 0) {
      return;
    }

    if (this.tool !== this.lastTool) {
      const previous = this.describeTool(this.lastTool);
      const current = this.describeTool(this.tool);
      const sameLook = this.lastMedium === this.medium && JSON.stringify(keepPen(previous)) === JSON.stringify(keepPen(current));

      if (!sameLook) {
        this.simulation.keepInk(previous, describeInkPhysics(previous), this.lastMedium.delivery(previous));
        this.markAllHistoryDirty();
        this.redrawAll = true;
      }

      this.lastTool = this.tool;
    }

    this.lastMedium = this.medium;
  }

  /** The settings for the line being drawn, and when the hand next changes ink or nib. */
  findTool(time) {
    let held = null;

    for (const { from, tool } of this.performance.tools) {
      if (from > time) {
        return { tool: held, until: from };
      }

      held = tool;
    }

    return { tool: held, until: Infinity };
  }

  putPenDown(fromX, fromY, toX, toY, seconds, pressure, turn = 0) {
    this.recordFreehandSegment(fromX, fromY, toX, toY, seconds, pressure, turn);

    if (this.svg) {
      // The hand's writing is already planned as strokes; only the lines you draw yourself arrive here.
      if (this.freehand) {
        this.svgScene.penDown({ x: fromX, y: fromY }, { x: toX, y: toY }, seconds, pressure, this.toolSettings, this.medium, turn);
      }

      return;
    }

    const footprint = findFootprint(this.medium, this.toolSettings, pressure, turn);

    putPenDown(this.simulation, footprint, { x: fromX, y: fromY }, { x: toX, y: toY }, seconds, pressure);
  }

  /** Starts a stroke for the export, timed after what the planned hand has already done. */
  beginFreehandStroke() {
    this.freehandClock = Math.max(this.freehandClock, this.performance?.duration ?? 0);
    this.freehandRun = { start: this.freehandClock, settings: { ...this.settings }, medium: this.medium, segments: [] };
    this.freehandStrokes.push(this.freehandRun);
  }

  /** Keeps a piece of a pointer's line for the SVG export, with the period of time and pressure it had. */
  recordFreehandSegment(fromX, fromY, toX, toY, seconds, pressure, turn) {
    if (!this.freehandRun || !(seconds > 0)) {
      return;
    }

    this.freehandRun.segments.push({
      at: this.freehandClock,
      seconds,
      from: { x: fromX, y: fromY },
      to: { x: toX, y: toY },
      pressure,
      turn,
    });
    this.freehandClock += seconds;
  }

  endFreehandStroke() {
    this.freehandRun = null;
  }

  readPerformance(time) {
    const { x, y, height, pressure, turn } = this.performance;
    const position = Math.min(x.length - 1.001, Math.max(0, time * SAMPLES_PER_SECOND));
    const index = Math.floor(position);
    const fraction = position - index;
    const shake = this.tremor(time, this.settings.tremor);

    return {
      x: x[index] + (x[index + 1] - x[index]) * fraction + shake.x,
      y: y[index] + (y[index + 1] - y[index]) * fraction + shake.y,
      height: height[index] + (height[index + 1] - height[index]) * fraction,
      pressure: pressure[index],
      turn: turn[index] + (turn[index + 1] - turn[index]) * fraction,
      touching: height[index] === 0 && height[index + 1] === 0,
    };
  }

  movePerformedPen(seconds) {
    const highlighting = this.time >= this.performance.highlightFrom;
    const { tool, until } = this.findTool(this.time);
    const end = Math.min(highlighting ? this.performance.duration : this.performance.highlightFrom, until, this.time + seconds);

    this.tool = tool;
    this.toolSettings = this.describeTool(tool);
    this.medium = highlighting ? highlighter : PENS[this.toolSettings.pen];

    if (highlighting) {
      this.toolSettings.nibWidth = this.settings.highlightWidth;
      this.toolSettings.inkColor = this.settings.highlightColor;
    }

    const step = 1 / SAMPLES_PER_SECOND;
    const first = this.readPerformance(this.time);
    let previous = first;
    let travelled = 0;

    for (let time = this.time; time < end; time += step) {
      const span = Math.min(step, end - time);
      const next = this.readPerformance(time + span);

      if (previous.touching && next.touching) {
        this.putPenDown(previous.x, previous.y, next.x, next.y, span, next.pressure, next.turn);
      }

      travelled += Math.hypot(next.x - previous.x, next.y - previous.y);
      previous = next;
    }

    this.penSpeed = seconds > 0 ? travelled / seconds : 0;
    this.penPressure = previous.touching ? previous.pressure : 0;
    this.penHeight = previous.height;
    this.penTurn = previous.turn;
    this.turnPen(previous.x - first.x, previous.y - first.y);
    this.time = end;
    this.tip = { x: previous.x, y: previous.y };
  }

  moveCalligraphyPen(seconds) {
    const { calligraphy } = this.freehand;

    if (calligraphy.waiting.length === 0) {
      this.penSpeed = 0;
      this.penPressure = 0;
      this.penHeight = null;
      return;
    }

    let travelled = 0;
    let direction = { x: 0, y: 0 };

    calligraphy.move(seconds, (from, span) => {
      this.writeCalligraphyStep(from, span);
      direction = { x: calligraphy.x - from.x, y: calligraphy.y - from.y };
      travelled += Math.hypot(direction.x, direction.y);
    });

    this.penSpeed = seconds > 0 ? travelled / seconds : 0;
    this.penPressure = calligraphy.isOnPaper ? calligraphy.pressure : 0;
    this.penHeight = calligraphy.isOnPaper ? 0 : null;
    this.penTurn = calligraphy.turn;
    this.turnPen(direction.x, direction.y);
    this.tip = { x: calligraphy.x, y: calligraphy.y };
  }

  writeCalligraphyStep(from, span) {
    const { x, y, pressure, turn } = this.freehand.calligraphy;

    this.medium = PENS[this.settings.pen];
    this.putPenDown(from.x, from.y, x, y, span, pressure, turn);
  }

  /** Finishes at once any lines that the calligraphy pen has not got to yet. */
  writeWaitingLines() {
    this.freehand?.calligraphy?.writeAll((from, span) => this.writeCalligraphyStep(from, span));
  }

  moveFreehandPen(seconds) {
    const { motion, down } = this.freehand;
    const start = { x: motion.x, y: motion.y };
    const wetTool = this.settings.wetTool === "water" || this.settings.wetTool === "blow";
    let travelled = 0;

    motion.move(seconds, (from, span) => {
      this.drawFreehandStep(from, span);
      travelled += Math.hypot(motion.x - from.x, motion.y - from.y);
    });

    if (wetTool && down && !this.svg) {
      if (this.settings.wetTool === "blow") {
        this.applyBlowStroke(start, { x: motion.x, y: motion.y }, seconds);
      } else {
        this.applyWaterStroke(start, { x: motion.x, y: motion.y }, seconds);
      }
    }

    this.penSpeed = seconds > 0 ? travelled / seconds : 0;
    this.penPressure = down ? this.freehand.pressure : 0;
    this.penHeight = down ? 0 : null;
    this.penTurn = this.freehand.penTurn ?? 0;
    this.turnPen(motion.x - start.x, motion.y - start.y);
    this.tip = { x: motion.x, y: motion.y };
  }

  drawFreehandStep(from, span) {
    const pen = this.freehand;
    const { x, y, velocityY } = pen.motion;

    pen.bearing = bearDown(pen.bearing, velocityY, span);

    // A mouse or finger cannot say how hard it presses, so the hand is made up, then shaped like any other pressure.
    const rawPressure = pen.stylusPressure ?? pressWith(this.settings, pen.bearing * this.settings.downstrokes);
    const targetPressure = pen.stylusPressure ?? pen.conditioner.shape(rawPressure);

    pen.pressure = pen.smoother.step(targetPressure, span);

    if (!pen.down) {
      return;
    }

    if (this.settings.wetTool === "water" || this.settings.wetTool === "blow") {
      return;
    }

    this.putPenDown(from.x, from.y, x, y, span, pen.pressure, pen.penTurn ?? 0);
    this.rememberPoint(0.35);
  }

  applyWaterStroke(from, to, seconds) {
    const { settings, simulation, freehand } = this;

    if (!simulation || !freehand) {
      return;
    }

    const pressure = freehand.pressure ?? 1;

    simulation.applyWetStroke({
      mode: settings.wetTool,
      from,
      to,
      seconds,
      radius: settings.wetRadius,
      amount: settings.wetStrength * (0.35 + 0.65 * pressure),
      absorbency: settings.absorbency * settings.soaking,
    });
    this.needsDrawing = true;
  }

  applyBlowStroke(from, to, seconds) {
    const { settings, simulation, freehand } = this;

    if (!simulation || !freehand) {
      return;
    }

    let end = to;
    const distance = Math.hypot(to.x - from.x, to.y - from.y);

    if (distance < 1e-3) {
      const direction = this.penDirection ?? { x: 1, y: 0 };
      end = { x: from.x + direction.x * 0.5, y: from.y + direction.y * 0.5 };
    }

    const pressure = freehand.pressure ?? 1;

    simulation.setBlow({
      from,
      to: end,
      radius: settings.wetRadius,
      strength: settings.wetStrength * (0.35 + 0.65 * pressure),
    });
    this.needsDrawing = true;
  }

  /** Keeps where the pen is for replaying the line, if it is this many mm from the last place kept. */
  rememberPoint(apart) {
    const { x, y } = this.freehand.motion;
    const { points } = this.drawnLines.at(-1);
    const last = points.at(-1);

    if (!last || Math.hypot(x - last.x, y - last.y) > apart) {
      points.push({ x, y });
    }
  }

  /** Takes the line on to where the pointer let go. */
  finishFreehandLine() {
    const pen = this.freehand;
    const ended = Boolean(pen?.down);

    if (pen?.calligraphy) {
      if (pen.down) {
        pen.calligraphy.finish();
        pen.down = false;
      }

      this.endFreehandStroke();

      if (ended) {
        this.lastStrokeEndedAt = performance.now();
        this.scheduleHistorySnapshot();
      }

      return;
    }

    if (pen?.down) {
      for (const point of pen.resampler?.finish() ?? []) {
        pen.motion.follow(point);
      }

      pen.motion.finish((from, span) => this.drawFreehandStep(from, span));
      this.rememberPoint(DOT_MM);
      pen.down = false;
    }

    this.endFreehandStroke();

    if (ended) {
      this.lastStrokeEndedAt = performance.now();
      this.scheduleHistorySnapshot();
    }
  }

  /** A pen that stands still keeps the direction it last moved in. */
  turnPen(x, y) {
    if (Math.hypot(x, y) > 1e-4) {
      this.penDirection = { x, y };
    }
  }

  /** Width in mm and ink depth in microns of the line now being drawn, or null with the pen off the paper. */
  readLine() {
    if (this.penPressure <= 0) {
      return null;
    }

    const { medium, toolSettings, penPressure: pressure, penTurn } = this;
    const { width, depth } = describeLine(findFootprint(medium, toolSettings, pressure, penTurn), medium.delivery(toolSettings), { ...this.penDirection, speed: this.penSpeed, pressure });

    return { width, ink: depth * FILM_UNIT_MM * 1000, colour: inkColourOf(medium, toolSettings) };
  }

  /** Moves everything on by real `seconds`; the speed setting stretches or squeezes it. */
  advance(seconds) {
    const { settings } = this;
    const scaled = seconds * (this.freehand ? 1 : settings.speed);

    if (this.freshSheet) {
      this.freshSheet.elapsed += seconds;
      this.needsDrawing = true;

      if (this.freshSheet.elapsed >= FRESH_SHEET_SECONDS) {
        this.layFreshSheet();
      }

      return;
    }

    if (this.freehand) {
      if (this.freehand.calligraphy) {
        this.moveCalligraphyPen(scaled);
      } else {
        this.moveFreehandPen(scaled);
      }

      this.needsDrawing = true;
    } else if (this.time < this.playedDuration) {
      this.movePerformedPen(scaled);
      this.needsDrawing = true;
    } else {
      this.penSpeed = 0;
      this.penPressure = 0;
      this.finishedFor += seconds;
    }

    this.graph.add(scaled, this.penSpeed, this.penPressure);
    this.line = this.readLine();
    this.lineGraph.add(scaled, this.line, this.penHeight);

    this.keepEarlierInk();

    stepFrameInk(this, scaled);

    for (const area of this.simulation?.takeChangedAreas?.() ?? []) {
      this.markHistoryDirty(area);
    }
  }

  moveCamera(seconds) {
    const { settings, view, shownView } = this;
    const following = settings.follow && (this.freehand === null || !this.freehand.down);
    const before = { ...shownView };

    if (following) {
      const performance = this.freehand ? null : this.performance;
      const time = this.freehand ? 0 : this.time;
      const tip = this.freehand ? this.tip : undefined;
      // A long pause (or the jumpTo helper) is stepped like frames, so the camera never takes one huge step.
      let left = seconds;

      do {
        const step = Math.min(left, 1 / 30);

        Object.assign(shownView, nextView(shownView, performance, time, this.page, settings.zoom, step, {
          tip,
          reducedMotion: this.reducedMotion,
        }));
        left -= step;
      } while (left > 0);
    } else {
      const goal = this.limitView(view, settings.zoom);
      const pull = 1 - Math.exp(-seconds / 0.07);
      const quick = 1 - Math.exp(-seconds / 0.1);

      shownView.x += (goal.x - shownView.x) * pull;
      shownView.y += (goal.y - shownView.y) * pull;
      shownView.zoom *= Math.pow(settings.zoom / shownView.zoom, quick);
      shownView.vx = 0;
      shownView.vy = 0;
      shownView.targetVx = 0;
      shownView.targetVy = 0;
      shownView.lastTargetX = null;
      shownView.lastTargetY = null;
    }

    const moved =
      Math.abs(before.x - shownView.x) +
      Math.abs(before.y - shownView.y) +
      Math.abs(before.zoom - shownView.zoom);

    if (moved > 1e-4) {
      this.needsDrawing = true;
    }
  }

  describeScene() {
    const progress = this.freshSheet ? Math.min(1, this.freshSheet.elapsed / FRESH_SHEET_SECONDS) : 0;

    return describeScene({ ...this.settings, ...this.lastTool }, { view: this.shownView, scatterTaps: this.quality.scatterTaps, progress });
  }

  draw() {
    if (this.svg) {
      if (this.overWebPage) {
        // The SVG preview has no reflected room light, so the light layer under the ink stays as it is.
        this.webPage.follow(this.shownView, this.page);
      }

      const width = Math.max(1, this.canvas.clientWidth), height = Math.max(1, this.canvas.clientHeight);

      this.svgScene.draw({
        page: this.page,
        view: this.shownView,
        width,
        height,
        dpr: this.canvas.width / width,
        settings: this.settings,
        seed: this.seed,
      });
      this.needsDrawing = false;

      return;
    }

    const changed = this.redrawAll || !this.changedArea ? null : this.simulation.measureArea(this.changedArea);

    if (this.redrawAll || this.changedArea) {
      this.simulation.updateOptics(this.redrawAll ? null : this.changedArea, this.describeTool(this.lastTool));
      this.redrawAll = false;
      this.changedArea = null;
    }

    const scene = this.describeScene();

    if (this.overWebPage) {
      this.webPage.follow(this.shownView, this.page);
      this.renderer.draw(this.simulation, scene, "light", changed);
      this.gl?.flushBatch?.();
      this.webPage.keepLight(this.canvas);
      this.renderer.draw(this.simulation, scene, "ink", changed);
    } else {
      this.renderer.draw(this.simulation, scene, "everything", changed);
    }

    this.overlay?.draw(this.simulation, this.renderer, scene);
    this.needsDrawing = false;
  }

  frame(seconds) {
    this.resizeCanvas();
    this.moveCamera(seconds);
    const measuring = this.timer && (this.playing || this.needsDrawing);
    if (measuring) {
      this.timer.begin();
    }

    // Writing that plays by itself starts once its ink can be drawn. A line drawn by hand cannot be put off.
    if (this.playing && (!this.inkIsWaiting || this.freehand)) {
      this.advance(seconds);
    }

    const drew = this.needsDrawing;

    if (drew) {
      this.draw();
    }

    if (measuring) {
      this.timer.end();
    }

    if (!this.svg && drew && this.settings.quality === "auto" && this.automaticQuality.update(this.timer, seconds)) {
      this.applyQuality();
      // Resizing a WebGPU canvas clears it until the next draw; draw in the same frame so it never flashes.
      if (this.renderer) this.draw();
    }

    if (!this.historyScheduled && !this.svg && this.history) {
      this.historyScheduled = true;
      this.scheduleHistorySnapshot(0);
    }

    if (!this.svg && this.simulation?.gpuTrash?.length) {
      drainGpuTrash(this.simulation, 1);
    }

    return drew;
  }
}

function connectTransport(playground, onPenChange) {
  const { settings } = playground;
  const playButton = byId("play");
  const replayButton = byId("replay");
  const textInput = byId("text");
  const sketchSelect = byId("sketch");
  const exampleHandLink = byId("example-hand-link");
  const contentButtons = document.querySelectorAll("[data-content]");
  const speedChoices = byId("speed");
  const speedButtons = speedChoices.querySelectorAll("[data-speed]");
  const loopInput = byId("loop");
  const calligraphyInput = byId("calligraphy");
  const calligraphyLabel = byId("calligraphy-label");
  const highlightWordsInput = byId("highlightWords");
  const highlightWordsLabel = byId("highlight-words-label");
  const highlightColorInput = byId("highlightColor");
  const highlightColorLabel = byId("highlight-color-label");
  const calligraphyHelp = createSettingHelp(
    "Calligraphy",
    "When on, your own lines are smoothed, drawn a little behind the pointer, swelled on downstrokes and turned with a broad nib. In Write mode the letters are shaped the same way. Its fine controls are under Hand settings, in Calligraphy.",
  );

  calligraphyLabel.after(calligraphyHelp);

  for (const { label, examples } of EXAMPLE_GROUPS) {
    const group = document.createElement("optgroup");
    group.label = label;

    for (const example of examples) {
      group.append(new Option(example.label, example.id));
    }

    sketchSelect.append(group);
  }

  function refresh() {
    playButton.textContent = playground.playing ? "Pause" : "Play";
    textInput.value = settings.text;
    sketchSelect.value = findExample(settings.sketch).id;
    loopInput.checked = settings.loop;
    calligraphyInput.checked = settings.calligraphy;
    highlightWordsInput.checked = settings.highlightWords;
    highlightColorInput.value = settings.highlightColor;
    textInput.hidden = settings.content !== "text";
    sketchSelect.hidden = settings.content !== "sketch";
    exampleHandLink.hidden = settings.content !== "sketch";
    byId("freehand-hint").hidden = settings.content !== "freehand";
    calligraphyLabel.hidden = settings.content === "sketch";
    calligraphyHelp.hidden = settings.content === "sketch";
    highlightWordsLabel.hidden = settings.content !== "text";
    highlightColorLabel.hidden = settings.content !== "text" || !settings.highlightWords;
    replayButton.hidden = settings.content !== "freehand";
    replayButton.disabled = playground.drawnLines.length === 0;

    for (const button of contentButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.content === settings.content));
    }

    for (const button of speedButtons) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.speed) === settings.speed));
    }
  }

  playButton.addEventListener("click", () => {
    playground.playing = !playground.playing;
    refresh();
  });

  byId("restart").addEventListener("click", () => {
    playground.startNewSheet();
    refresh();
  });

  replayButton.addEventListener("click", () => {
    playground.replayLines();
    refresh();
  });

  // Starts at once, so the new nib never touches the old drawing.
  function startWithItsPen() {
    playground.pickUpPen();
    playground.restart();
    onPenChange();
  }

  textInput.addEventListener("input", () => playground.change("text", textInput.value));
  sketchSelect.addEventListener("change", () => {
    playground.change("sketch", sketchSelect.value);
    startWithItsPen();
  });

  exampleHandLink.addEventListener("click", (event) => {
    event.preventDefault();
    const group = document.querySelector("#example-hand-settings");

    if (!group) {
      return;
    }

    group.open = true;
    group.scrollIntoView({ block: "center", behavior: playground.reducedMotion ? "auto" : "smooth" });
    group.querySelector("summary")?.focus({ preventScroll: true });
  });
  for (const button of speedButtons) {
    button.addEventListener("click", () => {
      playground.change("speed", Number(button.dataset.speed));
      refresh();
    });
  }

  loopInput.addEventListener("change", () => playground.change("loop", loopInput.checked));
  calligraphyInput.addEventListener("change", () => playground.change("calligraphy", calligraphyInput.checked));
  highlightWordsInput.addEventListener("change", () => {
    playground.change("highlightWords", highlightWordsInput.checked);
    refresh();
  });
  highlightColorInput.addEventListener("input", () => playground.change("highlightColor", highlightColorInput.value));

  for (const button of contentButtons) {
    button.addEventListener("click", () => {
      playground.change("content", button.dataset.content);
      startWithItsPen();
      refresh();
    });
  }

  refresh();

  return { refresh };
}

function connectView(playground, panelRefresh) {
  const { settings } = playground;
  const zoom = byId("zoom");
  const zoomNow = byId("zoom-now");
  const follow = byId("follow");

  function refresh() {
    zoom.value = Math.log2(settings.zoom);
    zoom.style.setProperty("--filled", `${(zoom.value / zoom.max) * 100}%`);
    zoomNow.textContent = `${settings.zoom.toFixed(2)}×`;
    follow.checked = settings.follow;
  }

  zoom.addEventListener("input", () => {
    playground.change("zoom", Math.pow(2, Number(zoom.value)));
    refresh();
  });
  follow.addEventListener("change", () => {
    playground.view = { x: playground.shownView.x, y: playground.shownView.y };
    playground.change("follow", follow.checked);
  });

  for (const button of document.querySelectorAll("[data-view]")) {
    button.addEventListener("click", () => {
      const named = button.dataset.view;
      // Older pages named the fixed views by their zoom and whether they followed.
      const [zoomTo, followPen] = named.split(" ");

      if (named === "page" || followPen === "0") {
        playground.view = { x: 0, y: 0 };
      }

      if (named === "follow") {
        playground.change("follow", true);
      } else if (named === "page") {
        playground.change("zoom", 1);
        playground.change("follow", false);
      } else {
        if (zoomTo !== "follow") {
          playground.change("zoom", Number(zoomTo));
        }

        playground.change("follow", followPen === "1");
      }

      refresh();
      panelRefresh();
    });
  }

  refresh();

  return { refresh };
}

/** Where on the sheet a place in the window is, in mm from the middle. */
function findPagePoint({ canvas, page, shownView }, { clientX, clientY }) {
  const bounds = canvas.getBoundingClientRect();

  return {
    x: shownView.x + (((clientX - bounds.left) / bounds.width - 0.5) * page.width) / shownView.zoom,
    y: shownView.y + ((0.5 - (clientY - bounds.top) / bounds.height) * page.height) / shownView.zoom,
  };
}

function connectPointer(playground, transport, viewControls) {
  const { canvas, settings } = playground;
  const touches = new Map();
  let panFrom = null;

  function pagePoint(event) {
    return findPagePoint(playground, event);
  }

  function readPressure(event) {
    return event.pointerType === "pen" ? Math.max(0.05, event.pressure) : null;
  }

  function eventTime(event) {
    return Number.isFinite(event.timeStamp) ? event.timeStamp / 1000 : performance.now() / 1000;
  }

  function readOrientation(event) {
    return orientationFromPointer(event);
  }

  function beginLine(event) {
    const point = pagePoint(event);

    // Once the person starts drawing, automatic quality keeps the current level: changing level mid-drawing
    // would resize the canvas and ink grid and throw away undo history.
    playground.automaticQuality?.lock();
    playground.finishFreehandLine();
    playground.layFreshSheet();
    playground.rememberHistory();

    if (settings.content !== "freehand" || playground.blank) {
      playground.drawnLines = [];
      playground.blank = false;
      settings.content = "freehand";
      transport.refresh();
    }

    playground.playing = true;
    playground.medium = PENS[settings.pen];
    playground.tool = null;
    playground.toolSettings = settings;

    const kept = { points: [], tool: null };
    const conditioner = new PointerConditioner(settings, event.pointerType || "mouse");
    const started = conditioner.start(point, {
      pressure: readPressure(event),
      orientation: readOrientation(event),
      time: eventTime(event),
    });

    playground.drawnLines.push(kept);
    playground.beginFreehandStroke();
    playground.tip = point;
    playground.penTurn = started.turn ?? 0;

    const balancer = new MouseBalancer();

    balancer.start(point);

    if (settings.calligraphy && settings.wetTool === "none" && settings.pen !== "smudge") {
      const calligraphy = playground.freehand?.calligraphy ?? new CalligraphyPen();

      calligraphy.begin(point, started.pressure, settings, kept);
      playground.freehand = { calligraphy, conditioner, balancer, pressure: pressWith(settings, 0), down: true };
    } else {
      const pressure = started.pressure ?? 0.1;
      const resampler = new PointerResampler({ spacing: 0.3 });

      resampler.start(point);
      playground.writeWaitingLines();
      playground.freehand = {
        motion: new SpringyPen(point),
        pressure,
        bearing: 0,
        stylusPressure: started.pressure,
        conditioner,
        balancer,
        resampler,
        smoother: new PressureSmoother(settings.pressureSmoothing, pressure),
        penTurn: started.turn ?? 0,
        down: true,
      };
    }

    playground.time = playground.performance.duration;
    transport.refresh();
  }

  canvas.addEventListener("pointerdown", (event) => {
    canvas.setPointerCapture(event.pointerId);
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });

    const panning = event.button !== 0 || event.shiftKey || touches.size > 1;

    if (panning) {
      if (playground.freehand?.down) {
        playground.freehand.calligraphy?.forget();
        playground.freehand.down = false;
      }

      settings.follow = false;
      playground.view = { x: playground.shownView.x, y: playground.shownView.y };
      viewControls.refresh();
      panFrom = pagePoint(event);
    } else {
      beginLine(event);
    }
  });

  canvas.addEventListener("pointermove", (event) => {
    const touch = touches.get(event.pointerId);

    if (touches.size === 2 && touch) {
      const [first, second] = [...touches.values()];
      const before = Math.hypot(first.x - second.x, first.y - second.y);
      touch.x = event.clientX;
      touch.y = event.clientY;
      const after = Math.hypot(first.x - second.x, first.y - second.y);

      playground.change("zoom", Math.min(16, Math.max(1, (settings.zoom * after) / Math.max(before, 1))));
      viewControls.refresh();
      return;
    }

    if (panFrom) {
      const point = pagePoint(event);
      playground.view = playground.limitView(
        { x: playground.shownView.x + panFrom.x - point.x, y: playground.shownView.y + panFrom.y - point.y },
        settings.zoom,
      );
      playground.shownView.x = playground.view.x;
      playground.shownView.y = playground.view.y;
      playground.needsDrawing = true;
      return;
    }

    if (playground.freehand?.calligraphy && !playground.freehand.down) {
      return;
    }

    if (playground.freehand) {
      const { calligraphy, motion, conditioner } = playground.freehand;
      const moves = event.getCoalescedEvents?.() ?? [];

      for (const move of moves.length > 0 ? moves : [event]) {
        const rawPoint = pagePoint(move);
        const pointerType = move.pointerType || event.pointerType || "mouse";
        const accepted = pointerType === "pen" ? rawPoint : playground.freehand.balancer?.push(rawPoint) ?? rawPoint;

        if (!accepted) {
          continue;
        }

        const point = accepted;
        const sampled = conditioner.follow(point, {
          pressure: readPressure(move),
          orientation: readOrientation(move),
          time: eventTime(move),
        });

        if (calligraphy) {
          calligraphy.follow(point, sampled.pressure);
        } else {
          const resampled = playground.freehand.resampler?.push(point) ?? [point];

          for (const sample of resampled) {
            motion.follow(sample);
          }

          playground.freehand.stylusPressure = sampled.pressure;
          playground.freehand.penTurn = sampled.turn;
        }
      }
    }
  });

  function release(event) {
    touches.delete(event.pointerId);
    panFrom = null;
    playground.finishFreehandLine();
    transport.refresh();
  }

  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();

      const point = pagePoint(event);
      const zoom = Math.min(16, Math.max(1, settings.zoom * Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0022))));
      const share = 1 - settings.zoom / zoom;

      if (!settings.follow) {
        playground.view = playground.limitView(
          { x: playground.view.x + (point.x - playground.view.x) * share, y: playground.view.y + (point.y - playground.view.y) * share },
          zoom,
        );
      }

      playground.change("zoom", zoom);
      viewControls.refresh();
    },
    { passive: false },
  );
}


/** Tabs on the bottom island open one section of the workbench above it, without trapping or dimming the page. */
function connectHistory(playground) {
  const undo = byId("undo");
  const redo = byId("redo");

  function refresh() {
    undo.disabled = !playground.history?.canUndo;
    redo.disabled = !playground.history?.canRedo;
    undo.title = playground.history?.canUndo ? "Undo (Ctrl+Z)" : "Nothing to undo";
    redo.title = playground.history?.canRedo ? "Redo (Ctrl+Shift+Z)" : "Nothing to redo";
  }

  playground.onHistoryChange = refresh;
  undo.addEventListener("click", () => playground.undo());
  redo.addEventListener("click", () => playground.redo());
  window.addEventListener("keydown", (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) {
      return;
    }

    const key = event.key.toLowerCase();

    if (key === "z") {
      event.preventDefault();
      if (event.shiftKey) playground.redo();
      else playground.undo();
    } else if (key === "y") {
      event.preventDefault();
      playground.redo();
    }
  });
  refresh();
}

function connectWorkbench(playground) {
  const workbench = byId("workbench");
  const minimise = byId("workbench-close");
  const transport = document.querySelector(".transport");
  const tabs = [...document.querySelectorAll("[data-workbench-tab]")];
  const panels = [...workbench.querySelectorAll("[data-workbench-panel]")];
  let active = null;
  let debugTimer = null;
  let chartColor = null;

  function formatBytes(bytes) {
    const value = Number(bytes) || 0;

    if (value >= 1024 * 1024 * 1024) return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
    if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;
    return `${Math.round(value)} B`;
  }

  function formatShortBytes(bytes) {
    const value = Number(bytes) || 0;

    if (value >= 1024 * 1024 * 1024) return `${(value / (1024 * 1024 * 1024)).toFixed(1)}GB`;
    if (value >= 100 * 1024 * 1024) return `${Math.round(value / (1024 * 1024))}MB`;
    if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)}MB`;
    if (value >= 1024) return `${Math.round(value / 1024)}KB`;
    return `${Math.round(value)}B`;
  }

  function drawFrameChart(canvas, series, now, duration) {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    const context = canvas.getContext("2d");
    const color = chartColor ?? getComputedStyle(canvas).color;
    const { times, values } = series;
    const pad = { left: 30, right: 4, top: 4, bottom: 4 };
    const plotWidth = Math.max(1, width - pad.left - pad.right);
    const plotHeight = Math.max(1, height - pad.top - pad.bottom);

    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    context.strokeStyle = color;
    context.fillStyle = color;
    context.lineWidth = 1;
    context.font = "9px monospace";

    let top = 16.7;

    for (const value of values) {
      if (value > top) top = value;
    }

    context.globalAlpha = 0.18;
    for (const share of [0, 0.5, 1]) {
      const y = Math.round(pad.top + (1 - share) * plotHeight) + 0.5;
      context.beginPath();
      context.moveTo(pad.left, y);
      context.lineTo(pad.left + plotWidth, y);
      context.stroke();
    }

    context.textBaseline = "top";
    context.fillText(`${top >= 100 ? top.toFixed(0) : top.toFixed(1)}ms`, 2, 1);
    context.textBaseline = "bottom";
    context.fillText("0", 2, height - 1);
    context.textAlign = "right";
    context.fillText("30s", width - 2, height - 1);
    context.textAlign = "left";
    context.globalAlpha = 1;

    if (values.length < 2) {
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText("collecting…", width / 2, height / 2);
      return;
    }

    const cutoff = now - duration;
    const columns = Math.max(1, Math.floor(plotWidth));
    const buckets = new Float32Array(columns);
    const seen = new Uint8Array(columns);

    for (let index = 0; index < values.length; index += 1) {
      const share = (times[index] - cutoff) / duration;

      if (share < 0 || share > 1) {
        continue;
      }

      const column = Math.min(columns - 1, Math.floor(share * columns));

      if (!seen[column] || values[index] > buckets[column]) {
        buckets[column] = values[index];
        seen[column] = 1;
      }
    }

    let first = -1;
    let last = -1;

    for (let column = 0; column < columns; column += 1) {
      if (seen[column]) {
        if (first < 0) first = column;
        last = column;
      }
    }

    if (first < 0) {
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText("collecting…", width / 2, height / 2);
      return;
    }

    const plot = (column) => [
      pad.left + (column + 0.5) / columns * plotWidth,
      pad.top + (1 - Math.min(buckets[column], top) / top) * plotHeight,
    ];

    context.beginPath();
    context.moveTo(pad.left + (first + 0.5) / columns * plotWidth, pad.top + plotHeight);

    for (let column = first; column <= last; column += 1) {
      if (!seen[column]) continue;
      const [x, y] = plot(column);
      context.lineTo(x, y);
    }

    context.lineTo(pad.left + (last + 0.5) / columns * plotWidth, pad.top + plotHeight);
    context.closePath();
    context.globalAlpha = 0.12;
    context.fill();
    context.globalAlpha = 1;
    context.beginPath();
    let started = false;

    for (let column = first; column <= last; column += 1) {
      if (!seen[column]) continue;
      const [x, y] = plot(column);

      if (!started) {
        context.moveTo(x, y);
        started = true;
      } else {
        context.lineTo(x, y);
      }
    }

    context.stroke();
  }

  function refreshDebug() {
    const { simulation, history, historyState } = playground;
    const undo = history?.undoEntries ?? [];
    const redo = history?.redoEntries ?? [];
    const entries = [...undo, ...redo];
    const gpuEntries = entries.filter((entry) => entry.state?.gpu);
    const gpuBytes = simulation?.historyBytes ?? 0;
    const memory = performance.memory;
    const now = performance.now();
    const frame = playground.frameIntervalMilliseconds;
    const cpu = playground.frameCpuMilliseconds;
    const gpu = playground.timer?.gpuMilliseconds ?? null;
    const series = playground.frameHistory?.samples(now) ?? { times: [], values: [] };
    const summary = summarize(series.values);
    const ms = (value) => (value === null || value === undefined ? "–" : `${value.toFixed(1)}ms`);

    setText("debug-quality", `${playground.svg ? "SVG" : playground.gl?.isWebGpu ? "WebGPU" : "WebGL2"} · ${playground.quality.label}${playground.settings.quality === "auto" ? " auto" : ""}`);
    setText("debug-frame", `${(1000 / Math.max(frame, 0.1)).toFixed(0)}fps ${frame.toFixed(1)}ms`);
    setText("debug-cpu", `${cpu.toFixed(1)}ms`);
    setText("debug-gpu", gpu === null ? "n/a" : `${gpu.toFixed(1)}ms`);
    setText("debug-grid", simulation ? `${simulation.width}×${simulation.height}@${simulation.cell.toFixed(2)}mm` : "–");
    setText("debug-history-depth", history ? `${undo.length}u/${redo.length}r·${history.limit}` : "none");
    setText("debug-history-cache", historyState ? `GPU ${formatShortBytes(historyState.ink.bytes)}` : "empty");
    setText("debug-history-gpu", history
      ? `${gpuEntries.length + (historyState?.gpu ? 1 : 0)}·${formatShortBytes(gpuBytes)}/${formatShortBytes(playground.gpuHistoryBudget)}`
      : "–");
    setText("debug-snapshot", simulation ? formatShortBytes(estimateGpuSnapshotBytes(simulation)) : "–");
    setText("debug-heap", memory
      ? `${formatShortBytes(memory.usedJSHeapSize)}/${formatShortBytes(memory.jsHeapSizeLimit)}${navigator.deviceMemory ? `·${navigator.deviceMemory}GB` : ""}`
      : "unavailable");
    setText("debug-sheet", simulation
      ? `${playground.drawnLines.length} lines/${simulation.wetAreas.length} wet`
      : `${playground.drawnLines.length} lines`);
    setText("debug-simulation", `${playground.playing ? "play" : "pause"} ${playground.time.toFixed(1)}/${playground.performance.duration.toFixed(1)}s·s${playground.seed}`);
    setText("debug-frame-mean", ms(summary?.mean));
    setText("debug-frame-p50", ms(summary?.p50));
    setText("debug-frame-p95", ms(summary?.p95));
    setText("debug-frame-p99", ms(summary?.p99));
    setText("debug-frame-p999", ms(summary?.p999));
    setText("debug-frame-max", ms(summary?.max));

    const chart = byId("debug-frame-chart");
    if (chart && playground.frameHistory) {
      drawFrameChart(chart, series, now, playground.frameHistory.duration);
    }
  }

  function measureTransport() {
    if (!active) return;
    document.documentElement.style.setProperty("--pen-transport-height", `${Math.ceil(transport.getBoundingClientRect().height)}px`);
  }

  function refresh() {
    for (const tab of tabs) {
      const picked = tab.dataset.workbenchTab === active;
      tab.setAttribute("aria-selected", String(picked));
      tab.setAttribute("aria-pressed", String(picked));
    }

    for (const panel of panels) {
      panel.hidden = panel.dataset.workbenchPanel !== active;
    }
  }

  function show(name) {
    active = name;
    refresh();

    clearInterval(debugTimer);
    debugTimer = null;

    if (name) {
      measureTransport();
      if (!workbench.open) {
        workbench.show();
      }
    } else if (workbench.open) {
      workbench.close();
    }

    if (name === "debug") {
      chartColor = getComputedStyle(byId("debug-frame-chart")).color;
      refreshDebug();
      debugTimer = setInterval(refreshDebug, 250);
    }
  }

  for (const tab of tabs) {
    tab.addEventListener("click", () => show(active === tab.dataset.workbenchTab ? null : tab.dataset.workbenchTab));
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
        return;
      }

      event.preventDefault();
      const index = tabs.indexOf(tab);
      const next = event.key === "Home"
        ? tabs[0]
        : event.key === "End"
          ? tabs[tabs.length - 1]
          : tabs[(index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];

      next.focus();
      show(next.dataset.workbenchTab);
    });
  }

  function minimisePanel() {
    if (!active) {
      return;
    }

    const tab = tabs.find((entry) => entry.dataset.workbenchTab === active);

    show(null);
    tab?.focus();
  }

  minimise.addEventListener("click", minimisePanel);

  workbench.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && active) {
      event.preventDefault();
      minimisePanel();
    }
  });

  workbench.addEventListener("cancel", (event) => {
    event.preventDefault();
    show(null);
  });

  workbench.addEventListener("close", () => {
    active = null;
    clearInterval(debugTimer);
    debugTimer = null;
    refresh();
  });

  window.addEventListener("keydown", (event) => {
    if ((event.key !== "F12" && event.code !== "F12") || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
      return;
    }

    event.preventDefault();
    show(active === "debug" ? null : "debug");
  });

  new ResizeObserver(() => { if (active) measureTransport(); }).observe(transport);
  refresh();

  return { show, close: () => show(null) };
}

function connectQuality(playground) {
  const select = byId("quality");
  const undoSelect = byId("undo-buffer");
  const help = "How finely ink and paper are worked out. Higher levels show more detail and need a faster graphics card. Automatic picks a level that runs smoothly";
  const undoHelp = "How much graphics memory undo history may use. Automatic keeps 15% of the memory expected at the chosen quality level, with room for at least three undo steps. A larger buffer keeps more undo steps.";

  document.querySelector('label[for="quality"]').after(createSettingHelp("Level", help));
  document.querySelector('label[for="undo-buffer"]').after(createSettingHelp("Undo buffer", undoHelp));

  select.append(new Option("Automatic", "auto"));

  for (const [value, level] of Object.entries(QUALITY_LEVELS)) {
    select.append(new Option(level.label, value));
  }

  undoSelect.append(new Option("Automatic", "auto"));

  for (const gigabytes of [0.25, 0.5, 1, 2, 3, 4, 6, 8, 12, 16]) {
    const label = gigabytes < 1 ? `${gigabytes * 1000} MB` : `${gigabytes} GB`;

    undoSelect.append(new Option(label, String(gigabytes)));
  }

  select.value = playground.settings.quality;
  undoSelect.value = String(playground.settings.undoBuffer ?? "auto");
  select.addEventListener("change", () => playground.change("quality", select.value));
  undoSelect.addEventListener("change", () => {
    playground.change("undoBuffer", undoSelect.value);
    report();
  });

  function formatBuffer(bytes) {
    const gigabytes = bytes / (1024 * 1024 * 1024);

    return gigabytes >= 1 ? `${gigabytes.toFixed(2)} GB` : `${Math.round(bytes / (1024 * 1024))} MB`;
  }

  function report() {
    if (playground.svg) {
      byId("quality-report").textContent = `SVG preview: ${playground.canvas.width} × ${playground.canvas.height} pixels. Quality is not used.`;

      return;
    }

    const { quality, simulation, timer, canvas, gpuHistoryBudget } = playground;
    const backend = playground.gl?.isWebGpu ? "WebGPU" : "WebGL2";
    const gpu = timer.gpuMilliseconds === null ? "not available" : `${timer.gpuMilliseconds.toFixed(1)} ms`;
    const undo = playground.history?.undoEntries.length ?? 0;
    const redo = playground.history?.redoEntries.length ?? 0;
    const insecure = typeof window !== "undefined" && window.isSecureContext === false;
    const fallback = !playground.gl?.isWebGpu && playground.settings.renderer === "webgpu"
      ? insecure
        ? " WebGPU needs a secure page: open this over https:// (or http://localhost), then choose WebGPU again."
        : " WebGPU was requested but did not start in this browser, so WebGL2 is drawing."
      : "";

    byId("quality-report").textContent =
      `${backend} · ${quality.label}: ${simulation.width} × ${simulation.height} ink cells, ` +
      `${canvas.width} × ${canvas.height} pixels. GPU time per frame: ${gpu}. ` +
      `Undo: ${undo} undo / ${redo} redo · buffer ${formatBuffer(gpuHistoryBudget)}.${fallback}`;
  }

  function refresh() {
    select.value = playground.settings.quality;
    undoSelect.value = String(playground.settings.undoBuffer ?? "auto");
    report();
  }

  return { report, refresh };
}

function connectCopying(button, describe) {
  const label = button.textContent;

  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(describe());
      button.textContent = "Copied";
    } catch {
      button.textContent = "Copy was blocked";
    }

    setTimeout(() => (button.textContent = label), 1600);
  });
}

function connectActions(playground, link, refreshAll) {
  connectCopying(byId("copy-link"), () => link.address);

  byId("reset").addEventListener("click", () => {
    playground.useSettings(DEFAULT_SETTINGS);
    refreshAll();
  });
}

/** Writes a readout only when its text changed, so live numbers do not reflow every frame. */
function setText(id, text) {
  const element = byId(id);

  if (element.textContent !== text) {
    element.textContent = text;
  }
}

async function start() {
  let sceneCanvas = byId("scene");
  const svgCanvas = byId("svg-scene");
  const settings = chooseSettings(loadSettings(), location.hash);
  let gl = null;
  let mode = null;

  const openWebGl2 = () => {
    try {
      return sceneCanvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
    } catch {
      return null;
    }
  };
  const freshSceneCanvas = () => {
    // A canvas that has handed out a WebGPU context can never give a WebGL2 one.
    const fresh = sceneCanvas.cloneNode(false);
    sceneCanvas.replaceWith(fresh);
    sceneCanvas = fresh;
  };

  const openWebGpu = async () => {
    try {
      const { createWebGpuContext } = await import("../webgpu/context.js");
      gl = await createWebGpuContext(sceneCanvas, { onProblem: (message) => showProblem(message) });
      if (gl) mode = "webgpu";
    } catch (error) {
      console.warn("WebGPU could not start; trying WebGL2 on a fresh canvas.", error);
      gl = null;
    }
    if (!mode) {
      gl?.device?.destroy?.();
      gl = null;
      freshSceneCanvas();
      gl = openWebGl2();
    }
  };

  // Without navigator.gpu there is no use in loading the WebGPU code.
  if (settings.renderer === "webgpu" || (settings.renderer === "auto" && navigator.gpu)) {
    await openWebGpu();
  } else if (settings.renderer !== "svg") {
    gl = openWebGl2();
  }

  if (!mode) {
    const software = gl ? isSoftwareRenderer(findRendererName(gl)) : false;
    mode = chooseRenderer(settings.renderer, { webgl2: Boolean(gl), webgpu: false, software });
    if (mode === "svg") gl = null;
  }

  let canvas = mode === "svg" ? svgCanvas : sceneCanvas;
  const showCanvas = () => {
    sceneCanvas.hidden = mode === "svg";
    svgCanvas.hidden = mode !== "svg";
  };
  showCanvas();

  const buildPlayground = async () => {
    const built = new Playground(mode === "svg" ? null : gl, canvas, settings, mode);
    // Put the first sheet on the canvas before the browser paints an empty canvas.
    if (built.simulation) built.draw();
    if (mode === "svg") hideCompiling();
    else built.rehearsePens();
    return built;
  };

  let playground;
  if (mode === "webgpu") {
    try {
      playground = await buildPlayground();
    } catch (error) {
      console.warn("WebGPU could not start drawing; falling back to WebGL2.", error);
      gl?.device?.destroy?.();
      gl = null;
      freshSceneCanvas();
      gl = openWebGl2();
      const software = gl ? isSoftwareRenderer(findRendererName(gl)) : false;
      mode = chooseRenderer(settings.renderer, { webgl2: Boolean(gl), webgpu: false, software });
      if (mode === "svg") gl = null;
      canvas = mode === "svg" ? svgCanvas : sceneCanvas;
      showCanvas();
      playground = await buildPlayground();
    }
  } else {
    playground = await buildPlayground();
  }

  if (mode === "webgl") {
    sceneCanvas.addEventListener("webglcontextlost", () => {
      showProblem("The graphics card reset. Reload the page, and pick a lower quality if it happens again.");
    });
  } else if (mode === "webgpu") {
    gl.device.lost.then((info) => {
      showProblem(`The graphics device was lost (${info.reason}). Reload the page, and pick a lower quality if it happens again.`);
    });
  }

  const transport = connectTransport(playground, () => panel.refresh());
  const quality = connectQuality(playground);

  const panel = createControlPanel({
    pensElement: byId("pen-presets"),
    penSettingsElement: byId("pen-settings"),
    papersElement: byId("paper-presets"),
    paperSettingsElement: byId("paper-settings"),
    handSettingsElement: byId("hand-settings"),
    groupsElement: byId("groups"),
    settings,
    onChange(key, value) {
      playground.change(key, value);
      panel.refreshOne(key);
      lightPad.refresh();
    },
    onPen(preset) {
      playground.applyPen(preset);
      panel.refresh();
      transport.refresh();
    },
    onPaper(preset) {
      playground.applyPaper(preset);
      panel.refresh();
    },
  });

  const lightPad = playground.svg
    ? { refresh() {} } // the SVG preview has no room light or reflection to move
    : connectLightPad(byId("light-pad"), settings, (azimuth, elevation) => {
      playground.change("lightAzimuth", azimuth);
      playground.change("lightElevation", elevation);
      panel.refreshOne("lightAzimuth");
      panel.refreshOne("lightElevation");
    });
  const viewControls = connectView(playground, panel.refresh);
  const modelReadout = playground.overlay
    ? connectModelReadout({
      select: byId("model-view"),
      card: byId("model-card"),
      canvas,
      overlay: playground.overlay,
      onChange() {
        playground.needsDrawing = true;
      },
    })
    : null;

  if (playground.svg) {
    // The SVG backend is a preview: there is no model to inspect and no room light to move. It saves and
    // opens drawings like the simulation does, from the performance rather than the ink.
    byId("model-view-field").hidden = true;
    document.querySelector(".light").hidden = true;
  }

  function refreshAll() {
    panel.refresh();
    transport.refresh();
    viewControls.refresh();
    lightPad.refresh();
    quality.refresh();
  }

  connectPointer(playground, transport, viewControls);
  const link = new SettingsLink(settings, (linked) => {
    playground.useSettings(linked);
    refreshAll();
  });

  connectActions(playground, link, refreshAll);
  connectHistory(playground);
  connectWorkbench(playground);
  connectSaving(playground, byId("save"), byId("save-panel"));
  // Both renderers keep drawings in this browser, so both can open them again.
  connectSavedDrawings(playground, { openButton: byId("open"), panel: byId("saved-drawings"), onOpen: refreshAll });

  let fitTimer = 0;

  new ResizeObserver(() => {
    clearTimeout(fitTimer);
    fitTimer = setTimeout(() => playground.fitPage(), 200);
  }).observe(canvas);

  const ruler = new ScaleRuler(byId("scale-ruler"));
  const tipOutlines = new TipOutlines(byId("tip-outlines"), canvas);
  let previous = null;
  let reportedAt = 0;
  let graphAt = 0;

  function tick(now) {
    // The first frame timestamp can predate the end of the long synchronous startup; never start time backwards.
    const elapsed = previous === null ? 0 : Math.max(0, now - previous);
    previous = now;

    try {
      const started = performance.now();
      const drew = playground.frame(Math.min(elapsed / 1000, 0.05));
      const cpu = performance.now() - started;

      playground.frameCpuMilliseconds = playground.frameCpuMilliseconds * 0.9 + cpu * 0.1;
      if (elapsed > 0 && elapsed < 1000) {
        playground.frameIntervalMilliseconds = playground.frameIntervalMilliseconds * 0.94 + elapsed * 0.06;
        playground.frameHistory.push(now, elapsed);
      }

      ruler.update(playground);
      tipOutlines.update(playground);

      if (drew) {
        recordFrame(playground, elapsed);
      }
    } catch (error) {
      showProblem(error.message);
      throw error;
    }

    modelReadout?.update(now, playground.simulation, (pointer) => findPagePoint(playground, pointer));

    const { line, penHeight } = playground;

    // The scrolling graphs and pen readouts are only visible in the pen workbench tab; hidden tabs do
    // not need drawing or DOM writes every frame.
    const penPanel = byId("workbench-pen");
    if (penPanel && !penPanel.hidden) {
      if (now - graphAt >= 33) {
        playground.graph.draw();
        playground.lineGraph.draw();
        graphAt = now;
      }

      setText("width-now", line ? `${line.width.toFixed(2)} mm` : "–");
      setText("ink-now", line ? `${Math.round(line.ink)} µm` : "–");
      setText("height-now", penHeight === null ? "–" : `${penHeight.toFixed(1)} mm`);
      setText("speed-now", `${Math.round(playground.penSpeed)} mm/s`);
      setText("pressure-now", `${Math.round(playground.penPressure * 100)}%`);
    }

    if (now - reportedAt > 500) {
      quality.report();
      link.update();
      reportedAt = now;
    }

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);

  // For checking a fixed moment: pauses, then runs exactly this many seconds from a clean sheet.
  window.penPlayground = {
    playground,
    jumpTo(seconds) {
      playground.inkIsWaiting = false;
      hideCompiling();
      playground.restart({ fade: false });
      playground.playing = false;

      for (let elapsed = 0; elapsed < seconds; elapsed += 1 / 60) {
        playground.advance(1 / 60);
      }

      playground.redrawAll = true;
      playground.needsDrawing = true;
      playground.moveCamera(10);
      playground.draw();
      transport.refresh();
    },
  };
}

if (typeof document !== "undefined") {
  start().catch((error) => {
    showProblem(error.message);
    throw error;
  });
}
