import { QUALITY_LEVELS } from "../presets/quality-levels.js";

const LEVELS = ["low", "medium", "high", "ultra"];

/** Relative cost of one frame at each quality, from the cell count and simulation steps. */
const BASE_WORK = QUALITY_LEVELS.low.detail ** 2 * QUALITY_LEVELS.low.steps;
const WORK = LEVELS.map((level) => (QUALITY_LEVELS[level].detail ** 2 * QUALITY_LEVELS[level].steps) / BASE_WORK);
/** GPU milliseconds a frame may use and still leave room for drawing at 60 fps. */
const GPU_TARGET = 10;
const GPU_STRUGGLING = 13;
const GPU_SPARE = 4;
/** A probe settles briefly after a quality change, then measures one short window. */
const PROBE_WARMUP = 0.35;
const PROBE_SAMPLE = 0.65;
const WATCH_WARMUP = 0.35;
const STRUGGLE_SECONDS = 1.5;
const SPARE_SECONDS = 4;
/** How long to wait for the GPU timer's first answer after a quality change. */
const GPU_SAMPLE_WAIT = 2;

/** Measures GPU time per frame where the browser allows it, and frame spacing everywhere. */
export class FrameTimer {
  constructor(gl) {
    this.gl = gl;
    this.webGpu = Boolean(gl?.isWebGpu);
    this.extension = this.webGpu
      ? (gl.timestampSupported ? {} : undefined)
      : gl.getExtension("EXT_disjoint_timer_query_webgl2");
    this.pending = [];
    this.active = null;
    this.gpuMilliseconds = null;
    this.frameMilliseconds = 16.7;
  }

  begin() {
    if (this.webGpu) {
      this.gl.beginFrameTimestamp();
      return;
    }

    if (this.extension && this.pending.length < 4) {
      this.active = this.gl.createQuery();
      this.gl.beginQuery(this.extension.TIME_ELAPSED_EXT, this.active);
    }
  }

  end() {
    if (this.webGpu) {
      this.gl.endFrameTimestamp();
      const milliseconds = this.gl.pollGpuMilliseconds();

      if (milliseconds !== null) {
        this.gpuMilliseconds = this.gpuMilliseconds === null ? milliseconds : this.gpuMilliseconds * 0.92 + milliseconds * 0.08;
      }

      return;
    }

    if (this.active) {
      this.gl.endQuery(this.extension.TIME_ELAPSED_EXT);
      this.pending.push(this.active);
      this.active = null;
    }

    const oldest = this.pending[0];

    if (oldest && this.gl.getQueryParameter(oldest, this.gl.QUERY_RESULT_AVAILABLE)) {
      const milliseconds = this.gl.getQueryParameter(oldest, this.gl.QUERY_RESULT) / 1e6;

      if (!this.gl.getParameter(this.extension.GPU_DISJOINT_EXT)) {
        this.gpuMilliseconds = this.gpuMilliseconds === null ? milliseconds : this.gpuMilliseconds * 0.92 + milliseconds * 0.08;
      }

      this.gl.deleteQuery(oldest);
      this.pending.shift();
    }
  }

  recordFrame(milliseconds) {
    this.frameMilliseconds = this.frameMilliseconds * 0.94 + milliseconds * 0.06;
  }
}

/**
 * Picks a quality level from measured speed. It starts at the lowest level so first load stays light, samples
 * low and medium briefly, fits their cost and jumps to the level its GPU can afford, then locks that choice.
 * At the first pen-down it stops probing and keeps the current level, so drawing never changes resolution or
 * clears undo history. Where the browser has no GPU timer it picks once from frame spacing instead.
 */
export class AutomaticQuality {
  constructor() {
    this.level = "low";
    this.phase = "probe-low";
    this.warmup = PROBE_WARMUP;
    this.elapsed = 0;
    this.waitSeconds = 0;
    this.lowGpu = null;
    this.gpuAvailable = true;
    this.interrupted = false;
  }

