import { findExample, layOutExample } from "../hand/examples.js";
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
import { describeWordHighlighter } from "../simulation/felt-nib.js";
import { highlighter } from "../simulation/highlighter.js";
import { FILM_UNIT_MM, describeInkPhysics } from "../simulation/ink-properties.js";
import { InkSimulation } from "../simulation/ink-simulation.js";
import { addAllTiles, addInkedTiles, addTilesForArea, beginGpuSnapshot, cancelGpuSnapshot, deleteGpuInk, drainGpuTrash, estimateGpuSnapshotBytes, finishGpuSnapshot, putGpuInkBack, putInkBack, stepGpuSnapshot, takeGpuInk, takeInk, takeInkAsync } from "../simulation/ink-snapshot.js";
import { describeLine, findFootprint, touchPaper } from "../simulation/pen-contact.js";
import { PENS, inkColourOf } from "../simulation/pens.js";
import { SheetRecording, replaySheet } from "../simulation/sheet-recording.js";
import { PointerConditioner, PressureSmoother, orientationFromPointer } from "../hand/pointer-conditioning.js";
import { MouseBalancer, PointerResampler } from "../hand/pointer-resampling.js";
import { CalligraphyPen } from "./calligraphy-pen.js";
import { createControlPanel } from "./control-panel.js";
import { applyPagePalette, watchPagePalette } from "./page-background.js";
import { AutomaticQuality, FrameTimer } from "./frame-timer.js";
import { FrameHistory, summarize } from "./frame-history.js";
import { easeZoom, nextView } from "./follow-camera.js";
import { FEWEST_KEPT, HistoryStack, leadsTo } from "./history.js";
import { keepPen } from "./kept-pen.js";
import { connectPlotter } from "./plotter-screen.js";
import { placePlot } from "../plotter/plot.js";
import { performPlot } from "../plotter/plotter-motion.js";
import { cutPerformance } from "../plotter/cut-performance.js";
import { followPerformance, namePens } from "./named-pens.js";
import { recordFrame, stepFrameInk, stepInk } from "./ink-step.js";
import { connectLightPad } from "./light-pad.js";
import { ModelOverlay } from "./model-overlay.js";
import { connectModelReadout } from "./model-readout.js";
import { LineGraph, MotionGraph } from "./motion-graph.js";
import { updateOlderDrawing } from "./older-highlighter.js";
import { chooseRenderer, findRendererName, isSoftwareRenderer } from "./renderer-choice.js";
import { findWorkedTime, replayPerformance } from "./replay-performance.js";
import { DrawingFile, UNTITLED, connectDrawings, keepDrawing, openDrawing } from "./saved-drawings.js";
import { connectSaving, saveDrawing } from "./saving.js";
import { ScaleRuler } from "./scale-ruler.js";
import { createSettingHelp } from "./setting-help.js";
import { SettingsLink, chooseSettings, readSketch, rememberForReload } from "./settings-link.js";
import { DEFAULT_SETTINGS, loadSettings, saveSettings, saveUnsaved } from "./settings.js";
import { connectSidePanels, connectTabs, loadPanels, savePanels } from "./side-panels.js";
import { updateOlderView } from "./views.js";
import { SheetRecovery } from "./sheet-recovery.js";
import { SheetStore } from "./sheet-store.js";
import { SpringyPen } from "./springy-pen.js";
import { TextPlacer, findBox } from "./text-placer.js";
import { TipOutlines } from "./tip-outline.js";
import { createPresetFan } from "./preset-fan.js";
import { createToolRail } from "./tool-rail.js";
import { HAND_KEYS, TOOLS, ToolMemory, findToolById, listFamily, toolIdOf } from "./tools.js";
import { WebPage } from "./web-page.js";

// The sheet takes the shape of the window, and is always big enough for the sketches.
const SMALLEST_PAGE = { width: 132, height: 95 };
const FRESH_SHEET_SECONDS = 0.45;
/** Strokes closer than this are kept in one undo step. */
const HISTORY_PAUSE_MS = 150;
/** Steps cost little once only their recording is kept. */
const MOST_HISTORY_STEPS = 1000;
const WIDEST_WEB_HIGHLIGHT_MM = 3;
const DOT_MM = 0.15;
/** About as many ink steps as a sheet gets when it comes back by itself, so that a long drawing does not take long. */
const QUICK_REPLAY_STEPS = 1500;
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

const KEPT_PEN_KEYS = new Set(Object.keys(keepPen({})));
/** How much of a replay is drawn between steps of the ink when it is finished at once. The simulation has room for the touches of this many seconds. */
const FINISHING_STEP_SECONDS = 1;

function movePaths(paths, x, y) {
  for (const path of paths) {
    for (let index = 0; index < path.xs.length; index += 1) {
      path.xs[index] += x;
      path.ys[index] += y;
    }
  }

  return paths;
}

/** How much smaller an example may be drawn. Its lines keep their width, so much smaller ones would run together. */
const LEAST_SCALE = 0.5;
const AREA_MARGIN_MM = 4;
/** Between the paper of a plot and the edge of what shows. The plot has margins of its own. */
const PLOT_MARGIN_MM = 1;

/** Puts these paths in the middle of an area of the sheet, smaller if they would not fit. */
function fitPaths(paths, { left, right, top, bottom }) {
  let west = Infinity;
  let east = -Infinity;
  let south = Infinity;
  let north = -Infinity;

  for (const { xs, ys } of paths) {
    for (let index = 0; index < xs.length; index += 1) {
      west = Math.min(west, xs[index]);
      east = Math.max(east, xs[index]);
      south = Math.min(south, ys[index]);
      north = Math.max(north, ys[index]);
    }
  }

  const room = Math.min((right - left - 2 * AREA_MARGIN_MM) / Math.max(1, east - west), (top - bottom - 2 * AREA_MARGIN_MM) / Math.max(1, north - south));
  const scale = Math.max(LEAST_SCALE, Math.min(1, room));

  for (const { xs, ys } of paths) {
    for (let index = 0; index < xs.length; index += 1) {
      xs[index] = (xs[index] - (west + east) / 2) * scale;
      ys[index] = (ys[index] - (south + north) / 2) * scale;
    }
  }

  return movePaths(paths, (left + right) / 2, (top + bottom) / 2);
}

function byId(id) {
  return document.getElementById(id);
}

/** How long the note stays once its line is finished. */
const NOTE_LINGERS_MS = 200;
/** In WebGL, how long the note shows at least, and the times of its swipes in style.css, so that it does not go halfway through one. */
const LEAST_NOTE_MS = 1500;
/** As long as note-leaves in style.css. */
const NOTE_FADES_MS = 1100;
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

/** The note says one more thing. Its line stays as long as it was, or the highlighter's stroke would no longer fit it. */
function sayHaveFun() {
  const line = byId("compiling").querySelector("p");

  line.style.inlineSize = `${line.offsetWidth}px`;
  line.querySelector("span").textContent = "Have fun!";
}

/** Fades the note out over the paper, which is there to be drawn on already. */
function letNoteGo() {
  byId("compiling").classList.add("leaving");
  setTimeout(hideCompiling, NOTE_FADES_MS);
}

function showProblem(message) {
  hideCompiling();
  byId("problem").hidden = false;
  byId("problem-text").textContent = message;
}

/** For what went wrong once, and does not stop the page. */
function showPassingProblem(message) {
  showProblem(message);
  setTimeout(() => {
    if (byId("problem-text").textContent === message) {
      byId("problem").hidden = true;
    }
  }, 8000);
}

/** The copy of each line's points that undo shares between its steps. */
const keptPoints = new WeakMap();

/** The points of a line as they are now. Lines only grow at their end, so one that is finished is copied once. */
function keepPoints(points) {
  let kept = keptPoints.get(points);

  if (kept?.length !== points.length) {
    kept = points.slice();
    keptPoints.set(points, kept);
    keptPoints.set(kept, kept);
  }

  return kept;
}

/** A dot has a single point, so the pen gets somewhere to go. */
function listLinePoints({ points }) {
  const [first] = points;

  return points.length === 1 ? [first, { x: first.x + DOT_MM, y: first.y }] : points;
}

/** Moves paths so that the middle of them all is at a place. */
function centrePaths(paths, { x, y }) {
  const box = findBox(paths);

  return box ? movePaths(paths, x - (box.left + box.right) / 2, y - (box.bottom + box.top) / 2) : paths;
}

