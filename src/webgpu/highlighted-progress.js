/**
 * The progress bar while shaders compile: the real highlighter, going over the words on a small sheet of its own.
 *
 * All it needs of the simulation is compiled well before the shader that lights ink on the big sheet, which takes
 * longest. So its shaders go first, and it draws with a small shader made for it. How far the compiling is cannot be
 * told, as what is left by then is a single shader. So the pen slows down as it goes, and finishes the line once the
 * ink is ready.
 */
import { DEFAULT_PARAMETERS } from "../presets/default-parameters.js";
import { PEN_PRESETS } from "../presets/pen-presets.js";
import { deleteScratchSheet } from "../playground/rehearse-pens.js";
import { describeInkPhysics } from "../simulation/ink-properties.js";
import { InkSimulation } from "../simulation/ink-simulation.js";
import { findFootprint, putPenDown } from "../simulation/pen-contact.js";
import { PENS } from "../simulation/pens.js";

const HIGHLIGHTER = { ...DEFAULT_PARAMETERS, ...PEN_PRESETS.find(({ values }) => values.pen === "highlighter").values };
const PRESSURE = 0.5;
const FRAME_SECONDS = 1 / 60;
const STEPS = 4;
const DETAIL = 1024;
/** How much of the bar's height the tip covers. */
const TIP_SHARE = 0.72;
/** The pen nears this share of the way, and is about two thirds there after this many seconds. */
const WAITING_SHARE = 0.92;
const SLOWING_SECONDS = 0.7;
const FINISH_SECONDS = 0.35;

// Follows the colours of the scene shader, on evenly lit paper: ink filters the light, fluorescent dye gives some back.
const SHOW_INK = `
@group(0) @binding(0) var transmission: texture_2d<f32>;
@group(0) @binding(1) var extent: texture_2d<f32>;
@group(0) @binding(2) var smoothly: sampler;

struct Corner { @builtin(position) position: vec4f, @location(0) uv: vec2f }

@vertex fn corner(@builtin(vertex_index) index: u32) -> Corner {
  let at = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return Corner(vec4f(at * 2.0 - 1.0, 0.0, 1.0), at);
}

@fragment fn show(in: Corner) -> @location(0) vec4f {
  let texel = 1.0 / vec2f(textureDimensions(transmission));
  let light = textureSampleLevel(transmission, smoothly, in.uv, 0.0);
  let inked = textureSampleLevel(extent, smoothly, in.uv, 0.0);
  let left = textureSampleLevel(transmission, smoothly, in.uv - vec2f(texel.x, 0.0), 0.0).a;
  let below = textureSampleLevel(transmission, smoothly, in.uv - vec2f(0.0, texel.y), 0.0).a;
  let glow = inked.b / max(inked.r, 0.02);
  let given = light.rgb * dot(1.0 - light.rgb, vec3f(0.1, 0.35, 0.55)) * glow * 0.95;
  // Wet ink catches the light where its film slopes.
  let shine = clamp((light.a - left) - (light.a - below), 0.0, 0.2);
  let color = clamp(light.rgb + given + shine, vec3f(0.0), vec3f(1.0));
  let shown = select(1.055 * pow(color, vec3f(1.0 / 2.4)) - 0.055, color * 12.92, color <= vec3f(0.0031308));
  return vec4f(shown, 1.0);
}`;

export class HighlightedProgress {
  /** `element` holds the words and the canvas that goes behind them. */
  constructor(gl, simulation, element) {
    this.gl = gl;
    this.element = element;
    this.canvas = element.querySelector("canvas");
    this.done = 0;
    this.seconds = 0;
    this.finishing = null;
    this.stopped = false;

    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const sharpness = window.devicePixelRatio || 1;
    const high = HIGHLIGHTER.nibWidth / TIP_SHARE;

    this.canvas.width = Math.round(width * sharpness);
    this.canvas.height = Math.round(height * sharpness);
    this.page = { width: (high * width) / height, height: high };
    this.sheet = new InkSimulation(gl);
    this.sheet.setSheet(this.page, DETAIL);
    // The paper is only looked at, and making another would take as long as the first.
    this.sheet.paperSurface = simulation.paperSurface;
    this.sheet.paperStrands = simulation.paperStrands;
    this.physics = describeInkPhysics(HIGHLIGHTER);
    this.delivery = PENS.highlighter.delivery(HIGHLIGHTER);
    this.footprint = findFootprint(PENS.highlighter, HIGHLIGHTER, PRESSURE, 0);
    this.at = this.findPlace(0);
  }

