import { putPenDown } from "../../src/simulation/pen-contact.js";

const LAYERS = ["water", "suspended", "mobile", "fixed"];

/** Runs the ink simulation by itself, so a result depends only on what is passed in here. */
export class InkBench {
  /** source holds the modules of the version to test: InkSimulation, describeInkPhysics and its pens. */
  constructor(gl, source) {
    this.gl = gl;
    this.source = source;
    /** Called after every frame, and waited for. */
    this.onFrame = null;
    this.simulation = new source.InkSimulation(gl);
  }

  /** Starts a blank sheet. detail is the number of cells across 148 mm, and steps the number of ink steps in a frame. */
  start({ page, detail, framesPerSecond, steps, settings }) {
    const { simulation } = this;

    this.settings = settings;
    /** Lines of a drawing can each have their own pen and ink. */
    this.toolSettings = settings;
    this.framesPerSecond = framesPerSecond;
    this.steps = steps;
    this.frame = 0;
    this.physics = this.source.describeInkPhysics(settings);
    this.medium = this.source.pens.find(({ id }) => id === (settings.pen ?? "fountain-pen"));

    simulation.setSheet({ ...page }, detail);
    simulation.makePaper(settings);
    simulation.clear();
    simulation.clock = 0;
  }

  get time() {
    return this.frame / this.framesPerSecond;
  }

  async advance() {
    this.simulation.advance(1 / this.framesPerSecond, this.steps, this.physics, this.medium.delivery(this.toolSettings));
    this.frame += 1;
    await this.onFrame?.();
  }

  /** Changes pen, ink or highlighter for the marks that follow. The paper stays. */
  pickUp(changes) {
    this.toolSettings = { ...this.settings, ...changes };
    this.medium = this.source.pens.find(({ id }) => id === this.toolSettings.pen);
  }

  /** Moves the pen at a steady speed, or holds it still when both points are the same. */
  async press(from, to, seconds, pressure) {
    const footprint = this.medium.footprint(this.toolSettings, pressure);
    const frames = Math.round(seconds * this.framesPerSecond);

    if (Math.abs(frames - seconds * this.framesPerSecond) > 1e-6 || frames < 1) {
      throw new Error(`${seconds} s is not a whole number of frames at ${this.framesPerSecond} a second`);
    }

    function pointAt(share) {
      return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
    }

    for (let frame = 0; frame < frames; frame += 1) {
      putPenDown(this.simulation, footprint, pointAt(frame / frames), pointAt((frame + 1) / frames), 1 / this.framesPerSecond, pressure);
      await this.advance();
    }
  }

  /** Writes or draws what the settings ask for, with the playground's own hand. */
  async perform(playground) {
    const { simulation, settings } = this;
    const hand = Object.create(playground, {
      time: { value: 0, writable: true },
      putPenDown: {
        value(fromX, fromY, toX, toY, seconds, pressure) {
          const footprint = this.medium.footprint(this.toolSettings ?? settings, pressure);

          putPenDown(simulation, footprint, { x: fromX, y: fromY }, { x: toX, y: toY }, seconds, pressure);
        },
      },
    });

    while (hand.time < playground.playedDuration) {
      hand.movePerformedPen(1 / this.framesPerSecond);
      this.medium = hand.medium;
      this.toolSettings = hand.toolSettings ?? settings;
      await this.advance();
    }
  }

  async waitUntil(time) {
    while (this.time < time - 1e-9) {
      await this.advance();
    }
  }

  /** Everything the simulation stores, four numbers a cell. See the top of ink-simulation.js for what they are. */
  read() {
    const { gl, simulation } = this;
    const { width, height, cell, state } = simulation;
    const layers = {};

    gl.bindFramebuffer(gl.FRAMEBUFFER, state.framebuffer);

    for (const [index, name] of LAYERS.entries()) {
      layers[name] = new Float32Array(width * height * 4);
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + index);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, layers[name]);
    }

    gl.readBuffer(gl.COLOR_ATTACHMENT0);

    const error = gl.getError();

    if (error !== gl.NO_ERROR) {
      throw new Error(`WebGL error ${error}`);
    }

    return { width, height, cell, time: this.time, ...layers };
  }
}
