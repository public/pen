const LEVELS = ["low", "medium", "high", "ultra"];

/** Measures GPU time per frame where the browser allows it, and frame spacing everywhere. */
export class FrameTimer {
  constructor(gl) {
    this.gl = gl;
    this.extension = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    this.pending = [];
    this.active = null;
    this.gpuMilliseconds = null;
    this.frameMilliseconds = 16.7;
  }

  begin() {
    if (this.extension && this.pending.length < 4) {
      this.active = this.gl.createQuery();
      this.gl.beginQuery(this.extension.TIME_ELAPSED_EXT, this.active);
    }
  }

  end() {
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

/** Picks a quality level from measured speed, waiting between changes so it settles. */
export class AutomaticQuality {
  constructor() {
    // Start at a level that keeps first load and graphics memory modest. Higher levels stay a manual choice;
    // automatic only steps down if the current one cannot hold its frame rate.
    this.level = "medium";
    this.ceiling = LEVELS.indexOf("medium");
    this.steadySeconds = 0;
  }

  update(timer, seconds) {
    this.steadySeconds += seconds;

    if (this.steadySeconds < 2) {
      return false;
    }

    const index = LEVELS.indexOf(this.level);
    const struggling = timer.gpuMilliseconds === null ? timer.frameMilliseconds > 24 : timer.gpuMilliseconds > 13;
    const spare = timer.gpuMilliseconds !== null && timer.gpuMilliseconds < 5;

    if (struggling && index > 0) {
      // Never climb back to a level that has already proved too slow.
      this.ceiling = index - 1;
      this.level = LEVELS[index - 1];
      this.steadySeconds = 0;
      timer.gpuMilliseconds = null;
      return true;
    }

    if (spare && index < this.ceiling) {
      this.level = LEVELS[index + 1];
      this.steadySeconds = 0;
      timer.gpuMilliseconds = null;
      return true;
    }

    return false;
  }
}