  /** True until a level is settled on. */
  get isProbing() {
    return this.phase !== "locked";
  }

  changeTo(level, timer, phase = "probe-medium") {
    this.level = level;
    this.phase = phase;
    this.warmup = phase === "locked" ? 0 : PROBE_WARMUP;
    this.elapsed = 0;
    this.waitSeconds = 0;
    timer.gpuMilliseconds = null;
    return true;
  }

  finish(level, timer, changed = false) {
    this.level = level;
    this.phase = "locked";
    this.warmup = 0;
    this.elapsed = 0;
    this.waitSeconds = 0;
    timer.gpuMilliseconds = null;
    return changed;
  }

  /** Uses a level that was found to run well before, for ink that has to be made before there is time to measure. */
  startAt(level) {
    this.level = LEVELS.includes(level) ? level : LEVELS.at(-1);
    this.lock();
  }

  /** Stops choosing: the current level stays for this drawing session. */
  lock() {
    if (this.phase !== "locked") {
      // Nothing was settled yet, so the next clean sheet is a chance to measure again.
      this.interrupted = true;
      this.phase = "locked";
      this.warmup = 0;
      this.elapsed = 0;
      this.waitSeconds = 0;
    }
    return false;
  }

  update(timer, seconds) {
    if (this.phase === "locked") {
      return false;
    }

    if (this.warmup > 0) {
      this.warmup = Math.max(0, this.warmup - seconds);
      return false;
    }

    const hasTimer = timer.extension !== undefined && timer.extension !== null;
    const gpu = this.gpuAvailable ? timer.gpuMilliseconds : null;

    if (!hasTimer) {
      this.gpuAvailable = false;
    }

    if (!this.gpuAvailable) {
      // No GPU timer: pick once from frame spacing, testing low then medium.
      this.elapsed += seconds;

      if (this.elapsed < PROBE_SAMPLE) {
        return false;
      }

      if (this.phase === "probe-low") {
        if (timer.frameMilliseconds > 24) {
          return this.finish("low", timer);
        }

        return this.changeTo("medium", timer, "probe-medium");
      }

      if (timer.frameMilliseconds > 24) {
        return this.finish("low", timer, true);
      }

      return this.finish("medium", timer);
    }

    if (gpu === null) {
      // The query for a new quality takes a frame or two to arrive; wait without judging the transition frame.
      this.waitSeconds += seconds;

      if (this.waitSeconds >= GPU_SAMPLE_WAIT) {
        this.gpuAvailable = false;
        this.elapsed = 0;
        this.waitSeconds = 0;
      }

      return false;
    }

    this.waitSeconds = 0;
    this.elapsed += seconds;

    if (this.elapsed < PROBE_SAMPLE) {
      return false;
    }

    if (this.phase === "probe-low") {
      this.lowGpu = gpu;

      if (gpu > GPU_STRUGGLING) {
        return this.finish("low", timer);
      }

      return this.changeTo("medium", timer, "probe-medium");
    }

    // Both low and medium have been sampled. Fit cost = a + b * work to separate fixed overhead from
    // scaling, then lock the highest level predicted to fit inside the target. With a GPU timer, frame
    // spacing is left alone here: startup jank and a capped display are not the GPU struggling.
    if (gpu > GPU_STRUGGLING) {
      return this.finish("low", timer, true);
    }

    const lowWork = WORK[0];
    const mediumWork = WORK[1];
    let slope = (gpu - this.lowGpu) / (mediumWork - lowWork);

    if (slope < 0) {
      slope = 0;
    }

    const fixed = this.lowGpu - slope * lowWork;
    let ideal = 0;

    for (let index = 1; index < LEVELS.length; index += 1) {
      if (fixed + slope * WORK[index] <= GPU_TARGET) {
        ideal = index;
      }
    }

    if (ideal !== 1) {
      return this.finish(LEVELS[ideal], timer, true);
    }

    return this.finish("medium", timer);
  }
}