/** A hand that made way for your own line goes on this long after it. */
const RESUME_AFTER_MS = 900;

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
      this.simulation.tracksChanges = true;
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
    this.placer = new TextPlacer(this, byId("placed-words"), byId("waiting-words"));
    this.learnedHandwriting = new LearnedHandwriting(() => {
      this.placer.forget();

      if (this.waitingWriting.length > 0) {
        this.planWaitingWriting();
        return;
      }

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
    /** What was on the sheet before the drawn lines: an example, some writing or an imported file. A performance whose pens are all named, or null. */
    this.basis = null;
    /** What a link to this sheet would name: its text or example while nothing has been added to it. */
    this.sheetContent = { content: "freehand" };
    /** Goes up with each change to the drawing, so that the page can tell whether it has been kept. */
    this.edits = 0;
    /** True while the ink of a whole drawing is made or moved, when nothing else may touch the sheet. */
    this.busy = false;
    /** Texts and drawings that wait for the pen, or for their learned hand to load. One that has `started` goes on where it was. */
    this.waitingWriting = [];
    /** What the panels cover of the paper, in CSS pixels, set by the page. */
    this.covered = () => ({ left: 0, right: 0, top: 0, bottom: 0 });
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
    /** True while the canvas shows the ink of the Sketch screen. */
    this.lent = false;
    /** That ink, once there is some. */
    this.sketchInk = null;

    this.applyQuality();
    this.applySurface();
    watchPagePalette(this.settings);
    this.planPerformance();
    this.history = this.svg ? null : new HistoryStack({
      limit: MOST_HISTORY_STEPS,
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
    /** The size of undo after the last step was kept. */
    this.historyBytesBefore = 0;
    /** The share that is done while a step is replayed, and null otherwise. */
    this.historyProgress = null;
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
    this.updateHistoryButtons();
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

    this.historyState = { gpu: true, ink, sheet: task.sheet };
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

    this.history.measureStep(this.simulation.historyBytes - this.historyBytesBefore);
    this.thinHistory();

    // What is left was not recorded from a clean sheet, so the oldest is lost.
    const gpuEntries = [...this.history.undoEntries, ...this.history.redoEntries].filter((entry) => entry.state?.gpu);

    while (gpuEntries.length > FEWEST_KEPT && this.simulation.historyBytes > this.gpuHistoryBudget) {
      const oldest = gpuEntries.shift();

      if (!oldest.state.ink.recording?.complete) {
        this.history.remove(oldest);
      }
    }

    this.history.trim();
    this.historyBytesBefore = this.simulation.historyBytes;
    this.updateHistoryButtons();
  }

  /** Keeps undo within its memory: steps that are not near give up their snapshot, and are replayed if they are wanted. */
  thinHistory() {
    while (this.simulation.historyBytes > this.gpuHistoryBudget) {
      // A blank sheet takes no memory, and is a good place to replay from.
      const entry = this.history.findLeastMissed((state) => state?.gpu, ({ ink }) => ink.bytes > 0 && ink.recording?.complete);

      if (!entry) {
        return;
      }

      const { state } = entry;

      entry.state = { gpu: false, recording: state.ink.recording, sheet: state.sheet };
      this.disposeHistoryState(state);
    }
  }

  /** Whether the next stroke will probably push the oldest step out of undo. Steps that can be replayed are never pushed out. */
  get isUndoNearlyFull() {
    return Boolean(this.history && this.simulation)
      && this.history.undoEntries.some(({ state }) => state.gpu && !state.ink.recording?.complete)
      && this.history.isNearlyFull(this.simulation.historyBytes, this.gpuHistoryBudget);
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

      // The ink on the sheet is on its way to another state.
      if (this.busy) {
        this.scheduleHistorySnapshot();
        return;
      }

      // The last line is not on the sheet yet, so a snapshot would miss it.
      if ((this.inkIsWaiting || this.playing) && this.simulation.stampCount > 0) {
        this.scheduleHistorySnapshot();
        return;
      }

      const previousCache = this.historyState;
      const sheet = this.describeSheet();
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
        this.adoptHistorySnapshot({ previousCache, sheet }, job.ink);
        return;
      }

      const task = { job, previousCache, sheet, dirtyTiles };

      this.historyJob = task;
      this.scheduleHistoryJobStep(task);
    }, delay);
  }

  /** What is on the sheet apart from its ink, so that undo brings back a drawing that can still be replayed and exported. */
  describeSheet() {
    const { blank, basis, performance, sheetContent, lastMedium } = this;
    // Lines without a pen of their own are from the one in the settings, which may be another by the time they are back.
    const pen = keepPen(this.settings);
    const drawnLines = this.drawnLines.map(({ points, tool }) => ({ points: keepPoints(points), tool: tool ?? pen }));

    return { drawnLines, blank, basis, performance, sheetContent, lastTool: this.lastTool ?? pen, lastMedium, freehandStrokes: [...this.freehandStrokes] };
  }

  /** Puts touches on the sheet that still wait for the next ink step. With `now` they do not wait for the shaders either. */
  settleTouches({ now = false } = {}) {
    if (this.simulation?.stampCount > 0 && (now || !this.inkIsWaiting)) {
      this.keepEarlierInk();
      stepInk(this, 0, { now: true });
      this.markChangedAreas();
    }
  }

  markChangedAreas() {
    for (const area of this.simulation?.takeChangedAreas?.() ?? []) {
      this.markHistoryDirty(area);
    }
  }

  takeHistoryState() {
    if (this.svg || !this.simulation) {
      return null;
    }

    this.settleTouches();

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
        sheet: this.describeSheet(),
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

    Object.assign(this, state.sheet, { drawnLines: state.sheet.drawnLines.map((line) => ({ ...line })), freehandStrokes: [...state.sheet.freehandStrokes] });
    this.freehand = null;
    this.waitingWriting = this.waitingWriting.filter(({ started }) => !started);
    this.freehandRun = null;
    // Neither a replay nor writing goes on over what came back.
    this.time = this.playedDuration;
    this.edits += 1;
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
    // What has yet to be written is the last thing you did.
    if (this.waitingWriting.at(-1)?.started === undefined && this.waitingWriting.length > 0) {
      this.waitingWriting.pop();
      return true;
    }

    if (this.svg || !this.simulation || !this.history?.canUndo) {
      return false;
    }

    const current = this.takeCurrentHistoryState();

    if (!current) {
      return false;
    }

    return this.goToHistory(this.history.undo(current), current, (target) => this.history.redo(target));
  }

  redo() {
    if (this.svg || !this.simulation || !this.history?.canRedo) {
      return false;
    }

    const current = this.takeCurrentHistoryState();

    if (!current) {
      return false;
    }

    return this.goToHistory(this.history.redo(current), current, (target) => this.history.undo(target));
  }

  /** Puts a state from undo on the sheet, at once if it has a snapshot. */
  goToHistory(target, current, turnBack) {
    if (target.gpu) {
      return this.restoreHistory(target, current.ink);
    }

    this.finishFreehandLine();
    clearTimeout(this.historyTimer);
    this.whileBusy(() => this.replayHistory(target, current)).catch((error) => {
      console.error("An undo step could not be replayed.", error);
      turnBack(target);
      // The sheet is somewhere between the two, so all of it is put back.
      this.restoreHistory(current);
    }).finally(() => {
      this.historyProgress = null;
      this.updateHistoryButtons();
    });

    return true;
  }

  /**
   * Makes the ink of a step that has no snapshot any more, from the nearest one before it. The steps passed on the way get
   * their snapshots back, so that going on in the same direction is quick.
   */
  async replayHistory({ recording, sheet }, current) {
    const { simulation, history } = this;
    const steps = [...history.undoEntries, ...history.redoEntries];
    const [nearest] = [current, ...steps.map(({ state }) => state)]
      .filter((state) => state?.gpu && leadsTo(state.ink.recording, recording))
      .sort((a, b) => b.ink.recording.count - a.ink.recording.count);
    const from = nearest?.ink.recording.count ?? 0;
    const passed = steps.filter(({ state }) => state && !state.gpu && state.recording.count >= from && leadsTo(state.recording, recording))
      .sort((a, b) => a.state.recording.count - b.state.recording.count);
    const ownRecording = simulation.recording;
    let ink;

    const takeSnapshot = (mark) => {
      this.markChangedAreas();

      const snapshot = takeGpuInk(simulation, { previous: this.historyPrevious, dirtyTiles: this.historyDirtyTiles });

      snapshot.recording = mark;
      this.historyPrevious = snapshot;
      this.historyDirtyTiles.clear();

      return snapshot;
    };

    this.historyProgress = 0;
    this.updateHistoryButtons();
    // This is all in the recording already.
    simulation.recording = null;

    try {
      if (nearest) {
        putGpuInkBack(simulation, nearest.ink, current.ink);
      } else {
        simulation.clear();
      }

      simulation.takeChangedAreas();
      this.historyPrevious = nearest?.ink ?? null;
      this.historyDirtyTiles.clear();

      await replaySheet(simulation, { ...recording, events: recording.events.slice(0, recording.count) }, this.quality, (share) => {
        this.historyProgress = share;
        this.updateHistoryButtons();
      }, {
        from,
        stops: passed.map(({ state }) => state.recording.count),
        onReach: () => {
          const entry = passed.shift();

          entry.state = { gpu: true, ink: takeSnapshot(entry.state.recording), sheet: entry.state.sheet };
          this.thinHistory();
        },
      });
      ink = takeSnapshot(recording);
      simulation.makePaper(this.settings);
    } finally {
      simulation.recording = ownRecording;
    }

    this.restoreHistory({ gpu: true, ink, sheet }, ink);
    this.trimHistory();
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
      return Boolean(this.freehand.writing) || (this.freehand.calligraphy?.isOnPaper ?? false);
    }

    return !this.blank && this.time > 0 && this.time < this.playedDuration;
  }

  /** True while the page writes or replays by itself. A calligraphy line that still trails your pointer is yours. */
  get isPerforming() {
    return this.isPlayingPen && !this.freehand?.calligraphy;
  }

  /** The highlighter's part is always planned, so it can be switched on after the writing is done. */
  get playedDuration() {
    const { highlightWords } = this.settings;

    return highlightWords ? this.performance.duration : this.performance.highlightFrom;
  }

  /**
   * The time to store with a sheet: Infinity once all of it is drawn. The clock itself may stand at the end of a plan that undo
   * has since replaced, and a sheet opened with that would have its lines drawn a second time.
   */
  get timeToKeep() {
    return this.freehand || (!this.blank && this.time >= this.playedDuration) ? Infinity : this.time;
  }

  measurePage() {
    const aspect = Math.max(1, this.canvas.clientWidth) / Math.max(1, this.canvas.clientHeight);
    const width = Math.max(SMALLEST_PAGE.width, SMALLEST_PAGE.height * aspect);

    return { width, height: width / aspect };
  }

  /** Cuts a new sheet when the window changes shape, and puts the ink of the old one on it. */
  async fitPage() {
    const page = this.measurePage();

    if (Math.abs(page.width - this.page.width) + Math.abs(page.height - this.page.height) < 1) {
      return;
    }

    if (this.busy || this.freehand?.down) {
      setTimeout(() => this.fitPage(), 300);
      return;
    }

    this.setWritingAside();
    this.finishPerforming();
    this.writeWaitingLines();
    this.layFreshSheet();
    this.settleTouches();

    if (this.svg || this.blank) {
      this.page = page;
      this.applyQuality();
      this.needsDrawing = true;
    } else {
      await this.whileBusy(async () => {
        const { simulation } = this;
        const recording = simulation.recording.complete ? simulation.recording.take() : null;
        const ink = await takeInkAsync(simulation);

        this.page = page;
        this.applyQuality();
        putInkBack(simulation, ink);
        simulation.recording.resume(recording);
        this.redrawAll = true;
        this.needsDrawing = true;
      });
    }

    this.view = this.limitView(this.view, this.settings.zoom);

    if (this.gl?.isWebGpu && this.renderer) {
      this.draw();
    }
  }

  async whileBusy(act) {
    this.busy = true;

    try {
      return await act();
    } finally {
      this.busy = false;
    }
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
      sayHaveFun();
      await wait(NOTE_LINGERS_MS);
      // The writing starts once its paper can be seen.
      this.inkIsWaiting = false;
      letNoteGo();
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

    // draw() goes by this: a canvas handed to the compositor's worker tells its old size until a new frame is drawn.
    this.canvasScale = scale;

    if (this.svg && this.svgScene?.compositor) {
      // It cannot be resized from here either. The worker sizes it as it draws the frame asked for now.
      if (this.askedSize !== `${width}x${height}`) {
        this.askedSize = `${width}x${height}`;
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

  /** Lets another sheet draw on the canvas of the page. Says whether anything else was on it. */
  lendCanvas(width, height) {
    const { canvas } = this;
    const isNew = !this.lent || canvas.width !== width || canvas.height !== height;

    this.lent = true;

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    return isNew;
  }

  takeCanvasBack() {
    if (!this.lent) {
      return;
    }

    this.lent = false;
    this.resizeCanvas();
    this.redrawAll = true;
    this.draw();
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
  writeText(page, { settings, seed } = this) {
    if (settings.letters === "own") {
      return layOutHandwriting(settings.text, settings, page, seed);
    }

    const learnedWords = this.learnedHandwriting.find(settings.text, settings.letters);

    return learnedWords ? layOutHandwriting(settings.text, settings, page, seed, learnedWords) : [];
  }

  /** Writes in one part of the page, given in mm from its middle. */
  writeInArea(area, margin = HANDWRITING_MARGIN_MM, writing = this) {
    const size = {
      width: area.right - area.left + margin * 2,
      height: area.top - area.bottom + margin * 2,
    };

    return movePaths(this.writeText(size, writing), (area.left + area.right) / 2, (area.top + area.bottom) / 2);
  }

  /** The words as they would be written now. Until a learned hand is ready, built-in letters show about how big they will be. */
  planText() {
    const { settings } = this;
    // Only one text can be learned at a time, and those that were placed go first.
    const waiting = this.waitingWriting.find(({ performance }) => !performance);
    const mayAsk = !waiting || this.learnedHandwriting.has(settings.text, settings.letters) || (waiting.settings.text === settings.text && waiting.settings.letters === settings.letters);
    const paths = mayAsk || settings.letters === "own" ? this.writeInArea(this.findOpenArea(), 0) : [];

    if (paths.length > 0 || settings.letters === "own" || !settings.text.trim()) {
      return { paths, ready: true };
    }

    return { paths: this.guessPaths(this), ready: false };
  }

  /** About as much room as the words will take, while their hand still loads. */
  guessPaths({ settings, seed, area = this.findOpenArea() }) {
    return this.writeInArea(area, 0, { settings: { ...settings, letters: "own" }, seed });
  }

  writeInNoteArea(writing = this) {
    return this.writeInArea(this.webPage.findNoteArea(this.page), HANDWRITING_MARGIN_MM, writing);
  }

  /** The part of the sheet that shows between the panels, in mm from its middle. `whole` is for a view of the whole sheet. */
  findOpenArea({ whole = false } = {}) {
    const { canvas, page, shownView } = this;
    const { left, right, top, bottom } = this.covered();
    const { x, y, zoom } = whole ? { x: 0, y: 0, zoom: 1 } : shownView;
    const scale = page.width / Math.max(1, canvas.clientWidth) / zoom;

    return {
      left: x - page.width / 2 / zoom + left * scale,
      right: x + page.width / 2 / zoom - right * scale,
      top: y + page.height / 2 / zoom - top * scale,
      bottom: y - page.height / 2 / zoom + bottom * scale,
    };
  }

  /** The lines drawn by hand, as a performance after what was on the sheet before them. */
  planDrawing() {
    const { settings } = this;
    const paths = [];

    for (const line of this.drawnLines) {
      // A pen that was lifted at once, such as to move the view with two fingers, left nothing.
      if (line.points.length > 0) {
        paths.push(createPenPath(listLinePoints(line), { pressureSeed: 5 + paths.length, detail: 5, tool: line.tool }));
      }
    }

    if (this.basis && paths.length === 0) {
      return this.basis;
    }

    const lines = performPaths(paths, settings, this.page, this.seed);

    return this.basis ? followPerformance(this.basis, lines) : joinPerformances(lines, performPaths([], settings, this.page, this.seed + 1));
  }

  planPerformance() {
    const { settings } = this;

    if (settings.content === "freehand" && !this.blank) {
      this.usePerformance(this.planDrawing());
      return;
    }

    let paths;
    let sweeps = [];

    if (settings.content === "sketch") {
      paths = layOutExample(settings.sketch, this.seed);
    } else if (settings.content === "freehand") {
      paths = [];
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

  /**
   * Writes a text on the sheet with the pen in use, after whatever is there already. It can be undone like a line.
   * `place` is where its middle goes, or else it fills the part of the sheet in view. It waits for its turn if the pen
   * is busy, or its hand still loads.
   */
  writeOnPage(text, place = null) {
    const { settings, seed } = this;

    settings.text = text;
    saveSettings(settings);

    if (text.trim()) {
      // What was shown under the pointer is what gets written, whatever is chosen or moved before its turn.
      this.waitingWriting.push({ text, place, seed, settings: { ...settings, highlightWords: false }, atOnce: settings.writesAtOnce, area: this.findOpenArea(), onNote: this.overWebPage, performance: null, time: 0, onPaper: false });
      this.seed += 1;
      this.playing = true;
      this.planWaitingWriting();
      this.startWaitingWriting();
    }
  }

  /** Plans the texts whose hand has loaded, in their order. */
  planWaitingWriting() {
    for (const entry of this.waitingWriting) {
      if (!entry.performance && !this.planEntry(entry)) {
        break;
      }
    }

    this.waitingWriting = this.waitingWriting.filter(({ performance }) => performance === null || performance.duration > 0);
  }

  /** Says whether its hand was ready. */
  planEntry(entry) {
    const { place, settings, seed, area, onNote } = entry;

    if (!this.isHandReady(settings)) {
      return false;
    }

    let paths = onNote ? this.writeInNoteArea(entry) : this.writeInArea(area, 0, entry);

    if (place && !onNote) {
      paths = centrePaths(paths, place);
    }

    const sweeps = settings.highlightWords ? layOutHighlights(listWords(paths), settings, seed) : [];
    const steadyHand = { ...settings, pace: settings.pace * 0.6, pressureVariation: 0, looseness: 0 };
    const planned = joinPerformances(
      performPaths(paths, settings, this.page, seed, { calligraphic: settings.calligraphy }),
      performPaths(sweeps, steadyHand, this.page, seed + 1),
    );

    entry.paths = paths;
    entry.performance = paths.length > 0 ? namePens(planned, settings, { highlights: settings.highlightWords }) : { duration: 0 };

    return true;
  }

  isHandReady(settings) {
    return settings.letters === "own" || this.learnedHandwriting.find(settings.text, settings.letters) !== null;
  }

  /** Whether the pen has something to do now, or your own line still goes on. */
  get isHandBusy() {
    const { freehand } = this;

    return this.isPerforming || Boolean(freehand?.down) || (freehand?.calligraphy?.waiting.length ?? 0) > 0;
  }

  /** The next text or drawing that waits, once the pen is free. Gives back whether it started. */
  startWaitingWriting({ atOnce = false } = {}) {
    const [entry] = this.waitingWriting;

    if (!entry?.performance || this.busy || this.isHandBusy) {
      return false;
    }

    // Between two of your own lines the hand keeps out of the way.
    if (entry.started && !atOnce && performance.now() - this.lastStrokeEndedAt < RESUME_AFTER_MS) {
      return false;
    }

    this.waitingWriting.shift();

    if (!entry.started) {
      this.beginPlanned(entry.performance, entry.text);
      entry.started = true;
    }

    this.finishFreehandLine();
    this.writeWaitingLines();
    this.playing = true;
    this.finishedFor = 0;
    this.time = this.performance.duration;
    this.freehand = { writing: entry, down: false };

    if (entry.atOnce) {
      this.finishPerforming();
    }

    return true;
  }

  /** Makes a performance part of the drawing, as one step to undo. The pen has yet to draw it. */
  beginPlanned(planned, text = null) {
    this.finishFreehandLine();
    this.writeWaitingLines();
    this.layFreshSheet();

    const wasBlank = this.blank;

    this.rememberHistory({ coalesce: false });
    this.putPenAway();
    this.basis = wasBlank ? planned : followPerformance(this.planDrawing(), planned);
    this.drawnLines = [];
    this.blank = false;
    this.sheetContent = wasBlank && text !== null ? { content: "text", text } : { content: "freehand" };
    this.edits += 1;
  }

  /** The hand lifts its pen so that you can draw, and goes on from there afterwards. */
  setWritingAside() {
    const writing = this.freehand?.writing;

    if (writing) {
      writing.onPaper = false;
      this.endFreehandStroke();
      this.freehand = null;
      this.waitingWriting.unshift(writing);
    }
  }

  /** Draws all there is to draw at once, with what waits for its turn. */
  finishEverything() {
    do {
      this.finishPerforming();
    } while (this.startWaitingWriting({ atOnce: true }));
  }

  /** Lays an example on a clean sheet, finished or drawn from its first line. `pen` is for examples that ask for none of their own. */
  async openExample(id, { replays = false, pen = DEFAULT_SETTINGS } = {}) {
    const { settings } = this;
    const example = findExample(id);

    if (example.sketch) {
      await this.openPlanned(this.planPlot(await this.plotExample(example, this.seed)), { replays });
      this.sheetContent = { content: "sketch", sketch: id };
      return;
    }

    const hand = { ...settings, ...keepPen(pen), ...example.pen, highlightWords: false };
    const paths = fitPaths(layOutExample(id, this.seed), this.findOpenArea({ whole: true }));
    const planned = joinPerformances(performPaths(paths, hand, this.page, this.seed), performPaths([], hand, this.page, this.seed + 1));

    await this.openPlanned(namePens(planned, hand), { replays });
    this.sheetContent = { content: "sketch", sketch: id };
  }

  findPlotArea() {
    const { left, right, top, bottom } = this.findOpenArea({ whole: true });

    return { left: left + PLOT_MARGIN_MM, right: right - PLOT_MARGIN_MM, top: top - PLOT_MARGIN_MM, bottom: bottom + PLOT_MARGIN_MM };
  }

  /** How much smaller this plot is drawn, so that its paper fits the part of the sheet that shows. */
  measurePlot(plot) {
    const { left, right, top, bottom } = this.findPlotArea();

    return { scale: Math.min(1, (right - left) / plot.width, (top - bottom) / plot.height) };
  }

  /** Everything the pen will do for this plot. Throws if that would take too long, before anything on the sheet changes. */
  planPlot(plot, { speed } = {}) {
    return namePens(performPlot(placePlot(plot, this.findPlotArea()), this.page, { speed }), { ...this.settings, ...keepPen(DEFAULT_SETTINGS), highlightWords: false });
  }

  /** Takes over the paper and the light of a sketch, for a new sheet. What it says nothing about stays. */
  useLook(look) {
    if (Object.keys(look).length === 0) {
      return;
    }

    Object.assign(this.settings, look);
    this.applySurface();
    this.simulation?.makePaper(this.settings);
    this.redrawAll = true;
    saveSettings(this.settings);
  }

  /** Puts a planned drawing on a new sheet, finished, or for the pen to draw now. */
  async openPlanned(performance, { replays = false, look = {} } = {}) {
    this.useLook(look);
    this.basis = performance;
    this.drawnLines = [];
    this.blank = false;
    this.sheetContent = { content: "freehand" };
    this.settings.content = "freehand";
    this.restart({ fade: false });
    this.forgetHistory();
    this.edits = 0;

    if (!replays) {
      await this.showFinished();
    }
  }

  /** Draws a planned drawing on top of the one that is there, as one step to undo. It has a clean sheet's first line if that is empty. */
  addPlanned(performance, { replays = false } = {}) {
    if (replays) {
      this.waitingWriting.push({ performance, paths: null, text: null, time: 0, onPaper: false });
      this.playing = true;
      this.startWaitingWriting();
      return;
    }

    this.setWritingAside();
    this.finishPerforming();
    this.beginPlanned(performance);
    this.playing = true;
    this.finishedFor = 0;
    this.time = this.performance.duration;
    this.freehand = { writing: { performance, time: 0, onPaper: false, started: true }, down: false };
    this.finishPerforming();
  }

  /** Whether the pen that draws by itself can be stopped where it is. The words you write come whole. */
  get canStop() {
    return this.isPerforming && !this.freehand;
  }

  /** Lifts the pen for good. What it has drawn is the drawing. */
  stopPerforming() {
    if (!this.canStop) {
      return;
    }

    const { time } = this;

    this.basis = cutPerformance(this.performance, time);
    this.usePerformance(this.basis);
    this.time = this.playedDuration;
    this.paused = false;
    this.svgScene?.seek(Infinity);
    this.edits += 1;
    this.sheetContent = { content: "freehand" };
    this.scheduleHistorySnapshot();
    this.needsDrawing = true;
  }

  /** Puts all the ink of the planned performance on the sheet at once. */
  async showFinished() {
    await this.whileBusy(async () => {
      const { performance, settings } = this;
      const { tool } = this.findTool(performance.duration);

      this.time = performance.duration;
      this.finishedFor = 0;
      this.tool = tool;
      this.lastTool = tool;
      this.toolSettings = this.describeTool(tool);
      this.medium = PENS[this.toolSettings.pen];
      this.lastMedium = this.medium;

      if (this.svg) {
        this.svgScene.seek(Infinity);
      } else {
        await replayPerformance(this.simulation, performance, settings, this.quality, Infinity, { fast: true });
      }

      this.redrawAll = true;
      this.needsDrawing = true;
    });
    this.scheduleHistorySnapshot(0);
  }

  /** Draws at once all that is left of a replay or of writing. */
  finishPerforming() {
    this.paused = false;

    if (!this.isPerforming) {
      return;
    }

    if (this.svg && !this.freehand) {
      this.time = this.playedDuration;
      this.svgScene.seek(Infinity);
      this.needsDrawing = true;
      return;
    }

    while (this.isPerforming) {
      const { performance, time } = this.freehand?.writing ?? this;
      // Ink that is smudged later has to be as dry by then as if it had been drawn slowly.
      const untilWorked = findWorkedTime(performance, time);
      const seconds = untilWorked > 0 ? Math.min(FINISHING_STEP_SECONDS, untilWorked) : 1 / 60;

      if (this.freehand) {
        this.moveWritingPen(seconds);
      } else {
        this.movePerformedPen(seconds);
      }

      this.keepEarlierInk();
      stepInk(this, 1 / 60);
      this.markAllHistoryDirty();
    }

    this.redrawAll = true;
    this.needsDrawing = true;
  }

  /** Makes a drawing out of a sheet that was saved as a text or an example, so that what comes next adds to it. */
  keepAsDrawing() {
    const { settings } = this;
    const { content, text, sketch } = settings;

    if (content !== "freehand") {
      this.basis = namePens(this.performance, settings, { highlights: settings.highlightWords });
      this.sheetContent = content === "text" ? { content, text } : { content, sketch };
      settings.content = "freehand";
      this.usePerformance(this.basis);
    }

    // An older example left its own nib in the settings, and yours beside it.
    this.putPenAway();
    Object.assign(settings, settings.ownPen);
    settings.ownPen = {};
    this.toolSettings = this.describeTool(this.tool);
  }

  /** Undo does not go back past this. */
  forgetHistory() {
    if (!this.history) {
      return;
    }

    clearTimeout(this.historyTimer);
    this.cancelHistoryJob();
    this.history.clear();
    this.resetHistoryTiles();
    this.updateHistoryButtons();
  }

  /** Starts again on a clean sheet. */
  restart({ fade = true, newVariation = false } = {}) {
    if (newVariation) {
      this.seed += 1;
    }

    clearTimeout(this.replanTimer);
    this.waitingWriting = [];
    this.svgScene?.reset();
    this.planPerformance();
    this.toolSettings = this.settings;
    this.paused = false;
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
    this.waitingWriting = [];
    this.basis = null;
    this.drawnLines = [];
    this.sheetContent = { content: "freehand" };
    this.edits = 0;
    this.blank = this.settings.content === "freehand";

    if (this.automaticQuality.interrupted) {
      this.automaticQuality = new AutomaticQuality();
      this.applyQuality();
    }

    this.restart({ newVariation: true });
    this.scheduleHistorySnapshot(600);
  }

  /** Draws everything on the sheet again from the first line. Undo brings back the sheet as it was. */
  replayLines() {
    this.finishEverything();
    this.putPenAway();
    this.rememberHistory({ coalesce: false });
    this.blank = false;
    this.restart({ newVariation: true });
  }

  /** A copy of everything needed to carry on with this sheet later, or to make it again. The ink itself is slow to copy. */
  takeDrawing({ withInk }) {
    this.layFreshSheet();
    this.finishEverything();
    this.writeWaitingLines();
    this.settleTouches();

    const { basis, sheetContent, settings, page, seed, view, shownView, tip, drawnLines, tool, lastTool, simulation, performance } = this;

    return structuredClone({
      settings,
      page,
      shownView,
      quality: this.qualityName,
      seed,
      time: this.timeToKeep,
      view,
      tip,
      drawnLines: this.blank ? [] : drawnLines,
      basis: this.blank ? null : basis,
      sheetContent,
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
    const { settings: savedSettings, quality: savedQuality, seed, time, view, tip, drawnLines, tool, lastTool, highlightedLast, recording, ink, page: savedPage, performance, basis, sheetContent, usePerformance: useSavedPerformance } = updateOlderDrawing(drawing);
    const settings = updateOlderView(savedSettings);
    // Ink saved on a finer grid would lose its detail on this one.
    const finer = Boolean(ink) && QUALITY_LEVELS[savedQuality]?.detail > this.quality.detail;
    const quality = finer ? savedQuality : this.settings.quality;
    const page = ink?.page ?? savedPage ?? this.page;
    const samePage = Math.abs(page.width - this.page.width) + Math.abs(page.height - this.page.height) < 1;

    // Repeat would soon swap the drawing for a fresh one.
    // The renderer and the memory for undo belong to this browser, and not to the drawing.
    const { renderer, undoBuffer } = this.settings;

    Object.assign(this.settings, DEFAULT_SETTINGS, settings, { quality, renderer, undoBuffer, loop: false });
    clearTimeout(this.replanTimer);

    this.seed = seed;
    this.drawnLines = drawnLines;
    this.basis = useSavedPerformance ? performance : basis ?? null;
    this.sheetContent = sheetContent ?? { content: "freehand" };
    this.waitingWriting = [];
    this.edits = 0;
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

    // Measuring starts on a coarse grid, and ink put back or made on that would keep its rough edges. So a sheet
    // with ink keeps the level found so far, which is no coarser than its own.
    if (settings.quality === "auto" && !ink) {
      this.automaticQuality = new AutomaticQuality();

      if (recording?.complete) {
        this.automaticQuality.startAt(savedQuality);
      }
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
    } else if (recording?.complete) {
      await this.replayRecording(recording);
    } else {
      // Kept by the SVG renderer, which has no ink: run the pen over the sheet again to make it.
      await replayPerformance(this.simulation, this.performance, this.settings, this.quality, this.time, { fast: useSavedPerformance });
    }

    saveSettings(this.settings);

    if (this.gl?.isWebGpu && this.renderer) {
      this.draw();
    }
  }

  /** Makes ink again from what was recorded, quickly rather than exactly if there is much of it. */
  async replayRecording(recording) {
    const { simulation, settings } = this;

    simulation.clear();
    await replaySheet(simulation, recording, this.quality, () => {
      this.redrawAll = true;
      this.needsDrawing = true;
    }, { mostSteps: QUICK_REPLAY_STEPS });
    simulation.makePaper(settings);
    // The replay was recorded too, but the first recording is the exact one.
    simulation.recording.resume(recording);
    this.redrawAll = true;
    this.needsDrawing = true;
  }

  /** What is needed to make this sheet again, but for its recorded ink. Unlike `takeDrawing` it leaves the pen where it is. */
  describeForRecovery() {
    const { settings, page, shownView, seed, view, tip, tool, paused } = this;
    const { drawnLines, sheetContent, lastTool } = this.describeSheet();

    return {
      settings: { ...settings },
      page,
      shownView: { ...shownView },
      quality: this.qualityName,
      seed,
      time: this.timeToKeep,
      view: { ...view },
      tip: { ...tip },
      drawnLines,
      sheetContent,
      tool,
      lastTool,
      highlightedLast: this.lastMedium === highlighter,
      paused: Boolean(paused),
      webGpu: Boolean(this.gl?.isWebGpu),
    };
  }

  /** The recording as it is now, or null where the plan alone says what the sheet should look like. */
  markRecording() {
    // Writing that is still under way is in the plan already, and comes back finished.
    const isWriting = Boolean(this.freehand?.writing) || this.waitingWriting.some(({ started }) => started);

    return this.simulation?.recording.complete && !isWriting ? this.simulation.recording.mark() : null;
  }

  /** Puts a sheet back that the page stored by itself. A pen that was drawing by itself goes on. */
  async bringBackSheet(drawing) {
    const { page } = drawing;
    const samePage = Math.abs(page.width - this.page.width) + Math.abs(page.height - this.page.height) < 1;

    if (!samePage && Number.isFinite(drawing.time)) {
      // The plan is laid out for the size of the page, so on another size the pen cannot go on where it was.
      drawing.recording = null;
    }

    await this.whileBusy(() => this.openDrawing(drawing));
    this.paused = Boolean(drawing.paused);
    this.forgetHistory();
    this.keepAsDrawing();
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
    // All touches that land together get the same ink, so these cannot wait for those of the next pen.
    this.settleTouches({ now: true });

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
    this.change("surface", "paper", { restarts: this.overWebPage && settings.content !== "freehand" });
  }

  needsWritingAgain(key) {
    const { content, calligraphy } = this.settings;

    // What is on the sheet of a drawing stays as it is.
    if (content === "freehand") {
      return false;
    }

    if (content === "text" && (key === "calligraphy" || (calligraphy && CALLIGRAPHY_KEYS.has(key)))) {
      return true;
    }

    return REPLAN_KEYS.has(key);
  }

  change(key, value, { restarts = this.needsWritingAgain(key) } = {}) {
    // A change of pen is for the next line, and not for those already there.
    if (KEPT_PEN_KEYS.has(key) && this.settings.content === "freehand") {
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
      rememberForReload({ ...this.settings, ...this.sheetContent });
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

  /** Swaps every setting at once, and starts on a clean sheet unless the drawing is to stay. */
  useSettings(settings, { restarts = true } = {}) {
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
    this.redrawAll = true;
    this.svgScene?.setPlanned(this.performance, this.settings);

    if (restarts) {
      this.restart();
    }
  }

  describeTool(tool) {
    return tool ? { ...this.settings, ...tool } : this.settings;
  }

  /** Once another pen touches the sheet, the ink already there stops following the settings. */
  keepEarlierInk() {
    if (!this.simulation || (this.simulation.stampCount === 0 && !this.medium.isWet)) {
      return;
    }

    if (this.tool !== this.lastTool) {
      const previous = this.describeTool(this.lastTool);
      const current = this.describeTool(this.tool);
      const sameLook = this.lastMedium === this.medium && JSON.stringify(keepPen(previous)) === JSON.stringify(keepPen(current));

      if (!sameLook) {
        this.simulation.keepInk(previous, describeInkPhysics(previous), this.lastMedium.delivery(previous));
        addInkedTiles(this.simulation, this.historyPrevious, this.historyDirtyTiles);
        this.redrawAll = true;
      }

      this.lastTool = this.tool;
    }

    this.lastMedium = this.medium;
  }

  /** The settings for the line being drawn, and when the hand next changes ink or nib. */
  findTool(time, performance = this.performance) {
    let held = null;

    for (const { from, tool } of performance.tools) {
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
      if (this.freehand && !this.medium.isWet) {
        this.svgScene.penDown({ x: fromX, y: fromY }, { x: toX, y: toY }, seconds, pressure, this.toolSettings, this.medium, turn);
      }

      return;
    }

    // Touches of the pen before this one go on the sheet with its own ink.
    if (this.simulation.stampCount > 0 && (this.touchedWith?.tool !== this.tool || this.touchedWith.medium !== this.medium)) {
      stepInk(this, 0, { now: true });
    }

    this.touchedWith = { tool: this.tool, medium: this.medium };

    touchPaper(this.simulation, this.medium, this.toolSettings, { x: fromX, y: fromY }, { x: toX, y: toY }, seconds, pressure, turn);
  }

  /** Starts a stroke for the export, timed after what the planned hand has already done. */
  beginFreehandStroke(settings = this.settings) {
    this.freehandClock = Math.max(this.freehandClock, this.performance?.duration ?? 0);
    this.freehandRun = { start: this.freehandClock, settings: { ...settings }, medium: this.medium, segments: [] };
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

  readPerformance(time, performance = this.performance) {
    const { x, y, height, pressure, turn } = performance;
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
      Object.assign(this.toolSettings, describeWordHighlighter(this.settings));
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

  /** Writes on over what is already on the sheet, as if a hand drew each line there. */
  moveWritingPen(seconds) {
    const { writing } = this.freehand;
    const { performance } = writing;
    const { tool, until } = this.findTool(writing.time, performance);
    const end = Math.min(performance.duration, until, writing.time + seconds);
    const step = 1 / SAMPLES_PER_SECOND;
    const first = this.readPerformance(writing.time, performance);
    let previous = first;
    let travelled = 0;

    this.tool = tool;
    this.toolSettings = this.describeTool(tool);
    this.medium = PENS[this.toolSettings.pen];

    for (let time = writing.time; time < end; time += step) {
      const span = Math.min(step, end - time);
      const next = this.readPerformance(time + span, performance);

      if (previous.touching && next.touching) {
        if (!writing.onPaper) {
          writing.onPaper = true;
          this.beginFreehandStroke(this.toolSettings);
        }

        this.putPenDown(previous.x, previous.y, next.x, next.y, span, next.pressure, next.turn);
      } else {
        writing.onPaper = false;
        this.endFreehandStroke();
        this.freehandClock += span;
      }

      travelled += Math.hypot(next.x - previous.x, next.y - previous.y);
      previous = next;
    }

    this.penSpeed = seconds > 0 ? travelled / seconds : 0;
    this.penPressure = previous.touching ? previous.pressure : 0;
    this.penHeight = previous.height;
    this.penTurn = previous.turn;
    this.turnPen(previous.x - first.x, previous.y - first.y);
    this.tip = { x: previous.x, y: previous.y };
    writing.time = end;

    // Another pen starts another stroke.
    if (end === until) {
      writing.onPaper = false;
      this.endFreehandStroke();
    }

    if (end >= performance.duration) {
      this.endFreehandStroke();
      this.freehand = null;
      this.lastStrokeEndedAt = globalThis.performance.now();
      this.scheduleHistorySnapshot();
    }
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

    if (wetTool && down && this.simulation) {
      PENS[this.settings.wetTool].work(this.simulation, this.settings, {
        from: start, to: { x: motion.x, y: motion.y }, seconds, pressure: this.freehand.pressure ?? 1, direction: this.penDirection,
      });
      this.needsDrawing = true;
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

    if (pen?.writing) {
      return;
    }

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

      // Water and air leave no line to draw again.
      if (this.settings.wetTool === "none") {
        this.rememberPoint(DOT_MM);
      }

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

    this.startWaitingWriting();

    if (this.paused && this.isPerforming) {
      // The pen waits where it is, and the ink goes on.
      this.penSpeed = 0;
      this.needsDrawing = true;
    } else if (this.freehand) {
      if (this.freehand.writing) {
        this.moveWritingPen(scaled);
      } else if (this.freehand.calligraphy) {
        this.moveCalligraphyPen(scaled);
      } else {
        this.moveFreehandPen(scaled);
      }

      this.needsDrawing = true;
    } else if (this.time < this.playedDuration) {
      this.movePerformedPen(scaled);
      this.needsDrawing = true;

      if (this.time >= this.playedDuration) {
        this.scheduleHistorySnapshot();
      }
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
    this.markChangedAreas();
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

      shownView.x += (goal.x - shownView.x) * pull;
      shownView.y += (goal.y - shownView.y) * pull;
      shownView.zoom = easeZoom(shownView.zoom, settings.zoom, pull);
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
        dpr: this.canvasScale ?? this.canvas.width / width,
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

    // A blank sheet needs no drawing, but its quality is chosen by how long drawing takes. So the paper is drawn until that is settled.
    if (!this.svg && this.settings.quality === "auto" && this.automaticQuality.isProbing && !this.inkIsWaiting && !this.busy) {
      this.redrawAll = true;
      this.needsDrawing = true;
    }

    const measuring = this.timer && (this.playing || this.needsDrawing);
    if (measuring) {
      this.timer.begin();
    }

    // Writing that plays by itself starts once its ink can be drawn. A line drawn by hand cannot be put off.
    if (this.playing && !this.busy && (!this.inkIsWaiting || (this.freehand && !this.freehand.writing))) {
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

/** What the slider above the tools of a phone changes. */
const SIZE_KEYS = ["nibWidth", "letterSize", "wetRadius"];

/** The tool rail and the settings beside the paper: which tool is in use, and everything about it, the paper and the light. */
function connectTools(playground, { panels, narrow, onRenderer }) {
  const { settings } = playground;
  const memory = new ToolMemory();
  const words = byId("text");
  const writtenWith = byId("written-with");
  const calligraphy = byId("calligraphy");
  const writesAtOnce = byId("writes-at-once");
  const quickWidth = byId("quick-width");
  const quickInput = quickWidth.querySelector("input");
  const quickButtons = [...document.querySelectorAll("[data-quick]")];
  let toolId = panels.handwriting ? "handwriting" : toolIdOf(settings);
  let shownTool = null;
  let sidePanels = null;

  sidePanels = connectSidePanels({
    panels,
    narrow,
    rail: byId("tool-rail"),
    panel: byId("settings-panel"),
    chip: byId("tool-chip"),
    railToggle: byId("toggle-tools"),
    panelToggle: byId("toggle-settings"),
    onMove: showCovered,
  });

  const tabs = connectTabs([...document.querySelectorAll("[data-tab]")], {
    chosen: panels.tab,
    onChoose(name) {
      panels.tab = name;
      savePanels(panels);
      showQuick();
    },
  });

  const fan = createPresetFan({ narrow, listPresets, onPick: pickPreset });
  const rail = createToolRail({
    element: byId("tool-rail"),
    chips: [byId("tool-chip"), byId("quick-tool")],
    memory,
    settings,
    fan,
    hasPresets: (id) => listPresets(id).length > 1,
    onPick: pickTool,
  });
  const panel = createControlPanel({
    elements: {
      penPresets: byId("pen-presets"),
      main: byId("tool-controls"),
      penSettings: byId("pen-settings"),
      handSettings: byId("hand-settings"),
      writingSettings: byId("writing-settings"),
      savePen: byId("save-pen"),
      paperPresets: byId("paper-presets"),
      paperMain: byId("paper-controls"),
      paperSettings: byId("paper-settings"),
      savePaper: byId("save-paper"),
      light: byId("light-controls"),
      renderer: byId("renderer-settings"),
    },
    settings,
    onChange: change,
    onPen: choosePen,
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

  byId("calligraphy-row").append(createSettingHelp(
    "Calligraphy",
    "When on, your own lines are smoothed, drawn a little behind the pointer, swelled on downstrokes and turned with a broad nib. Text is shaped the same way. Its fine controls are under All nib and ink settings, in Calligraphy.",
  ));

  /** Tells the page how much of the paper is under the panels, so that what floats over it keeps clear of them. */
  function showCovered() {
    const { left, right } = sidePanels?.measure() ?? { left: 0, right: 0 };
    const { style } = document.querySelector(".workspace");

    style.setProperty("--covered-left", `${left}px`);
    style.setProperty("--covered-right", `${right}px`);
    showQuick();
  }

  function showQuick() {
    const open = narrow.matches && sidePanels?.isOpen("settings");

    for (const button of quickButtons) {
      button.setAttribute("aria-pressed", String(Boolean(open) && button.dataset.quick === panels.tab));
    }
  }

  function findSizeKey() {
    return SIZE_KEYS.find((key) => findToolById(toolId).main.includes(key));
  }

  function change(key, value) {
    if (key === "renderer") {
      onRenderer(value);
      return;
    }

    playground.change(key, value);

    // A highlighter draws with a colour and width of its own, which are the ones you see here.
    if (settings.pen === "highlighter" && (key === "inkColor" || key === "nibWidth")) {
      playground.change(key === "inkColor" ? "highlightColor" : "highlightWidth", value);
    }

    playground.placer.forget();
    panel.refreshOne(key);
    lightPad.refresh();
    memory.keep(toolId, settings);
    rail.refresh(toolId);
    refreshSize();
    refreshWrittenWith();
  }

  function listPresets(id) {
    const others = TOOLS.filter(({ within }) => within === id).map((tool) => ({ tool: tool.id, name: tool.label, values: memory.recall(tool.id), inUse: toolId === tool.id }));
    const own = panel.listPens()
      .map(({ name, short, values }) => ({ name, short, values: { ...DEFAULT_SETTINGS, ...values } }))
      .filter(({ values }) => toolIdOf(values) === id)
      .map((preset) => ({ ...preset, inUse: toolId === id && PEN_PRESET_KEYS.every((key) => settings[key] === preset.values[key]) }));

    return [...own, ...others];
  }

  /** The tool in use has nothing left to pick, so there a click brings out its presets, or on a phone its settings. */
  function pickTool(id, button) {
    if (id !== toolId) {
      // Text takes up the pen that you put down here.
      memory.keep(toolId, settings);
      useTool(id, memory.recall(id));
    } else if (narrow.matches) {
      showSheet("tool");
    } else {
      fan.show(button, id);
    }
  }

  function pickPreset(from, { values, tool: id = from }) {
    useTool(id, values);
    memory.keep(id, settings);
  }

  function useTool(id, values) {
    memory.keep(toolId, settings);
    toolId = id;
    panels.handwriting = id === "handwriting";
    savePanels(panels);
    playground.applyPen({ values });
    tabs.show("tool");
    refresh();
  }

  function choosePen(preset) {
    const kept = toolId === "handwriting" ? Object.fromEntries(HAND_KEYS.map((key) => [key, settings[key]])) : {};

    playground.applyPen({ values: { ...preset.values, ...kept } });
    memory.keep(toolId, settings);
    refresh();
  }

  function refreshSize() {
    const row = byId(findSizeKey());

    quickWidth.querySelector("span").textContent = document.querySelector(`label[for="${row.id}"]`).textContent;
    Object.assign(quickInput, { min: row.min, max: row.max, step: row.step, value: row.value });
    quickInput.style.setProperty("--filled", row.style.getPropertyValue("--filled"));
  }

  function refreshWrittenWith() {
    if (toolId !== "handwriting") {
      return;
    }

    const pens = panel.listPens().filter(({ values }) => !findToolById(toolIdOf({ ...DEFAULT_SETTINGS, ...values })).wet);
    const keys = PEN_PRESET_KEYS.filter((key) => !HAND_KEYS.includes(key));
    const current = pens.findIndex(({ values }) => keys.every((key) => settings[key] === (values[key] ?? DEFAULT_SETTINGS[key])));

    writtenWith.replaceChildren(...pens.map(({ name }, index) => new Option(name, index)));

    if (current < 0) {
      writtenWith.prepend(new Option("Your own settings", ""));
    }

    writtenWith.value = current < 0 ? "" : String(current);
    writtenWith.onchange = () => {
      if (writtenWith.value) {
        choosePen(pens[Number(writtenWith.value)]);
      }
    };
  }

  /** The tools that share a button on the rail, to change between here. */
  function refreshFamily() {
    const family = listFamily(toolId);
    const place = byId("tool-family");
    const hadFocus = place.contains(document.activeElement);

    place.hidden = family.length < 2;
    place.replaceChildren(...family.map(({ id, label }) => {
      const button = document.createElement("button");

      button.type = "button";
      button.className = "ma-filter";
      button.textContent = label;
      button.setAttribute("aria-pressed", String(id === toolId));
      button.addEventListener("click", () => useTool(id, memory.recall(id)));

      return button;
    }));

    if (hadFocus) {
      place.querySelector('[aria-pressed="true"]')?.focus();
    }
  }

  function refresh() {
    if (toolId !== "handwriting") {
      toolId = toolIdOf(settings);
    }

    const tool = findToolById(toolId);
    const writes = toolId === "handwriting";

    playground.placer.enabled = writes;
    playground.placer.forget();

    if (playground.placer.isActive && toolId !== shownTool && settings.text.trim()) {
      // The hand starts to load now, rather than at the first click.
      playground.isHandReady(settings);
    }

    if (toolId !== shownTool) {
      panel.showTool(tool);
      refreshFamily();
      shownTool = toolId;
    }

    byId("tool-title").textContent = tool.title;
    byId("tool-note").textContent = tool.note ?? "";
    byId("handwriting").hidden = !writes;
    // Words go where you click, but a web page has a place of its own for them.
    byId("write").hidden = !writes || !playground.overWebPage;
    byId("place-hint").hidden = !playground.placer.isActive;
    byId("writing-details").hidden = !writes;
    byId("pen-details").hidden = Boolean(tool.wet);
    byId("calligraphy-row").hidden = Boolean(tool.wet);
    byId("save-pen").hidden = Boolean(tool.wet) || writes;
    calligraphy.checked = settings.calligraphy;
    writesAtOnce.checked = settings.writesAtOnce;

    if (words !== document.activeElement) {
      words.value = settings.text;
    }

    panel.refresh();
    lightPad.refresh();
    rail.refresh(toolId);
    refreshSize();
    refreshWrittenWith();
  }

  /** On a phone, brings up the settings at one of their tabs, or puts them away again. */
  function showSheet(name) {
    const open = !(sidePanels.isOpen("settings") && panels.tab === name);

    tabs.show(name);
    sidePanels.set("settings", open);
  }

  calligraphy.addEventListener("change", () => playground.change("calligraphy", calligraphy.checked));
  writesAtOnce.addEventListener("change", () => {
    settings.writesAtOnce = writesAtOnce.checked;
    saveSettings(settings);
  });
  words.addEventListener("input", () => {
    settings.text = words.value;
    saveSettings(settings);
  });
  byId("write").addEventListener("click", () => {
    if (!words.value.trim()) {
      words.focus();
      return;
    }

    if (!playground.busy) {
      playground.writeOnPage(words.value);
      closeSheet();
    }
  });
  quickInput.addEventListener("input", () => change(findSizeKey(), Number(quickInput.value)));

  for (const button of quickButtons) {
    button.addEventListener("click", () => showSheet(button.dataset.quick));
  }

  function closeSheet() {
    if (narrow.matches) {
      sidePanels.set("settings", false);
    }
  }

  playground.canvas.addEventListener("pointerdown", closeSheet);
  playground.covered = sidePanels.measure;
  showCovered();
  refresh();

  return { refresh, refreshSettings: panel.refresh, pens: panel.pens, papers: panel.papers };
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
    byId("zoom-button").textContent = `${Math.round(settings.zoom * 100)}%`;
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

function connectPointer(playground, viewControls) {
  const { canvas, settings } = playground;
  const touches = new Map();
  let panFrom = null;
  /** The pointer that holds the words, which are written where it lets go. */
  let placing = null;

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
    playground.setWritingAside();
    playground.finishPerforming();
    playground.finishFreehandLine();
    playground.layFreshSheet();
    playground.rememberHistory();

    playground.blank = false;
    playground.sheetContent = { content: "freehand" };
    playground.edits += 1;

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

    if (settings.calligraphy && settings.wetTool === "none" && !PENS[settings.pen].isWet) {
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
        smoother: new PressureSmoother(settings.pressureLag, pressure),
        penTurn: started.turn ?? 0,
        down: true,
      };
    }

    playground.time = playground.performance.duration;
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (playground.busy) {
      return;
    }

    canvas.setPointerCapture(event.pointerId);
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });

    const panning = event.button !== 0 || event.shiftKey || touches.size > 1;

    if (panning) {
      if (playground.freehand?.down) {
        playground.freehand.calligraphy?.forget();
        playground.freehand.down = false;
      }

      placing = null;
      playground.placer.leave();
      settings.follow = false;
      playground.view = { x: playground.shownView.x, y: playground.shownView.y };
      viewControls.refresh();
      panFrom = pagePoint(event);
    } else if (playground.placer.isActive) {
      if (settings.text.trim()) {
        placing = event.pointerId;
        // A view that follows the pen would carry the page away from where you point.
        settings.follow = false;
        playground.view = { x: playground.shownView.x, y: playground.shownView.y };
        viewControls.refresh();
        playground.placer.follow(pagePoint(event), event);
      } else {
        // Without words there is nothing to place yet.
        event.preventDefault();
        byId("text").focus();
      }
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

    if (playground.placer.isActive) {
      playground.placer.follow(pagePoint(event), event);
      return;
    }

    if (playground.freehand?.writing || (playground.freehand?.calligraphy && !playground.freehand.down)) {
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

    if (placing === event.pointerId) {
      placing = null;

      if (event.type === "pointerup" && !playground.busy) {
        playground.placer.follow(pagePoint(event), event);
        playground.placer.write(event);
      }

      // A finger is gone once it lets go, and has nothing to follow.
      if (event.pointerType === "touch") {
        playground.placer.leave();
      }

      return;
    }

    playground.finishFreehandLine();
  }

  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", () => playground.placer.leave());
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

function connectHistory(playground) {
  const undo = byId("undo");
  const redo = byId("redo");
  /** The button that shows how far a replay is. */
  let asked = undo;

  function refresh() {
    const progress = playground.historyProgress ?? null;

    undo.disabled = !playground.history?.canUndo;
    redo.disabled = !playground.history?.canRedo;

    for (const button of [undo, redo]) {
      button.classList.toggle("replaying", progress !== null && button === asked);
      button.style.setProperty("--done", progress ?? 0);
    }

    const isNearlyFull = Boolean(playground.history?.canUndo) && playground.isUndoNearlyFull;
    const steps = playground.history?.undoEntries.length ?? 0;

    undo.classList.toggle("nearly-full", isNearlyFull);
    undo.setAttribute("aria-label", isNearlyFull ? "Undo. Its memory is nearly full" : "Undo");
    // The warning has a tooltip of its own, as those of the browser can be as wide as the window.
    undo.title = !playground.history?.canUndo ? "Nothing to undo" : isNearlyFull ? "" : "Undo (Ctrl+Z)";
    byId("undo-steps").textContent = steps;
    redo.title = playground.history?.canRedo ? "Redo (Ctrl+Shift+Z)" : "Nothing to redo";
  }

  playground.onHistoryChange = refresh;

  /** Goes a step back or on. While one is replayed, what is asked for in the meantime waits for it. */
  let waiting = Promise.resolve();

  function go(direction) {
    if (playground.historyProgress === null) {
      asked = byId(direction);

      return playground.busy || playground[direction]();
    }

    waiting = waiting.then(async () => {
      while (playground.historyProgress !== null) {
        await new Promise((resolve) => setTimeout(resolve, 30));
      }

      return go(direction);
    });
  }

  undo.addEventListener("click", () => go("undo"));
  redo.addEventListener("click", () => go("redo"));
  window.addEventListener("keydown", (event) => {
    // While something is typed, these undo the typing.
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.target.closest?.("textarea, input[type=text], dialog[open].drawings")) {
      return;
    }

    const key = event.key.toLowerCase();

    if (key === "z") {
      event.preventDefault();
      go(event.shiftKey ? "redo" : "undo");
    } else if (key === "y") {
      event.preventDefault();
      go("redo");
    }
  });
  refresh();
}

/** The seldom needed parts, each opened from the menu of the drawing. */
function connectWorkbench(playground) {
  const workbench = byId("workbench");
  const minimise = byId("workbench-close");
  const tabs = [...document.querySelectorAll("[data-workbench-tab]")];
  const panels = [...workbench.querySelectorAll("[data-workbench-panel]")];
  const home = workbench.parentElement;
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
    // The ink of the Sketch screen has a sheet of its own, and no undo.
    const sketch = playground.sketchInk?.isActive ? playground.sketchInk : null;
    const { simulation, history, historyState } = sketch ? { simulation: sketch.scene ? null : sketch.simulation } : playground;
    const undo = history?.undoEntries ?? [];
    const redo = history?.redoEntries ?? [];
    const entries = [...undo, ...redo];
    const gpuEntries = entries.filter((entry) => entry.state?.gpu);
    const gpuBytes = simulation?.historyBytes ?? 0;
    const memory = performance.memory;
    const now = performance.now();
    const frame = playground.frameIntervalMilliseconds;
    const cpu = playground.frameCpuMilliseconds;
    const gpu = sketch ? null : playground.timer?.gpuMilliseconds ?? null;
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
    const lines = `${sketch ? sketch.lineCount : playground.drawnLines.length} lines`;

    setText("debug-sheet", simulation ? `${lines}/${simulation.wetAreas.length} wet` : lines);
    const { time, performance: { duration } } = sketch ?? playground;
    const isPlaying = sketch ? sketch.isDrawing && !sketch.paused : playground.playing;

    setText("debug-simulation", `${isPlaying ? "play" : "pause"} ${time.toFixed(1)}/${duration.toFixed(1)}s·s${playground.seed}`);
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

  function refresh() {
    for (const tab of tabs) {
      const picked = tab.dataset.workbenchTab === active;
      tab.setAttribute("aria-pressed", String(picked));
    }

    for (const panel of panels) {
      panel.hidden = panel.dataset.workbenchPanel !== active;
    }

    // What the pen is doing is for watching while you draw, so it is a small island and not a panel.
    workbench.classList.toggle("island", active === "pen");
    workbench.classList.toggle("compact", active === "debug");
  }

  /** The Sketch and Drawings screens lie over everything else on the page, so what should show there has to be inside them. */
  function findPlace() {
    const screen = [...document.querySelectorAll("dialog.drawings:modal")].at(-1);

    // On the Sketch screen it goes over the code, clear of the preview and the sliders.
    return screen?.querySelector(".plotter-source") ?? screen ?? home;
  }

  /** `focus` is false where it should stay where it is, as in the code of a sketch. */
  function show(name, { focus = true } = {}) {
    const focused = document.activeElement;

    active = name;
    refresh();

    clearInterval(debugTimer);
    debugTimer = null;

    if (name) {
      const place = findPlace();

      if (workbench.parentElement !== place) {
        place.append(workbench);
      }

      if (!workbench.open) {
        workbench.show();
      }

      if (!focus) {
        focused?.focus({ preventScroll: true });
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
    tab.addEventListener("click", () => {
      byId("drawing-menu").hidePopover();
      show(active === tab.dataset.workbenchTab ? null : tab.dataset.workbenchTab);
    });
  }

  function minimisePanel() {
    if (!active) {
      return;
    }

    const screen = workbench.closest("dialog.drawings");

    show(null);
    (screen?.querySelector("textarea") ?? screen ?? byId("drawing-menu-button")).focus({ preventScroll: true });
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

    const place = findPlace(), isShown = active === "debug" && workbench.parentElement === place;

    show(isShown ? null : "debug", { focus: place === home });
  });

  for (const screen of document.querySelectorAll("dialog.drawings")) {
    screen.addEventListener("close", (event) => {
      // Its own closing passes through here too.
      if (event.target === screen && screen.contains(workbench)) {
        home.append(workbench);
      }
    });
  }

  refresh();

  return { show, close: () => show(null) };
}

function connectQuality(playground) {
  const select = byId("quality");
  const undoSelect = byId("undo-buffer");
  const help = "How finely ink and paper are worked out. Higher levels show more detail and need a faster graphics card. Automatic picks a level that runs smoothly";
  const undoHelp = "How much graphics memory undo history may use. Automatic keeps 15% of the memory expected at the chosen quality level, with room for at least three undo steps. Steps that no longer fit are drawn again from your strokes when you go back to them, which takes a moment. A larger buffer keeps more of them instant.";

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

/** Opens a menu under its button. The browser closes it with a click elsewhere or Escape. */
function connectMenu(menu, button) {
  menu.addEventListener("beforetoggle", (event) => {
    button.setAttribute("aria-expanded", String(event.newState === "open"));

    if (event.newState === "open") {
      const { left, bottom } = button.getBoundingClientRect();
      const width = parseFloat(getComputedStyle(menu).inlineSize) || 0;

      menu.style.left = `${Math.max(0, Math.min(left, window.innerWidth - width))}px`;
      menu.style.top = `${bottom}px`;
    }
  });
  button.setAttribute("aria-expanded", "false");
}

/** The drawing's own menu, its name, and the screen with all drawings. */
function connectDrawing(playground, { link, refreshAll, tools }) {
  const menu = byId("drawing-menu");
  const nameShown = byId("drawing-name");
  const nameInput = byId("drawing-rename");
  const keepButton = byId("keep");
  const file = new DrawingFile(playground, {
    save: (quality, onProgress, which) => saveDrawing(playground, quality, onProgress, which),
    onChange: ({ name }) => (nameShown.textContent = name),
  });
  const drawings = connectDrawings(playground, {
    file,
    openButton: byId("open"),
    panel: byId("saved-drawings"),
    backup: byId("backup"),
    onOpen: refreshAll,
    onProblem: showPassingProblem,
    openForeignFile: (name, text) => plotter.openFile(name, text),
    openCode: (id) => plotter.openSketches(id),
    others: {
      list: () => ({ sketches: plotter.listKept(), pens: tools.pens.listOwn(), papers: tools.papers.listOwn() }),
      bringIn: ({ sketches, pens, papers }) => ({ sketches: plotter.bringIn(sketches), pens: tools.pens.bringIn(pens), papers: tools.papers.bringIn(papers) }),
    },
  });
  const plotter = connectPlotter(playground, { panel: byId("plotter"), openButton: byId("open-plotter"), onDraw: drawings.replaceSheet, exportLines: (lines) => saving.exportLines(lines) });

  playground.plotter = plotter;

  playground.plotExample = plotter.plotExample;

  async function keep() {
    if (playground.busy || (playground.blank && !file.id)) {
      return;
    }

    nameShown.textContent = "Saving…";

    try {
      await file.keep();
      nameShown.textContent = "Saved";
      setTimeout(() => (nameShown.textContent = file.name), 1200);
    } catch (error) {
      console.error(error);
      nameShown.textContent = file.name;
      showPassingProblem(`The drawing could not be saved: ${error.message}.`);
    }
  }

  function act(id, does) {
    byId(id).addEventListener("click", () => {
      menu.hidePopover();
      does();
    });
  }

  connectMenu(menu, byId("drawing-menu-button"));
  connectMenu(byId("zoom-menu"), byId("zoom-button"));
  menu.addEventListener("beforetoggle", (event) => {
    if (event.newState === "open") {
      nameInput.value = file.name;
      keepButton.disabled = playground.blank && !file.id;
      byId("replay").disabled = playground.blank;
    } else {
      file.rename(nameInput.value);
    }
  });
  nameInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      menu.hidePopover();
    }
  });

  act("keep", keep);
  act("restart", drawings.startNew);
  act("replay", () => playground.replayLines());
  act("menu-export", () => byId("save").click());
  act("reset", () => {
    playground.putPenAway();
    playground.useSettings({ ...DEFAULT_SETTINGS, renderer: playground.settings.renderer }, { restarts: false });
    refreshAll();
  });
  byId("skip").addEventListener("click", () => playground.finishEverything());
  byId("pause").addEventListener("click", () => (playground.paused = !playground.paused));
  byId("stop").addEventListener("click", () => playground.stopPerforming());
  connectCopying(byId("copy-link"), () => link.address);

  const saving = connectSaving(playground, byId("save"), byId("save-panel"), { keep: (quality, onProgress) => file.keep(quality, onProgress), getName: () => file.name });

  window.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "s") {
      event.preventDefault();
      keep();
    }
  });

  return file;
}

/**
 * Takes the text or example out of the settings that a link gave, so that the page starts on a sheet of its own.
 * What is only remembered from an earlier visit is not opened again.
 */
function takeAskedContent(settings) {
  const parameters = new URLSearchParams(location.hash.slice(1));
  const { content, text, sketch } = settings;
  const asked = parameters.has("write") || parameters.has("example") ? { content, text, sketch: findExample(sketch).id } : { content: "freehand" };

  Object.assign(settings, settings.ownPen, { ownPen: {}, content: "freehand" });

  for (const key of ["speed", "loop"]) {
    if (!parameters.has(key)) {
      settings[key] = DEFAULT_SETTINGS[key];
    }
  }

  return asked;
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
  const asked = takeAskedContent(settings);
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

    built.blank = true;
    built.sheetContent = asked;
    // Put the first sheet on the canvas before the browser paints an empty canvas.
    if (built.simulation) built.draw();
    if (mode === "svg") hideCompiling();
    built.ready = mode === "svg" ? Promise.resolve() : built.rehearsePens();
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

  let recovery = null;
  const describeReturn = () => (recovery?.isWorking && !playground.blank ? " to get your drawing back" : "");

  if (mode === "webgl") {
    sceneCanvas.addEventListener("webglcontextlost", () => {
      showProblem(`The graphics card reset. Reload the page${describeReturn()}, and pick a lower quality if it happens again.`);
    });
  } else if (mode === "webgpu") {
    gl.device.lost.then((info) => {
      showProblem(`The graphics device was lost (${info.reason}). Reload the page${describeReturn()}, and pick a lower quality if it happens again.`);
    });
  }

  const quality = connectQuality(playground);
  const panels = loadPanels();
  const tools = connectTools(playground, {
    panels,
    narrow: window.matchMedia("(width < 56rem)"),
    async onRenderer(value) {
      try {
        // The page starts again with the other renderer, so what is on the sheet is kept first.
        await file.makeWay();
        recovery?.update({ now: true });
        playground.change("renderer", value);
      } catch (error) {
        showPassingProblem(`Not switched: ${error.message}.`);
        tools.refresh();
      }
    },
  });

  const viewControls = connectView(playground, tools.refreshSettings);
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
    tools.refresh();
    viewControls.refresh();
    quality.refresh();
  }

  connectPointer(playground, viewControls);

  /** Puts on the sheet what a link names. */
  async function openAsked({ content, text, sketch }) {
    if (content === "sketch") {
      await playground.ready;
      await playground.openExample(sketch, { pen: findToolById(toolIdOf(settings)).wet ? DEFAULT_SETTINGS : settings });
      file.start({ name: findExample(sketch).label });
    } else if (content === "text" && text.trim()) {
      playground.writeOnPage(text);
    }

    refreshAll();
  }

  // Read first, as the address then changes to what is on screen.
  const linkedSketch = readSketch(location.hash);
  const link = new SettingsLink(settings, async (linked) => {
    try {
      await file.makeWay();
    } catch (error) {
      showPassingProblem(`Not opened: ${error.message}.`);
      return;
    }

    // Another renderer starts the page again, which then opens the content itself.
    if (linked.renderer !== settings.renderer) {
      playground.useSettings(linked);
      return;
    }

    playground.startNewSheet();
    playground.useSettings({ ...linked, ownPen: {}, content: "freehand" });
    file.start();
    await openAsked(linked);
  }, () => playground.sheetContent, {
    nameInLink: () => playground.plotter?.nameInLink() ?? null,
    openLinked: (sketch) => playground.plotter.openLinked(sketch),
  });
  const file = connectDrawing(playground, { link, refreshAll, tools });

  connectHistory(playground);
  connectWorkbench(playground);

  /** Puts back what was on the sheet when this page closed, or else what the link asks for. */
  async function fillSheet() {
    let store = null;

    try {
      store = navigator.locks ? await SheetStore.open() : null;
    } catch (error) {
      console.warn("This browser stores no sheets, so a reload starts with an empty one.", error);
    }

    if (store) {
      recovery = new SheetRecovery(playground, {
        file,
        store,
        keep: (drawing, name) => keepDrawing(drawing, null, { name: name === UNTITLED ? "Recovered drawing" : `${name} (recovered)` }),
        openKept: (id) => playground.whileBusy(async () => {
          await openDrawing(playground, id);
          playground.forgetHistory();
          playground.keepAsDrawing();
        }),
        onKept: () => showPassingProblem("A drawing from before is in Drawings, as it could not go on the sheet."),
      });
    }

    if (await recovery?.begin(asked, { linked: location.hash.length > 1 })) {
      refreshAll();
    } else {
      await openAsked(asked);
    }
  }

  fillSheet().catch((error) => showProblem(error.message));

  // The last chance to store anything: a page on a phone may never hear more than that it is hidden.
  function storeEverything() {
    saveUnsaved();
    recovery?.update({ now: true });
  }

  window.addEventListener("pagehide", storeEverything);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      storeEverything();
    }
  });

  if (linkedSketch !== null) {
    playground.plotter.openLinked(linkedSketch);
  }

  let fitTimer = 0;

  new ResizeObserver(() => {
    clearTimeout(fitTimer);
    fitTimer = setTimeout(() => playground.fitPage(), 200);
  }).observe(canvas);

  const skipButton = byId("skip");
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
      const seconds = Math.min(elapsed / 1000, 0.05);
      let drew = false;

      // The Sketch screen covers the page, which waits while there is ink on the other.
      if (playground.sketchInk?.isActive) {
        playground.sketchInk.frame(seconds);
      } else {
        drew = playground.frame(seconds);
      }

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

    const { isPerforming } = playground;

    const hasMore = isPerforming || playground.waitingWriting.some((entry) => entry.performance);

    if (skipButton.hidden === hasMore) {
      skipButton.hidden = !hasMore;
      byId("pause").hidden = !hasMore;
    }

    if (byId("stop").hidden === playground.canStop) {
      byId("stop").hidden = !playground.canStop;
    }

    setText("pause", playground.paused ? "Go on" : "Pause");

    setText("write", playground.waitingWriting.some((entry) => !entry.performance) ? "Getting the hand ready…" : "Write on the note");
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
      recovery?.update();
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
      },
  };
}

if (typeof document !== "undefined") {
  start().catch((error) => {
    showProblem(error.message);
    throw error;
  });
}
