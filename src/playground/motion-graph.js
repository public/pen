const SECONDS_SHOWN = 4;
const SAMPLES_SHOWN = 400;
/** In CSS pixels, so a line of 1 mm always looks the same and pens can be compared. */
const PIXELS_PER_LINE_MM = 20;
const PIXELS_PER_LIFT_MM = 2.5;
/** Ink this deep, in microns, is drawn in its full colour. */
const DEEP_INK = 40;

function themeColors(canvas) {
  const style = getComputedStyle(canvas);

  return { fg: style.color || "rgb(90, 90, 90)" };
}

function drawGuides(context, width, height, color) {
  context.save();
  context.strokeStyle = color;
  context.globalAlpha = 0.12;
  context.lineWidth = 1;

  for (let index = 1; index <= 3; index += 1) {
    const y = Math.round((height * index) / 4) + 0.5;

    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }

  context.restore();
}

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
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const backingWidth = Math.round(width * scale);
    const backingHeight = Math.round(height * scale);

    if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
      canvas.width = backingWidth;
      canvas.height = backingHeight;
    }

    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);

    return { width, height, scale };
  }
}

/** Pen speed (filled area) and pressure (line). */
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
    const { canvas, context } = this;
    const { width, height } = this.clear();
    const { fg } = themeColors(canvas);
    const bottom = height - 1;
    const top = 2;
    const span = bottom - top;

    drawGuides(context, width, height, fg);

    // Speed: a soft filled curve along the bottom.
    context.beginPath();
    context.moveTo(0, bottom);

    for (let index = 0; index < SAMPLES_SHOWN; index += 1) {
      const speed = this.speeds[this.locate(index)];
      const y = bottom - Math.min(1, speed / 160) * span;

      context.lineTo((index / (SAMPLES_SHOWN - 1)) * width, y);
    }

    context.lineTo(width, bottom);
    context.closePath();
    context.save();
    context.globalAlpha = 0.14;
    context.fillStyle = fg;
    context.fill();
    context.restore();

    // Pressure: one clean line above the fill.
    context.beginPath();

    for (let index = 0; index < SAMPLES_SHOWN; index += 1) {
      const pressure = this.pressures[this.locate(index)];
      const y = bottom - Math.max(0, Math.min(1, pressure)) * span;

      if (index === 0) {
        context.moveTo(0, y);
      } else {
        context.lineTo((index / (SAMPLES_SHOWN - 1)) * width, y);
      }
    }

    context.save();
    context.strokeStyle = fg;
    context.globalAlpha = 0.85;
    context.lineWidth = 1.5;
    context.lineJoin = "round";
    context.lineCap = "round";
    context.stroke();
    context.restore();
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
    const { canvas, context } = this;
    const { width, height, scale } = this.clear();
    const { fg } = themeColors(canvas);
    const step = width / SAMPLES_SHOWN;
    const middle = height / 2;

    drawGuides(context, width, height, fg);

    // The centreline where the pen rests.
    context.save();
    context.strokeStyle = fg;
    context.globalAlpha = 0.2;
    context.lineWidth = 1;
    context.setLineDash([3, 4]);
    context.beginPath();
    context.moveTo(0, Math.round(middle) + 0.5);
    context.lineTo(width, Math.round(middle) + 0.5);
    context.stroke();
    context.restore();

    // Each sample's ink width, snapped to device pixels so joins do not stripe.
    for (let index = 0; index < SAMPLES_SHOWN; index += 1) {
      const place = this.locate(index);
      const line = this.lines[place];

      if (line) {
        const thickness = Math.min(height - 2, Math.max(1, line.width * PIXELS_PER_LINE_MM));
        const left = (index / SAMPLES_SHOWN) * width;
        const right = left + step;
        const x0 = Math.round(left * scale) / scale;
        const x1 = Math.round(right * scale) / scale;
        const segment = Math.max(1 / scale, x1 - x0);
        const y = middle - thickness / 2;

        context.save();
        context.globalAlpha = 0.55;
        context.fillStyle = "#ffffff";
        context.fillRect(x0, y - 0.75, segment, thickness + 1.5);
        context.globalAlpha = 0.2 + 0.8 * Math.min(1, line.ink / DEEP_INK);
        context.fillStyle = line.colour;
        context.fillRect(x0, y, segment, thickness);
        context.restore();
      }
    }

    // The pen's height above the sheet between strokes.
    context.save();
    context.strokeStyle = fg;
    context.globalAlpha = 0.55;
    context.lineWidth = 1;
    context.lineJoin = "round";
    context.lineCap = "round";
    context.beginPath();

    let drawing = false;

    for (let index = 0; index < SAMPLES_SHOWN; index += 1) {
      const lift = this.heights[this.locate(index)];
      const x = (index / SAMPLES_SHOWN) * width;

      if (lift === null) {
        drawing = false;
        continue;
      }

      const y = Math.max(1, middle - lift * PIXELS_PER_LIFT_MM);

      if (drawing) {
        context.lineTo(x, y);
      } else {
        context.moveTo(x, y);
        drawing = true;
      }
    }

    context.stroke();
    context.restore();
  }
}
