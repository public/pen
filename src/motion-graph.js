const SECONDS_SHOWN = 4;
const SAMPLES_SHOWN = 400;

/** A rolling trace of pen speed (filled) and pressure (line). */
export class MotionGraph {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.speeds = new Float32Array(SAMPLES_SHOWN);
    this.pressures = new Float32Array(SAMPLES_SHOWN);
    this.head = 0;
    this.carried = 0;
  }

  add(seconds, speed, pressure) {
    this.carried += (seconds / SECONDS_SHOWN) * SAMPLES_SHOWN;

    while (this.carried >= 1) {
      this.speeds[this.head] = speed;
      this.pressures[this.head] = pressure;
      this.head = (this.head + 1) % SAMPLES_SHOWN;
      this.carried -= 1;
    }
  }

  draw() {
    const { canvas, context } = this;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(canvas.clientWidth * scale);
    const height = Math.round(canvas.clientHeight * scale);

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    context.clearRect(0, 0, width, height);
    context.beginPath();
    context.moveTo(0, height);

    for (let index = 0; index < SAMPLES_SHOWN; index += 1) {
      const speed = this.speeds[(this.head + index) % SAMPLES_SHOWN];
      context.lineTo((index / (SAMPLES_SHOWN - 1)) * width, height - Math.min(1, speed / 160) * height * 0.94);
    }

    context.lineTo(width, height);
    context.fillStyle = "#d9b9bd";
    context.fill();
    context.beginPath();

    for (let index = 0; index < SAMPLES_SHOWN; index += 1) {
      const pressure = this.pressures[(this.head + index) % SAMPLES_SHOWN];
      context.lineTo((index / (SAMPLES_SHOWN - 1)) * width, height - 1 - pressure * height * 0.94);
    }

    context.strokeStyle = "#7a1f2b";
    context.lineWidth = 1.5 * scale;
    context.stroke();
  }
}
