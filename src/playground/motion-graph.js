const SECONDS_SHOWN = 4;
const SAMPLES_SHOWN = 400;
/** In CSS pixels, so a line of 1 mm always looks the same and pens can be compared. */
const PIXELS_PER_LINE_MM = 20;
const PIXELS_PER_LIFT_MM = 2.5;
/** Ink this deep, in microns, is drawn in its full colour. */
const DEEP_INK = 40;

/** The last few seconds on a canvas that scrolls to the left. */
class RollingGraph {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.head = 0;
    this.carried = 0;
  }

  /** Calls store with each place that this much time fills. */
  fill(seconds, store) {
    this.carried += (seconds / SECONDS_SHOWN) * SAMPLES_SHOWN;

    while (this.carried >= 1) {
      store(this.head);
      this.head = (this.head + 1) % SAMPLES_SHOWN;
      this.carried -= 1;
    }
  }

  /** The place of a sample counted from the oldest. */
  locate(index) {
    return (this.head + index) % SAMPLES_SHOWN;
  }

  clear() {
    const { canvas, context } = this;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(canvas.clientWidth * scale);
    const height = Math.round(canvas.clientHeight * scale);

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    context.clearRect(0, 0, width, height);

    return { width, height, scale };
  }
}

/** Pen speed (filled) and pressure (line). */
export class MotionGraph extends RollingGraph {
  speeds = new Float32Array(SAMPLES_SHOWN);
  pressures = new Float32Array(SAMPLES_SHOWN);

  add(seconds, speed, pressure) {
    this.fill(seconds, (place) => {
      this.speeds[place] = speed;
      this.pressures[place] = pressure;
    });
  }

  draw() {
    const { context } = this;
    const { width, height, scale } = this.clear();

    context.beginPath();
    context.moveTo(0, height);

    for (let index = 0; index < SAMPLES_SHOWN; index += 1) {
      const speed = this.speeds[this.locate(index)];
      context.lineTo((index / (SAMPLES_SHOWN - 1)) * width, height - Math.min(1, speed / 160) * height * 0.94);
    }

    context.lineTo(width, height);
    context.fillStyle = "#d9b9bd";
    context.fill();
    context.beginPath();

    for (let index = 0; index < SAMPLES_SHOWN; index += 1) {
      const pressure = this.pressures[this.locate(index)];
      context.lineTo((index / (SAMPLES_SHOWN - 1)) * width, height - 1 - pressure * height * 0.94);
    }

    context.strokeStyle = "#7a1f2b";
    context.lineWidth = 1.5 * scale;
    context.stroke();
  }
}

/** The line itself pulled straight, as wide as it is drawn and darker where more ink is laid, with the height of the pen between strokes. */
export class LineGraph extends RollingGraph {
  lines = new Array(SAMPLES_SHOWN).fill(null);
  heights = new Array(SAMPLES_SHOWN).fill(null);

  /** line is null while the pen is off the paper, and height is null when it is not known. */
  add(seconds, line, height) {
    this.fill(seconds, (place) => {
      this.lines[place] = line;
      this.heights[place] = line ? null : height;
    });
  }

  draw() {
    const { context } = this;
    const { width, height, scale } = this.clear();
    const step = width / SAMPLES_SHOWN;
    const middle = height / 2;

    context.beginPath();

    for (let index = 0; index < SAMPLES_SHOWN; index += 1) {
      const place = this.locate(index);
      const line = this.lines[place];
      const lift = this.heights[place];
      const left = index * step;

      if (line) {
        const thickness = Math.min(height, line.width * PIXELS_PER_LINE_MM * scale);

        // Whole pixels, or the joins between samples would show as stripes.
        const start = Math.floor(left);
        const length = Math.floor(left + step) - start;

        // A faint outline, or white ink would not show.
        context.globalAlpha = 1;
        context.fillStyle = "#e3d7d9";
        context.fillRect(start, middle - thickness / 2 - scale, length, thickness + 2 * scale);
        context.fillStyle = "#fff";
        context.fillRect(start, middle - thickness / 2, length, thickness);
        context.globalAlpha = 0.15 + 0.85 * Math.min(1, line.ink / DEEP_INK);
        context.fillStyle = line.colour;
        context.fillRect(start, middle - thickness / 2, length, thickness);
      }

      if (lift === null) {
        continue;
      }

      const top = Math.max(scale, middle - lift * PIXELS_PER_LIFT_MM * scale);

      if (index > 0 && this.heights[this.locate(index - 1)] !== null) {
        context.lineTo(left, top);
      } else {
        context.moveTo(left, top);
      }
    }

    context.globalAlpha = 1;
    context.strokeStyle = "#a08a90";
    context.lineWidth = scale;
    context.stroke();
  }
}
