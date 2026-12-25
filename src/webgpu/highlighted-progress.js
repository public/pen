/**
 * The progress bar while shaders compile: the real highlighter, going over the words on a sticky note of real paper.
 *
 * All it needs of the simulation is compiled well before the shader that lights ink on the big sheet, which takes
 * longest. So its shaders go first, and it draws with a small shader made for it. How far the compiling is cannot be
 * told, as what is left by then is a single shader. So the pen slows down as it goes, and finishes the line once the
 * ink is ready.
 */
import { NoteInk, describeNote } from "../playground/sticky-note.js";
import { SURFACE_TILE_MM } from "../simulation/paper-surface.js";

/** The pen nears this share of the way, and is about two thirds there after this many seconds. */
const WAITING_SHARE = 0.92;
const SLOWING_SECONDS = 1.1;
const FINISH_SECONDS = 0.5;
/** The line takes at least this long, also when everything was compiled on an earlier visit, or it would only flash by. */
const LEAST_SECONDS = 2;

// Follows the colours of the scene shader: ink filters the light, and fluorescent dye gives some back.
const SHOW_NOTE = `
struct Note { page: vec2f, pixel: f32, tile: f32, color: vec3f, mottle: f32, light: vec3f, zoom: f32 }

@group(0) @binding(0) var transmission: texture_2d<f32>;
@group(0) @binding(1) var extent: texture_2d<f32>;
@group(0) @binding(2) var paperSurface: texture_2d<f32>;
@group(0) @binding(3) var smoothly: sampler;
@group(0) @binding(4) var repeating: sampler;
@group(0) @binding(5) var<uniform> note: Note;
@group(0) @binding(6) var pile: texture_2d<f32>;

struct Corner { @builtin(position) position: vec4f, @location(0) uv: vec2f }

@vertex fn corner(@builtin(vertex_index) index: u32) -> Corner {
  let at = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return Corner(vec4f(at * 2.0 - 1.0, 0.0, 1.0), at);
}

@fragment fn show(in: Corner) -> @location(0) vec4f {
  let texels = f32(textureDimensions(paperSurface).x) / note.tile;
  let place = in.uv * note.page / note.zoom / note.tile;
  let bumps = textureSampleLevel(paperSurface, repeating, place, log2(max(note.pixel / note.zoom * texels, 1.0)));
  // Less light comes back where the pulp is thin.
  let pulp = (textureSampleLevel(pile, repeating, place, log2(0.13 * texels)).r - textureSampleLevel(pile, repeating, place, log2(1.2 * texels)).r)
    / textureSampleLevel(pile, repeating, vec2f(0.5), 20.0).r;
  // The bottom edge has no glue, and lifts.
  let loose = 1.0 - smoothstep(0.0, 0.5, in.uv.y);
  let facing = normalize(vec3f(-bumps.y, -bumps.z + 0.1 * loose * loose, 1.0));
  let lit = 0.4 + 0.6 * clamp(dot(facing, note.light) / note.light.z, 0.0, 1.6);

  let texel = 1.0 / vec2f(textureDimensions(transmission));
  let light = textureSampleLevel(transmission, smoothly, in.uv, 0.0);
  let inked = textureSampleLevel(extent, smoothly, in.uv, 0.0);
  let left = textureSampleLevel(transmission, smoothly, in.uv - vec2f(texel.x, 0.0), 0.0).a;
  let below = textureSampleLevel(transmission, smoothly, in.uv - vec2f(0.0, texel.y), 0.0).a;
  // Ink runs off the high points of the paper and collects in the hollows.
  let ink = pow(max(light.rgb, vec3f(1e-3)), vec3f(clamp(1.0 - bumps.x * 22.0, 0.35, 1.8)));
  let glow = inked.b / max(inked.r, 0.02);
  let given = ink * dot(1.0 - ink, vec3f(0.1, 0.35, 0.55)) * glow * 0.95;
  // Wet ink catches the light where its film slopes.
  let shine = clamp((light.a - left) - (light.a - below), 0.0, 0.2);
  let color = clamp(note.color * (1.0 + pulp * note.mottle) * (ink + given) * lit + shine, vec3f(0.0), vec3f(1.0));
  let shown = select(1.055 * pow(color, vec3f(1.0 / 2.4)) - 0.055, color * 12.92, color <= vec3f(0.0031308));
  return vec4f(shown, 1.0);
}`;