  findPlace(done) {
    const reach = this.page.width / 2 - this.footprint.along * 2;

    return { x: reach * (done * 2 - 1), y: 0 };
  }

  /** Asks for all the highlighter needs, and starts it once that is there. Settles then, whether or not it can draw. */
  async prepare() {
    const { device } = this.gl;
    let simulated = null;

    try {
      simulated = this.gl.rehearse(() => this.moveInk(this.at, this.findPlace(0.05)));
      const module = device.createShaderModule({ label: "highlighted-progress", code: SHOW_INK });
      const format = navigator.gpu.getPreferredCanvasFormat();
      const shown = device.createRenderPipelineAsync({
        label: "highlighted-progress",
        layout: "auto",
        vertex: { module, entryPoint: "corner" },
        fragment: { module, entryPoint: "show", targets: [{ format }] },
        primitive: { topology: "triangle-list" },
      });
      const [pipeline] = await Promise.all([shown, simulated]);

      if (!this.stopped) {
        this.start(pipeline, format);
      }
    } catch (error) {
      console.warn("The highlighter could not draw the progress bar.", error);
      this.stop();
      // The pen in use shares these, so its ink still has to wait for them.
      await simulated;
    }
  }

  start(pipeline, format) {
    const { gl, sheet } = this;

    this.pipeline = pipeline;
    this.context = this.canvas.getContext("webgpu");
    this.context.configure({ device: gl.device, format, alphaMode: "opaque" });
    this.sampler = gl.device.createSampler({ magFilter: "linear", minFilter: "linear" });
    // The rehearsal only went through the motions, so the sheet starts clean.
    sheet.clear();
    sheet.drawGrid(sheet.paperProgram, sheet.paperTarget, null, {
      u_page: [this.page.width, this.page.height],
      u_fibres: HIGHLIGHTER.fibres,
      u_laid: HIGHLIGHTER.laid,
      u_paperSurface: sheet.paperSurface.texture,
      u_strands: sheet.paperStrands.texture,
      u_hasStrands: 0,
      u_cell: sheet.cell,
    });

    let before = performance.now();
    const tick = (now) => {
      if (this.stopped) {
        return;
      }

      try {
        this.frame(Math.min(0.05, Math.max(0, (now - before) / 1000)));
      } catch (error) {
        console.warn("The highlighter stopped drawing the progress bar.", error);
        this.stop();
        return;
      }

      before = now;
      requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
  }

  moveInk(from, to) {
    putPenDown(this.sheet, this.footprint, from, to, FRAME_SECONDS, PRESSURE);

    const area = this.sheet.advance(FRAME_SECONDS, STEPS, this.physics, this.delivery);

    this.sheet.updateOptics(area, HIGHLIGHTER);
  }

  frame(seconds) {
    this.seconds += seconds;

    if (this.finishing) {
      this.finishing.seconds += seconds;

      const share = Math.min(1, this.finishing.seconds / FINISH_SECONDS);

      this.done = this.finishing.from + (1 - this.finishing.from) * share * (2 - share);
    } else {
      this.done = WAITING_SHARE * (1 - Math.exp(-this.seconds / SLOWING_SECONDS));
    }

    const to = this.findPlace(this.done);

    this.moveInk(this.at, to);
    this.at = to;
    this.show();
    this.element.style.setProperty("--done", this.done.toFixed(4));

    if (this.done >= 1) {
      this.stop();
    }
  }

  show() {
    const { gl, sheet, pipeline } = this;
    const { device } = gl;
    const [transmission, , extent] = sheet.opticsTarget.textures;

    // The ink has to be on its way to the graphics card before the picture of it.
    gl.flushBatch();

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: this.context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 1, g: 1, b: 1, a: 1 } }],
    });

    pass.setPipeline(pipeline);
    pass.setBindGroup(0, device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: gl.getMeta(transmission).raw.createView() },
        { binding: 1, resource: gl.getMeta(extent).raw.createView() },
        { binding: 2, resource: this.sampler },
      ],
    }));
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }

  /** Draws the rest of the line, if there is one, and settles once it is there. */
  async finish() {
    if (!this.stopped && this.context) {
      this.finishing = { from: this.done, seconds: 0 };

      // A page in the background gets no frames, and must not keep the words on the paper.
      await new Promise((resolve) => {
        this.onStop = resolve;
        setTimeout(resolve, FINISH_SECONDS * 3000);
      });
    }

    this.stop();
  }

  stop() {
    if (this.stopped) {
      return;
    }

    this.stopped = true;
    deleteScratchSheet(this.gl, this.sheet);
    this.onStop?.();
  }
}
