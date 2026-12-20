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
 * low and medium briefly, then fits their cost and jumps to the level its GPU can afford. After that it watches
 * frame times, stepping down if the level struggles and up again only if it has plenty of spare time for a
 * good while. Where the browser has no GPU timer, it climbs one level at a time instead.
 */
export class AutomaticQuality {
  constructor() {
    this.level = "low";
    this.ceiling = LEVELS.length - 1;
    this.phase = "probe-low";
    this.warmup = PROBE_WARMUP;
    this.elapsed = 0;
    this.waitSeconds = 0;
    this.lowGpu = null;
    this.gpuAvailable = true;
    this.badSeconds = 0;
    this.goodSeconds = 0;
    this.spareSeconds = 0;
  }

  changeTo(level, timer, phase = "watch") {
    this.level = level;
    this.phase = phase;
    this.warmup = phase === "watch" ? WATCH_WARMUP : PROBE_WARMUP;
    this.elapsed = 0;
    this.waitSeconds = 0;
    this.badSeconds = 0;
    this.goodSeconds = 0;
    this.spareSeconds = 0;
    timer.gpuMilliseconds = null;
    return true;
  }

  update(timer, seconds) {
    if (this.warmup > 0) {
      this.warmup = Math.max(0, this.warmup - seconds);
      return false;
    }

    const hasTimer = timer.extension !== undefined && timer.extension !== null;
    const gpu = this.gpuAvailable ? timer.gpuMilliseconds : null;

    if (this.phase === "probe-low" || this.phase === "probe-medium") {
      if (!hasTimer) {
        this.gpuAvailable = false;
      }

      if (!this.gpuAvailable) {
        this.elapsed += seconds;

        if (this.elapsed >= PROBE_SAMPLE) {
          // No GPU timer: fall back to watching frame spacing and climbing one level at a time.
          this.phase = "watch";
          this.elapsed = 0;
          this.badSeconds = 0;
          this.goodSeconds = 0;
          this.spareSeconds = 0;
        }

        return false;
      }

      if (gpu === null) {
        // The query for a new quality takes a frame or two to arrive; wait without judging the transition frame.
        this.waitSeconds += seconds;

        if (this.waitSeconds >= GPU_SAMPLE_WAIT) {
          this.gpuAvailable = false;
          this.phase = "watch";
          this.elapsed = 0;
          this.badSeconds = 0;
          this.goodSeconds = 0;
          this.spareSeconds = 0;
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

        if (gpu > GPU_STRUGGLING || timer.frameMilliseconds > 24) {
          this.ceiling = 0;
          this.phase = "watch";
          this.elapsed = 0;
          this.badSeconds = 0;
          this.goodSeconds = 0;
          this.spareSeconds = 0;
          return false;
        }

        return this.changeTo("medium", timer, "probe-medium");
      }

      // Both low and medium have been sampled. Fit cost = a + b * work to separate fixed overhead from
      // scaling, then jump straight to the highest level predicted to fit inside the target.
      if (gpu > GPU_STRUGGLING || timer.frameMilliseconds > 24) {
        this.ceiling = LEVELS.indexOf("low");
        return this.changeTo("low", timer);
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

      const current = LEVELS.indexOf("medium");

      if (ideal < current) {
        this.ceiling = Math.min(current - 1, ideal);
      }

      if (ideal !== current) {
        return this.changeTo(LEVELS[ideal], timer);
      }

      this.phase = "watch";
      this.elapsed = 0;
      this.badSeconds = 0;
      this.goodSeconds = 0;
      this.spareSeconds = 0;
      return false;
    }

    // Watching the chosen level.
    const index = LEVELS.indexOf(this.level);

    if (this.gpuAvailable && hasTimer && gpu === null) {
      return false;
    }

    const struggling = (gpu !== null && gpu > GPU_STRUGGLING) || timer.frameMilliseconds > 24;
    const spare = gpu !== null && gpu < GPU_SPARE && timer.frameMilliseconds <= 20;

    if (struggling) {
      this.badSeconds += seconds;
      this.goodSeconds = 0;
      this.spareSeconds = 0;

      if (this.badSeconds >= STRUGGLE_SECONDS && index > 0) {
        this.ceiling = index - 1;
        return this.changeTo(LEVELS[index - 1], timer);
      }

      return false;
    }

    this.badSeconds = 0;

    if (spare) {
      this.goodSeconds = 0;
      this.spareSeconds += seconds;

      if (this.spareSeconds >= SPARE_SECONDS && index < this.ceiling) {
        return this.changeTo(LEVELS[index + 1], timer);
      }

      return false;
    }

    this.spareSeconds = 0;

    if (gpu === null) {
      // Without a GPU timer, frame spacing near the display's refresh only says "not struggling"; try the
      // next level after a short steady window and let the following frames decide whether it holds.
      this.goodSeconds += seconds;

      if (this.goodSeconds >= STRUGGLE_SECONDS && index < this.ceiling) {
        return this.changeTo(LEVELS[index + 1], timer);
      }
    }

    return false;
  }
}