export class HighlightedProgress {
  /** `element` is the note, with the words and the canvas that goes behind them. A `still` note gets no ink. */
  constructor(gl, simulation, element, settings, { still = false } = {}) {
    this.gl = gl;
    this.element = element;
    this.still = still;
    this.note = describeNote(element, settings);
    this.canvas = this.note.canvas;
    this.page = this.note.page;
    this.done = 0;
    this.seconds = 0;
    this.finishing = null;
    this.inkIsReady = false;
    this.stopped = false;
    this.writing = false;
    this.ink = new NoteInk(gl, simulation, this.page);
    this.sheet = this.ink.sheet;
    this.at = this.findPlace(0);
  }

  findPlace(done) {
    const { from, to, y } = this.note.line;

    return { x: from + (to - from) * done, y };
  }

  /** Asks for all the highlighter needs, and starts it once that is there. Settles then, whether or not it can draw. */
  async prepare() {
    const { device } = this.gl;
    let simulated = null;

    try {
      simulated = this.still ? null : this.gl.rehearse(() => this.moveInk(this.at, this.findPlace(0.05)));
      const module = device.createShaderModule({ label: "highlighted-progress", code: SHOW_NOTE });
      const format = navigator.gpu.getPreferredCanvasFormat();
      const shown = device.createRenderPipelineAsync({
        label: "highlighted-progress",
        layout: "auto",
        vertex: { module, entryPoint: "corner" },
        fragment: { module, entryPoint: "show", targets: [{ format }] },
        primitive: { topology: "triangle-list" },
      });
      const pipeline = await shown;

      // The paper is there first, and the ink follows.
      if (!this.stopped) {
        this.layPaper(pipeline, format);
      }

      await simulated;

      if (!this.stopped && !this.still) {
        this.start();
      }
    } catch (error) {
      console.warn("The highlighter could not draw the progress bar.", error);
      this.stop();
      // The pen in use shares these, so its ink still has to wait for them.
      await simulated;
    }
  }

  layPaper(pipeline, format) {
    const { gl } = this;
    const { page, pixel, zoom, mottle, color, light } = this.note;

    this.pipeline = pipeline;
    this.context = this.canvas.getContext("webgpu");
    this.context.configure({ device: gl.device, format, alphaMode: "opaque" });
    this.smoothly = gl.device.createSampler({ magFilter: "linear", minFilter: "linear" });
    this.repeating = gl.device.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear", addressModeU: "repeat", addressModeV: "repeat" });
    this.values = gl.device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    gl.device.queue.writeBuffer(this.values, 0, new Float32Array([page.width, page.height, pixel, SURFACE_TILE_MM, ...color, mottle, ...light, zoom]));
    this.show();
  }

  start() {
    this.writing = true;
    // The rehearsal only went through the motions, so the sheet starts clean.
    this.ink.layPaper();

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
    this.ink.move(from, to);
  }

  frame(seconds) {
    this.seconds += seconds;

    if (this.finishing || (this.inkIsReady && this.seconds >= LEAST_SECONDS - FINISH_SECONDS)) {
      this.finishing ??= { from: this.done, seconds: 0 };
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
        { binding: 2, resource: gl.getMeta(sheet.paperSurface.texture).raw.createView() },
        { binding: 3, resource: this.smoothly },
        { binding: 4, resource: this.repeating },
        { binding: 5, resource: { buffer: this.values } },
        { binding: 6, resource: gl.getMeta(sheet.paperSurface.pile).raw.createView() },
      ],
    }));
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }

  /** Draws the rest of the line, if there is one, and settles once it is there. */
  async finish() {
    if (!this.stopped && this.writing) {
      this.inkIsReady = true;

      // A page in the background gets no frames, and must not keep the words on the paper.
      await new Promise((resolve) => {
        this.onStop = resolve;
        setTimeout(resolve, (LEAST_SECONDS + FINISH_SECONDS) * 1000);
      });
    }

    this.stop();
  }

  stop() {
    if (this.stopped) {
      return;
    }

    this.stopped = true;
    this.values?.destroy();
    this.ink.release();
    this.onStop?.();
  }
}
