/**
 * A small WebGL2-shaped facade over WebGPU.
 *
 * The simulation and renderer are written against the handful of WebGL calls in this file. Keeping that
 * surface lets the existing GLSL-backed algorithms run unchanged while shaders are translated to WGSL ahead
 * of time (see shaders.js). Draw calls become WebGPU render passes; the simulation's multi-target passes and
 * blend modes map directly.
 */
import { SHADERS, SHADER_HASHES } from "./shaders.js";
import { hashProgram } from "./hash.js";
import { usableWebGpuAdapter } from "../playground/renderer-choice.js";
import { createPipelineChecked, installUncapturedErrorHandler, shaderCompilationErrors } from "./errors.js";
import { buildFusedCompute, buildSplitShapeCompute, buildSplitStepCompute } from "./fused-compute.js";

const ALL_USAGE = typeof GPUTextureUsage === "undefined" ? 0 :
  GPUTextureUsage.TEXTURE_BINDING |
  GPUTextureUsage.RENDER_ATTACHMENT |
  GPUTextureUsage.COPY_SRC |
  GPUTextureUsage.COPY_DST;

const FORMATS = {
  RGBA32F: "rgba32float",
  RGBA16F: "rgba16float",
  RG32F: "rg32float",
  RG16F: "rg16float",
  R32F: "r32float",
  R16F: "r16float",
  RGBA8: "rgba8unorm",
  R8: "rgba8unorm",
};

const FLOAT_FORMATS = new Set(["rgba32float", "rgba16float", "rg32float", "rg16float", "r32float", "r16float"]);

function alignTo(value, alignment) {
  return Math.ceil(value / alignment) * alignment;
}

function convertFloat32ToHalf(pixels) {
  const out = new Uint16Array(pixels.length);
  const source = new Uint32Array(pixels.buffer, pixels.byteOffset, pixels.length);
  const length = source.length;

  for (let index = 0; index < length; index += 1) {
    const bits = source[index];
    const sign = (bits >>> 16) & 0x8000;
    const rawExponent = (bits >>> 23) & 0xff;
    let mantissa = bits & 0x7fffff;
    let half;

    if (rawExponent === 255) {
      half = sign | 0x7c00 | (mantissa ? 0x200 : 0);
    } else {
      const exponent = rawExponent - 112;
      if (exponent <= 0) {
        if (exponent < -10) {
          half = sign;
        } else {
          mantissa = (mantissa | 0x800000) >>> (1 - exponent);
          half = sign | ((mantissa + 0x1000) >>> 13);
        }
      } else if (exponent >= 31) {
        half = sign | 0x7c00;
      } else {
        half = sign | (exponent << 10) | ((mantissa + 0x1000) >>> 13);
      }
    }

    out[index] = half;
  }

  return out;
}

const FS_VERTEX = `
struct VOut {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VOut {
  let corner = vec2<f32>(f32((index << 1u) & 2u), f32(index & 2u));
  var out: VOut;
  out.uv = corner;
  out.position = vec4<f32>(corner * 2.0 - 1.0, 0.0, 1.0);
  return out;
}
`;

const MIP_FRAGMENT = `
@group(0) @binding(0) var<uniform> _unused: vec4<f32>;
`;

const MIP_WGSL = `
@group(0) @binding(0) var source: texture_2d<f32>;

struct VOut {
  @builtin(position) position: vec4<f32>,
};

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VOut {
  let corner = vec2<f32>(f32((index << 1u) & 2u), f32(index & 2u));
  var out: VOut;
  out.position = vec4<f32>(corner * 2.0 - 1.0, 0.0, 1.0);
  return out;
}

@fragment
fn fs(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
  let sourceSize = vec2<i32>(textureDimensions(source));
  let cell = vec2<i32>(position.xy) * 2;
  let a = textureLoad(source, min(cell, sourceSize - vec2<i32>(1)), 0);
  let b = textureLoad(source, min(cell + vec2<i32>(1, 0), sourceSize - vec2<i32>(1)), 0);
  let c = textureLoad(source, min(cell + vec2<i32>(0, 1), sourceSize - vec2<i32>(1)), 0);
  let d = textureLoad(source, min(cell + vec2<i32>(1, 1), sourceSize - vec2<i32>(1)), 0);
  return (a + b + c + d) * 0.25;
}
`;

const BLIT_WGSL = `
@group(0) @binding(0) var source: texture_2d<f32>;

struct VOut {
  @builtin(position) position: vec4<f32>,
};

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VOut {
  let corner = vec2<f32>(f32((index << 1u) & 2u), f32(index & 2u));
  var out: VOut;
  out.position = vec4<f32>(corner * 2.0 - 1.0, 0.0, 1.0);
  return out;
}

@fragment
fn fs(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
  let size = vec2<i32>(textureDimensions(source));
  let x = clamp(i32(position.x), 0, size.x - 1);
  let y = clamp(size.y - 1 - i32(position.y), 0, size.y - 1);
  return textureLoad(source, vec2<i32>(x, y), 0);
}
`;

function clearWGSL(targets) {
  const fields = Array.from({ length: targets }, (_, index) => `@location(${index}) c${index}: vec4<f32>`).join(", ");

  if (targets === 1) {
    return `
@group(0) @binding(0) var<uniform> color: vec4<f32>;
struct VOut { @builtin(position) position: vec4<f32> };
@vertex fn vs(@builtin(vertex_index) index: u32) -> VOut {
  let corner = vec2<f32>(f32((index << 1u) & 2u), f32(index & 2u));
  var out: VOut;
  out.position = vec4<f32>(corner * 2.0 - 1.0, 0.0, 1.0);
  return out;
}
@fragment fn fs() -> @location(0) vec4<f32> { return color; }
`;
  }

  return `
@group(0) @binding(0) var<uniform> color: vec4<f32>;
struct Out { ${fields} };
struct VOut { @builtin(position) position: vec4<f32> };
@vertex fn vs(@builtin(vertex_index) index: u32) -> VOut {
  let corner = vec2<f32>(f32((index << 1u) & 2u), f32(index & 2u));
  var out: VOut;
  out.position = vec4<f32>(corner * 2.0 - 1.0, 0.0, 1.0);
  return out;
}
@fragment fn fs() -> Out {
  return Out(${Array.from({ length: targets }, () => "color").join(", ")});
}
`;
}

export function parseBindings(code, group) {
  const byName = new Map();
  const byBinding = new Map();
  const re = new RegExp(`@group\\(${group}\\)\\s*@binding\\((\\d+)\\)\\s*var(?:<(\\w+)>)?\\s+(\\w+)\\s*:\\s*([^;]+);`, "g");
  let match;

  while ((match = re.exec(code)) !== null) {
    const binding = Number(match[1]);
    const address = match[2] ?? "";
    const name = match[3];
    const type = match[4].trim();
    let kind = "uniform";

    if (type.startsWith("texture_2d")) kind = "texture2d";
    else if (type.startsWith("texture_cube")) kind = "texturecube";
    else if (type === "sampler") kind = "sampler";
    else if (type === "sampler_comparison") kind = "sampler";
    else if (address !== "uniform") kind = "other";

    const entry = { binding, name, type, kind };
    byBinding.set(binding, entry);
    byName.set(name, entry);
  }

  return { byBinding, byName };
}

/** Parses the WebGL texSubImage2D overloads this facade accepts and returns the resolved call description. */
export function parseTexSubImageArgs(args) {
  const [target, level, x, y] = args;

  if (args.length === 6 || args.length === 7) {
    const format = args[4];
    const type = args.length === 7 ? args[5] : undefined;
    const pixels = args.length === 7 ? args[6] : args[5];
    const width = pixels?.width;
    const height = pixels?.height;
    if (!width || !height) throw new Error("texSubImage2D source has no size");
    return { target, level, x, y, width, height, format, type, pixels, srcOffset: 0 };
  }

  if (args.length === 9 || args.length === 10) {
    const [, , , , width, height, format, type, pixels, srcOffset = 0] = args;
    return { target, level, x, y, width, height, format, type, pixels, srcOffset: Number(srcOffset) || 0 };
  }

  throw new Error(`Unsupported texSubImage2D argument count ${args.length}`);
}

/** Works out whether a mipmap pass is full and which rectangle each mip level from a dirty rectangle needs. */
export function mipmapDirtyPlan(width, height, levels, dirty, initialized = true, isCube = false) {
  if (isCube || !initialized || !dirty) {
    return { full: true, rect: null, levelRects: [] };
  }

  const x = Math.max(0, Math.floor(dirty.x));
  const y = Math.max(0, Math.floor(dirty.y));
  const right = Math.min(width, Math.ceil(dirty.x + dirty.width));
  const bottom = Math.min(height, Math.ceil(dirty.y + dirty.height));
  if (right <= x || bottom <= y) return null;

  const rect = { x, y, width: right - x, height: bottom - y };
  if (x === 0 && y === 0 && right === width && bottom === height) {
    return { full: true, rect: null, levelRects: [] };
  }

  const levelRects = [];
  let previous = rect;

  for (let level = 1; level < levels; level += 1) {
    const levelWidth = Math.max(1, width >> level);
    const levelHeight = Math.max(1, height >> level);
    const x0 = Math.floor(previous.x / 2);
    const y0 = Math.floor(previous.y / 2);
    const x1 = Math.min(levelWidth, Math.ceil((previous.x + previous.width) / 2));
    const y1 = Math.min(levelHeight, Math.ceil((previous.y + previous.height) / 2));
    if (x1 <= x0 || y1 <= y0) break;
    previous = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    levelRects.push({ level, ...previous });
  }

  return { full: false, rect, levelRects };
}

export function packUniformsInto(meta, values, scratch) {
  const bytes = Math.max(4, meta ? Math.ceil(meta.size / 4) * 4 : 4);
  const view = scratch.view;
  if (!meta) return scratch.bytes;

  const writeScalar = (type, offset, value) => {
    if (type === "f32") {
      view.setFloat32(offset, Number(value ?? 0), true);
    } else if (type === "i32") {
      view.setInt32(offset, typeof value === "boolean" ? (value ? 1 : 0) : Number(value ?? 0) | 0, true);
    } else if (type === "u32" || type === "bool") {
      const number = typeof value === "boolean" ? (value ? 1 : 0) : Number(value ?? 0);
      view.setUint32(offset, number >>> 0, true);
    } else {
      throw new Error(`Unsupported uniform scalar type ${type}`);
    }
  };

  for (const field of meta.fields) {
    const value = values?.[field.name];
    if (field.type === "f32" || field.type === "i32" || field.type === "u32" || field.type === "bool") {
      writeScalar(field.type, field.offset, value);
    } else if (field.type === "vec2f" || field.type === "vec3f" || field.type === "vec4f") {
      const count = Number(field.type[3]);
      const array = value ?? [];
      for (let index = 0; index < count; index += 1) {
        view.setFloat32(field.offset + index * 4, Number(array[index] ?? 0), true);
      }
    } else if (field.type === "mat" || field.type === "matrix") {
      const columns = field.columns ?? 4;
      const rows = field.rows ?? columns;
      const stride = field.stride ?? 16;
      const array = value ?? [];
      for (let column = 0; column < columns; column += 1) {
        for (let row = 0; row < rows; row += 1) {
          const item = array[column];
          const number = Array.isArray(item) || ArrayBuffer.isView(item) ? item[row] : array[column * rows + row];
          view.setFloat32(field.offset + column * stride + row * 4, Number(number ?? 0), true);
        }
      }
    } else if (field.type === "array") {
      const array = value ?? [];
      const vector = field.elemKind === "vec2f" ? 2 : field.elemKind === "vec3f" ? 3 : field.elemKind === "vec4f" ? 4 : 0;
      for (let index = 0; index < field.count; index += 1) {
        const base = field.offset + index * field.stride;
        if (vector > 0) {
          const item = array[index];
          if (item && (typeof item === "object" || Array.isArray(item))) {
            for (let component = 0; component < vector; component += 1) {
              view.setFloat32(base + component * 4, Number(item[component] ?? 0), true);
            }
          } else {
            // Flat arrays (as WebGL uniform4fv takes them) are accepted too.
            for (let component = 0; component < vector; component += 1) {
              view.setFloat32(base + component * 4, Number(array[index * vector + component] ?? 0), true);
            }
          }
        } else {
          writeScalar(field.elemKind, base, array[index]);
        }
      }
    } else {
      throw new Error(`Unsupported uniform field type ${field.type}`);
    }
  }

  return scratch.bytes;
}

/** What draws leave set for the next one, which a rehearsal has to put back. */
const DRAWING_STATE = [
  "currentProgram", "currentDrawFramebuffer", "currentReadFramebuffer", "currentVAO", "currentArrayBuffer", "bound2D", "boundCube",
  "enabled", "viewportRect", "scissorRect", "clearColorValue", "blend", "colorWriteMask",
];

export class WebGpuContext {
  constructor(device, adapter, canvas, context, format, options = {}) {
    this.device = device;
    this.adapter = adapter;
    this.canvas = canvas;
    this.context = context;
    this.format = format;
    this.isWebGpu = true;
    this.lost = false;
    this.onProblem = options.onProblem ?? null;
    this.warn = options.warn ?? console.warn;
    this.problemReported = false;
    this.reportedShaderErrors = new Set();
    this.failedComputePipelines = new Set();
    this.splitPipelinePromises = new Set();
    this.fusedPipelinePromises = new Set();
    this.renderPipelinePromises = new Map();
    /** While rehearsing: the pipelines asked for, and what each program's uniforms were before. */
    this.rehearsal = null;

    this.nextId = 1;
    this.textures = new WeakMap();
    this.buffers = new Map();
    this.pipelines = new Map();
    this.layouts = new Map();
    this.bindGroups = new Map();
    this.shaderModules = new Map();
    this.samplers = new Map();
    this.framebuffers = new Map();
    this.programs = new WeakMap();
    this.emptyLayouts = new Map();
    this.emptyBindGroups = new Map();
    this.helpers = null;

    this.currentProgram = null;
    this.currentDrawFramebuffer = null;
    this.currentReadFramebuffer = null;
    this.currentVAO = this.createVertexArray();
    this.currentArrayBuffer = null;
    this.bound2D = null;
    this.boundCube = null;
    this.enabled = new Set();
    this.viewportRect = null;
    this.scissorRect = null;
    this.clearColorValue = [0, 0, 0, 0];
    this.blend = {
      srcRGB: this.ONE,
      dstRGB: this.ZERO,
      srcAlpha: this.ONE,
      dstAlpha: this.ZERO,
      eqRGB: this.FUNC_ADD,
      eqAlpha: this.FUNC_ADD,
    };
    this.colorWriteMask = 15;
    this.batchEncoder = null;
    this.copyBatchDepth = 0;
    this.autoFlushScheduled = false;
    this.bufferEpoch = 0;
    this.bufferRingSize = 8;
    this.uniformArenas = [];
    this.uniformArena = null;
    this.pendingTimestampMaps = [];
    this.minUniformAlignment = device.limits.minUniformBufferOffsetAlignment ?? 256;
    const storageTextures = device.limits.maxStorageTexturesPerShaderStage ?? 4;
    this.computeReady = storageTextures >= 5;
    this.splitComputeReady = storageTextures >= 4;
    this.layoutKeys = new WeakMap();
    this.programCache = new Map();
    this.bindingPlans = new WeakMap();
    this.packScratch = new Map();
    this.stepBindingCache = new WeakMap();
    this.computePipelines = new Map();
    this.splitPipelines = new Map();
    this.computeShaders = new Map();
    this.splitShaders = new Map();
    this.computeParamsBuffer = null;
    this.paramsScratch = new Int32Array(8);
    this.paramsBytes = new Uint8Array(this.paramsScratch.buffer);
    this.fusedPipelineResults = new WeakMap();
    this.pendingShape = null;
    this.fusedShapeExcluded = null;
    this.timestampSupported = Boolean(
      device.features?.has?.("timestamp-query") &&
      typeof device.createQuerySet === "function" &&
      typeof device.createCommandEncoder === "function",
    );
    this.queueTimingSupported = typeof device.queue?.onSubmittedWorkDone === "function";
    this.timingSupported = this.timestampSupported || this.queueTimingSupported;
    this.wallTimingFrame = false;
    this.timestampSlots = [];
    this.activeTimestamp = null;
    this.latestGpuMilliseconds = null;

    this.detachErrorHandler = installUncapturedErrorHandler(device, {
      warn: (message, error) => this.warn(message, error),
      showProblem: (message) => this.reportProblem(message),
    });
    this.installConstants();
  }

  reportProblem(message) {
    if (this.problemReported) return;
    this.problemReported = true;
    this.onProblem?.(message);
  }

  reportPipelineError(label, error) {
    this.warn(`WebGPU pipeline ${label} failed.`, error);
    this.reportProblem("A WebGPU shader or pipeline failed. Reload the page, or choose WebGL2 if it keeps happening.");
  }

  createShaderModuleTracked(descriptor) {
    let module;
    try {
      module = this.device.createShaderModule(descriptor);
    } catch (error) {
      this.reportPipelineError(descriptor.label ?? "shader", error);
      throw error;
    }
    const label = descriptor.label ?? "shader";
    if (typeof module?.getCompilationInfo === "function") {
      shaderCompilationErrors(module, label).then((errors) => {
        if (errors.length === 0) return;
        const key = `${label}:${errors.join("\n")}`;
        if (this.reportedShaderErrors.has(key)) return;
        this.reportedShaderErrors.add(key);
        for (const message of errors) this.warn(`WebGPU shader compile error: ${message}`);
        this.reportProblem("A WebGPU shader failed to compile. Reload the page, or choose WebGL2 if it keeps happening.");
      });
    }
    return module;
  }

  createRenderPipelineTracked(descriptor, label = descriptor.label ?? "render") {
    const track = typeof this.device.pushErrorScope === "function" && typeof this.device.popErrorScope === "function";
    if (track) this.device.pushErrorScope("validation");
    let pipeline;
    try {
      pipeline = this.device.createRenderPipeline(descriptor);
    } catch (error) {
      if (track) {
        try { this.device.popErrorScope()?.catch?.(() => {}); } catch {}
      }
      this.reportPipelineError(label, error);
      throw error;
    }
    if (track) {
      this.device.popErrorScope().then((error) => {
        if (error) this.reportPipelineError(label, error);
      }).catch(() => {});
    }
    return pipeline;
  }

  createTimestampSlot() {
    const querySet = this.device.createQuerySet({ type: "timestamp", count: 2 });
    const resolveBuffer = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    const readBuffer = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    return { querySet, resolveBuffer, readBuffer, pending: false, begun: false };
  }

  newEncoder() {
    return this.device.createCommandEncoder();
  }

  /** Adds the frame's beginning timestamp to the first render or compute pass of the frame. */
  timestampPassDescriptor(descriptor) {
    const slot = this.pendingTimestampSlot;
    if (!slot || slot.beginWritten) return descriptor;
    slot.beginWritten = true;
    this.pendingTimestampSlot = null;
    return { ...descriptor, timestampWrites: { querySet: slot.querySet, beginningOfPassWriteIndex: 0 } };
  }

  beginRenderPass(encoder, descriptor) {
    return encoder.beginRenderPass(this.timestampPassDescriptor(descriptor));
  }

  beginComputePass(encoder, descriptor = {}) {
    return encoder.beginComputePass(this.timestampPassDescriptor(descriptor));
  }

  ensureEncoder() {
    if (!this.batchEncoder) {
      this.batchEncoder = this.newEncoder();
      if (!this.autoFlushScheduled) {
        this.autoFlushScheduled = true;
        queueMicrotask(() => {
          this.autoFlushScheduled = false;
          if (this.copyBatchDepth === 0) this.flushBatch();
        });
      }
    }
    return this.batchEncoder;
  }

  newUniformArena(size) {
    const arena = {
      id: this.nextId++,
      size,
      cursor: 0,
      buffer: this.device.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
    };
    this.uniformArenas.push(arena);
    this.uniformArena = arena;
    return arena;
  }

  reserveUniform(byteLength) {
    const size = Math.max(4, alignTo(byteLength, 4));
    const stride = alignTo(size, this.minUniformAlignment);
    if (!this.uniformArena || this.uniformArena.cursor + stride > this.uniformArena.size) {
      this.newUniformArena(Math.max(4 * 1024 * 1024, stride * 2));
    }
    const offset = this.uniformArena.cursor;
    this.uniformArena.cursor += stride;
    return { arena: this.uniformArena, offset, size };
  }

  writeUniform(meta, values) {
    const packed = this.packUniforms(meta, values);
    const slot = this.reserveUniform(packed.byteLength);
    this.device.queue.writeBuffer(slot.arena.buffer, slot.offset, packed);
    return slot;
  }

  beginFrameTimestamp() {
    if (!this.timestampSupported) {
      if (this.queueTimingSupported) this.wallTimingFrame = true;
      return;
    }
    let slot = this.timestampSlots.find((candidate) => !candidate.pending);
    if (!slot) {
      if (this.timestampSlots.length >= 6) return;
      slot = this.createTimestampSlot();
      this.timestampSlots.push(slot);
    }
    slot.pending = true;
    slot.begun = true;
    slot.beginWritten = false;
    this.activeTimestamp = slot;
    this.pendingTimestampSlot = slot;
  }

  endFrameTimestamp() {
    if (!this.timestampSupported) return;
    const slot = this.activeTimestamp;
    this.activeTimestamp = null;
    if (!slot || !slot.begun) return;
    slot.begun = false;
    if (!slot.beginWritten) {
      slot.pending = false;
      if (this.pendingTimestampSlot === slot) this.pendingTimestampSlot = null;
      return;
    }
    const encoder = this.ensureEncoder();
    if (typeof encoder.resolveQuerySet !== "function") {
      slot.pending = false;
      return;
    }
    // Standard WebGPU timestamps belong to passes; close the frame with an empty pass that records the end time.
    const pass = this.beginComputePass(encoder, { timestampWrites: { querySet: slot.querySet, endOfPassWriteIndex: 1 } });
    pass.end();
    encoder.resolveQuerySet(slot.querySet, 0, 2, slot.resolveBuffer, 0);
    encoder.copyBufferToBuffer(slot.resolveBuffer, 0, slot.readBuffer, 0, 16);
    this.pendingTimestampMaps.push(slot);
  }

  pollGpuMilliseconds() {
    const value = this.latestGpuMilliseconds;
    this.latestGpuMilliseconds = null;
    return value;
  }

  installConstants() {
    const c = this;
    // WebGL enum values; only identity matters to callers.
    const constants = {
      TEXTURE_2D: 0x0de1,
      TEXTURE_CUBE_MAP: 0x8513,
      TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515,
      TEXTURE0: 0x84c0,
      TEXTURE_MIN_FILTER: 0x2801,
      TEXTURE_MAG_FILTER: 0x2800,
      TEXTURE_WRAP_S: 0x2802,
      TEXTURE_WRAP_T: 0x2803,
      NEAREST: 0x2600,
      LINEAR: 0x2601,
      LINEAR_MIPMAP_LINEAR: 0x2703,
      CLAMP_TO_EDGE: 0x812f,
      REPEAT: 0x2901,
      FRAMEBUFFER: 0x8d40,
      READ_FRAMEBUFFER: 0x8ca8,
      DRAW_FRAMEBUFFER: 0x8ca9,
      FRAMEBUFFER_COMPLETE: 0x8cd5,
      COLOR_ATTACHMENT0: 0x8ce0,
      COLOR_BUFFER_BIT: 0x4000,
      BLEND: 0x0be2,
      SCISSOR_TEST: 0x0c11,
      ZERO: 0,
      ONE: 1,
      ONE_MINUS_SRC_ALPHA: 0x0303,
      ONE_MINUS_DST_ALPHA: 0x0305,
      FUNC_ADD: 0x8006,
      MAX: 0x8008,
      TRIANGLES: 0x0004,
      TRIANGLE_STRIP: 0x0005,
      ARRAY_BUFFER: 0x8892,
      ELEMENT_ARRAY_BUFFER: 0x8893,
      PIXEL_PACK_BUFFER: 0x88eb,
      STREAM_DRAW: 0x88e0,
      DYNAMIC_DRAW: 0x88e8,
      STREAM_READ: 0x88e1,
      FLOAT: 0x1406,
      UNSIGNED_BYTE: 0x1401,
      RGBA: 0x1908,
      RED: 0x1903,
      RGBA32F: 0x8814,
      RGBA16F: 0x881a,
      RG32F: 0x8230,
      RG16F: 0x822f,
      R32F: 0x822e,
      R16F: 0x822d,
      RGBA8: 0x8058,
      R8: 0x8229,
      VERTEX_SHADER: 0x8b31,
      FRAGMENT_SHADER: 0x8b30,
      COMPILE_STATUS: 0x8b81,
      LINK_STATUS: 0x8b82,
      ACTIVE_UNIFORMS: 0x8b86,
      SAMPLER_2D: 0x8b5e,
      SAMPLER_CUBE: 0x8b60,
      INT: 0x1404,
      BOOL: 0x8b56,
      FLOAT_VEC2: 0x8b50,
      FLOAT_VEC3: 0x8b51,
      FLOAT_VEC4: 0x8b52,
      IMPLEMENTATION_COLOR_READ_TYPE: 0x8b9a,
      SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
      SYNC_STATUS: 0x9114,
      SIGNALED: 0x9119,
      TIMEOUT_EXPIRED: 0x9247,
    };

    Object.assign(c, constants);
  }

  get drawingBufferWidth() {
    return this.canvas.width;
  }

  get drawingBufferHeight() {
    return this.canvas.height;
  }

  get isContextLost() {
    return () => this.lost;
  }

  createGpuTexture() {
    return {
      id: this.nextId++,
      raw: null,
      width: 0,
      height: 0,
      format: null,
      glFormat: null,
      filter: this.NEAREST,
      wrapS: this.CLAMP_TO_EDGE,
      wrapT: this.CLAMP_TO_EDGE,
      minFilter: this.NEAREST,
      magFilter: this.NEAREST,
      mipmaps: false,
      levels: 1,
      isCube: false,
      views: new Map(),
      mipGroups: new Map(),
      mipsInitialized: false,
      destroyed: false,
    };
  }

  getMeta(texture) {
    const meta = this.textures.get(texture);
    if (!meta) throw new Error("Unknown WebGPU texture");
    return meta;
  }

  textureUsage(format, isCube = false) {
    const storage = !isCube && (format === "rgba32float" || format === "rgba16float" || format === "rgba8unorm");
    return ALL_USAGE | (storage ? GPUTextureUsage.STORAGE_BINDING : 0);
  }

  getStorageView(texture) {
    const meta = this.getMeta(texture);
    if (!meta.views.has("storage")) {
      meta.views.set("storage", meta.raw.createView({ dimension: "2d", baseMipLevel: 0, mipLevelCount: 1 }));
    }
    return meta.views.get("storage");
  }

  createTexture() {
    const texture = this.createGpuTexture();
    this.textures.set(texture, texture);
    return texture;
  }

  getDummyTexture(cube = false) {
    this.dummyTextures ??= {};
    const key = cube ? "cube" : "2d";
    if (!this.dummyTextures[key]) {
      const texture = this.createGpuTexture();
      const levels = 1;
      texture.width = 1;
      texture.height = 1;
      texture.format = "rgba32float";
      texture.levels = levels;
      texture.mipmaps = false;
      texture.isCube = cube;
      texture.raw = this.device.createTexture({
        size: cube ? [1, 1, 6] : [1, 1, 1],
        format: "rgba32float",
        mipLevelCount: levels,
        usage: this.textureUsage("rgba32float", cube),
      });
      this.textures.set(texture, texture);
      this.dummyTextures[key] = texture;
    }
    return this.dummyTextures[key];
  }

  textureValue(values, entry) {
    const value = values?.[entry.name];
    if (value) return value;
    return this.getDummyTexture(entry.kind === "texturecube");
  }

  deleteTexture(texture) {
    const meta = this.textures.get(texture);
    if (!meta) return;
    this.flushBatch();
    meta.destroyed = true;
    meta.raw?.destroy();
    meta.raw = null;
    this.textures.delete(texture);
  }

  bindTexture(target, texture) {
    if (target === this.TEXTURE_CUBE_MAP) this.boundCube = texture;
    else this.bound2D = texture;
  }

  resolveFormat(value) {
    switch (value) {
      case this.RGBA32F: return "rgba32float";
      case this.RGBA16F: return "rgba16float";
      case this.RG32F: return "rg32float";
      case this.RG16F: return "rg16float";
      case this.R32F: return "r32float";
      case this.R16F: return "r16float";
      case this.RGBA8: return "rgba8unorm";
      case this.R8: return "rgba8unorm";
      default:
        if (typeof value === "string" && /^(rgba|rg|r)[0-9]+(float|unorm)$/.test(value)) return value;
        throw new Error(`Unsupported texture format ${value}`);
    }
  }

  texStorage2D(target, levels, internalFormat, width, height) {
    const meta = this.getMeta(target === this.TEXTURE_CUBE_MAP ? this.boundCube : this.bound2D);
    const format = this.resolveFormat(internalFormat);
    const isCube = target === this.TEXTURE_CUBE_MAP;

    meta.destroyed = false;
    meta.raw?.destroy();
    meta.width = width;
    meta.height = height;
    meta.format = format;
    meta.glFormat = internalFormat;
    meta.levels = Math.max(1, levels | 0);
    meta.mipmaps = meta.levels > 1;
    meta.isCube = isCube;
    meta.views.clear();
    meta.mipGroups.clear();
    meta.mipsInitialized = false;
    meta.raw = this.device.createTexture({
      size: isCube ? [width, height, 6] : [width, height, 1],
      format,
      mipLevelCount: meta.levels,
      usage: this.textureUsage(format, isCube),
    });
  }

  texParameteri(target, pname, param) {
    const meta = this.getMeta(target === this.TEXTURE_CUBE_MAP ? this.boundCube : this.bound2D);

    if (pname === this.TEXTURE_MIN_FILTER) {
      meta.minFilter = param;
      if (param === this.LINEAR || param === this.LINEAR_MIPMAP_LINEAR) meta.filter = this.LINEAR;
      else meta.filter = this.NEAREST;
    } else if (pname === this.TEXTURE_MAG_FILTER) {
      meta.magFilter = param;
      if (param === this.LINEAR) meta.filter = this.LINEAR;
    } else if (pname === this.TEXTURE_WRAP_S) {
      meta.wrapS = param;
    } else if (pname === this.TEXTURE_WRAP_T) {
      meta.wrapT = param;
    }
  }

  texSubImage2D(...args) {
    const { target, level, x, y, width, height, format, type, pixels, srcOffset } = parseTexSubImageArgs(args);
    if (this.copyBatchDepth === 0) this.flushBatch();
    const meta = this.getMeta(target === this.TEXTURE_CUBE_MAP ? this.boundCube : this.bound2D);

    if (!meta.raw) throw new Error("texSubImage2D before texStorage2D");
    if (level === 0) meta.mipsInitialized = false;

    if (typeof OffscreenCanvas !== "undefined" && pixels instanceof OffscreenCanvas ||
        typeof HTMLCanvasElement !== "undefined" && pixels instanceof HTMLCanvasElement ||
        typeof ImageBitmap !== "undefined" && pixels instanceof ImageBitmap) {
      this.device.queue.copyExternalImageToTexture(
        { source: pixels },
        { texture: meta.raw, mipLevel: level, origin: [x, y, 0], aspect: "all" },
        [width, height],
      );
      return;
    }

    if (pixels instanceof Float32Array) {
      const data = srcOffset ? pixels.subarray(srcOffset) : pixels;
      if (meta.format === "rgba16float") {
        const half = convertFloat32ToHalf(data);
        this.device.queue.writeTexture(
          { texture: meta.raw, mipLevel: level, origin: [x, y, 0] },
          half,
          { offset: 0, bytesPerRow: width * 8, rowsPerImage: height },
          [width, height, 1],
        );
        return;
      }

      this.device.queue.writeTexture(
        { texture: meta.raw, mipLevel: level, origin: [x, y, 0] },
        data,
        { offset: 0, bytesPerRow: width * 16, rowsPerImage: height },
        [width, height, 1],
      );
      return;
    }

    const elementBytes = pixels?.BYTES_PER_ELEMENT ?? 1;
    const bytes = pixels?.buffer
      ? new Uint8Array(pixels.buffer, pixels.byteOffset + srcOffset * elementBytes, pixels.byteLength - srcOffset * elementBytes)
      : new Uint8Array(pixels ?? []);
    const bytesPerPixel = meta.format === "rgba8unorm" ? 4 : 4;
    this.device.queue.writeTexture(
      { texture: meta.raw, mipLevel: level, origin: [x, y, 0] },
      bytes,
      { offset: 0, bytesPerRow: width * bytesPerPixel, rowsPerImage: height },
      [width, height, 1],
    );
  }

  getSampleView(texture) {
    const meta = this.getMeta(texture);
    const key = meta.isCube ? "cube" : "2d";
    if (!meta.views.has(key)) {
      meta.views.set(key, meta.raw.createView({ dimension: meta.isCube ? "cube" : "2d", baseMipLevel: 0, mipLevelCount: meta.levels }));
    }
    return meta.views.get(key);
  }

  getRenderView(textureOrFramebuffer, level = 0, face = 0) {
    const meta = this.textures.get(textureOrFramebuffer) ?? textureOrFramebuffer;
    const key = `${level}:${face}:${meta.isCube ? "face" : "2d"}`;
    if (!meta.views.has(key)) {
      const view = meta.isCube
        ? meta.raw.createView({ dimension: "2d", baseMipLevel: level, mipLevelCount: 1, baseArrayLayer: face, arrayLayerCount: 1 })
        : meta.raw.createView({ dimension: "2d", baseMipLevel: level, mipLevelCount: 1 });
      meta.views.set(key, view);
    }
    return meta.views.get(key);
  }

  getSampler(meta) {
    const filtering = meta.filter === this.LINEAR;
    const mipLinear = meta.mipmaps && filtering;
    const key = `${filtering ? "linear" : "nearest"}:${mipLinear ? "mip" : "nomip"}:${meta.wrapS}:${meta.wrapT}`;

    if (!this.samplers.has(key)) {
      this.samplers.set(key, this.device.createSampler({
        magFilter: filtering ? "linear" : "nearest",
        minFilter: filtering ? "linear" : "nearest",
        mipmapFilter: mipLinear ? "linear" : "nearest",
        addressModeU: meta.wrapS === this.REPEAT ? "repeat" : "clamp-to-edge",
        addressModeV: meta.wrapT === this.REPEAT ? "repeat" : "clamp-to-edge",
      }));
    }

    return this.samplers.get(key);
  }

  createFramebuffer() {
    const framebuffer = { id: this.nextId++, attachments: new Map() };
    this.framebuffers.set(framebuffer, framebuffer);
    return framebuffer;
  }

  deleteFramebuffer(framebuffer) {
    this.framebuffers.delete(framebuffer);
  }

  bindFramebuffer(target, framebuffer) {
    if (target === this.FRAMEBUFFER) {
      this.currentDrawFramebuffer = framebuffer;
      this.currentReadFramebuffer = framebuffer;
    } else if (target === this.READ_FRAMEBUFFER) {
      this.currentReadFramebuffer = framebuffer;
    } else if (target === this.DRAW_FRAMEBUFFER) {
      this.currentDrawFramebuffer = framebuffer;
    }
  }

  framebufferTexture2D(target, attachment, textarget, texture, level) {
    const framebuffer = this.currentDrawFramebuffer ?? this.currentReadFramebuffer;
    if (!framebuffer) throw new Error("framebufferTexture2D with no framebuffer");
    let face = 0;
    if (textarget >= this.TEXTURE_CUBE_MAP_POSITIVE_X && textarget < this.TEXTURE_CUBE_MAP_POSITIVE_X + 6) {
      face = textarget - this.TEXTURE_CUBE_MAP_POSITIVE_X;
    }
    framebuffer.attachments.set(attachment, { texture, level, face });
  }

  drawBuffers() {}

  checkFramebufferStatus() {
    return this.FRAMEBUFFER_COMPLETE;
  }

  createVertexArray() {
    return { id: this.nextId++, attribs: new Map(), enabled: new Set() };
  }

  bindVertexArray(array) {
    this.currentVAO = array ?? { id: 0, attribs: new Map(), enabled: new Set() };
  }

  createBuffer() {
    return { id: this.nextId++, size: 0, slots: [], active: null, epoch: -1, slotCursor: 0 };
  }

  bindBuffer(target, buffer) {
    if (target === this.ARRAY_BUFFER) this.currentArrayBuffer = buffer;
  }

  allocateBufferSlot(buffer, byteLength) {
    if (buffer.epoch !== this.bufferEpoch) {
      buffer.epoch = this.bufferEpoch;
      buffer.slotCursor = 0;
    }
    if (buffer.slotCursor >= this.bufferRingSize) {
      this.flushBatch();
      buffer.epoch = this.bufferEpoch;
      buffer.slotCursor = 0;
    }
    const index = buffer.slotCursor++;
    const size = Math.max(4, alignTo(byteLength, 4));
    let slot = buffer.slots[index];
    if (!slot || slot.size < size) {
      slot = { size, raw: this.device.createBuffer({ size, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }) };
      buffer.slots[index] = slot;
    }
    return slot;
  }

  bufferData(target, data, usage) {
    const buffer = this.currentArrayBuffer;
    if (!buffer) return;
    const bytes = typeof data === "number" ? data : data.byteLength;
    const slot = this.allocateBufferSlot(buffer, Math.max(4, bytes));
    if (typeof data !== "number") {
      const source = data.buffer ?? data;
      const offset = data.byteOffset ?? 0;
      this.device.queue.writeBuffer(slot.raw, 0, source, offset, bytes);
    }
    buffer.active = slot;
    buffer.size = Math.max(buffer.size ?? 0, bytes);
  }

  bufferSubData(target, dstByteOffset, data, srcOffset = 0, length = undefined) {
    const buffer = this.currentArrayBuffer;
    if (!buffer) return;
    const bytesPerElement = data.BYTES_PER_ELEMENT ?? 1;
    const byteOffset = data.byteOffset + srcOffset * bytesPerElement;
    const byteLength = (length === undefined ? data.length - srcOffset : length) * bytesPerElement;
    const slot = this.allocateBufferSlot(buffer, dstByteOffset + byteLength);
    this.device.queue.writeBuffer(slot.raw, dstByteOffset, data.buffer, byteOffset, byteLength);
    buffer.active = slot;
    buffer.size = Math.max(buffer.size ?? 0, dstByteOffset + byteLength);
  }

  enableVertexAttribArray(index) {
    this.currentVAO.enabled.add(index);
  }

  vertexAttribPointer(index, size, type, normalized, stride, offset) {
    this.currentVAO.attribs.set(index, {
      buffer: this.currentArrayBuffer,
      size,
      type,
      normalized: Boolean(normalized),
      stride: stride || 0,
      offset: offset || 0,
      divisor: this.currentVAO.attribs.get(index)?.divisor ?? 0,
    });
  }

  vertexAttribDivisor(index, divisor) {
    const attrib = this.currentVAO.attribs.get(index);
    if (attrib) attrib.divisor = divisor;
  }

  viewport(x, y, width, height) {
    this.viewportRect = [x, y, width, height];
  }

  scissor(x, y, width, height) {
    this.scissorRect = [x, y, width, height];
  }

  enable(cap) {
    this.enabled.add(cap);
  }

  disable(cap) {
    this.enabled.delete(cap);
  }

  blendFunc(src, dst) {
    this.blend.srcRGB = src;
    this.blend.dstRGB = dst;
    this.blend.srcAlpha = src;
    this.blend.dstAlpha = dst;
  }

  blendEquation(equation) {
    this.blend.eqRGB = equation;
    this.blend.eqAlpha = equation;
  }

  blendEquationSeparate(rgb, alpha) {
    this.blend.eqRGB = rgb;
    this.blend.eqAlpha = alpha;
  }

  colorMask(r, g, b, a) {
    this.colorWriteMask = (r ? 1 : 0) | (g ? 2 : 0) | (b ? 4 : 0) | (a ? 8 : 0);
  }

  clearColor(r, g, b, a) {
    this.clearColorValue = [r, g, b, a];
  }

  activeTexture() {}

  useProgram(program) {
    this.currentProgram = program;
  }

  /**
   * Runs `draw` without drawing: every draw call only asks for its pipeline, compiled in the background.
   * Clears, copies and mipmaps still run, so `draw` must use targets of its own. Resolves once all are compiled.
   */
  rehearse(draw) {
    if (this.rehearsal) throw new Error("Already rehearsing");
    if (this.pendingShape) this.flushPendingShape();
    const rehearsal = { pipelines: [], uniforms: new Map() };
    const state = Object.fromEntries(DRAWING_STATE.map((name) => [name, this[name]]));
    this.enabled = new Set(this.enabled);
    this.blend = { ...this.blend };
    this.rehearsal = rehearsal;
    try {
      draw();
    } finally {
      this.rehearsal = null;
      this.pendingShape = null;
      Object.assign(this, state);
      for (const [program, values] of rehearsal.uniforms) program.pendingUniforms = values;
    }
    return Promise.all(rehearsal.pipelines).then(() => {});
  }

  setUniforms(program, values) {
    if (!program) return;
    if (this.rehearsal && !this.rehearsal.uniforms.has(program)) {
      this.rehearsal.uniforms.set(program, program.pendingUniforms);
      program.pendingUniforms = { ...program.pendingUniforms };
    }
    if (!program.pendingUniforms) program.pendingUniforms = { ...values };
    else Object.assign(program.pendingUniforms, values);
  }

  createGpuProgram(vertexSource, fragmentSource) {
    const hash = hashProgram(vertexSource, fragmentSource);
    const label = SHADER_HASHES[hash];

    if (!label || !SHADERS[label]) {
      throw new Error(`WebGPU shader pair was not translated (hash ${hash})`);
    }

    const cached = this.programCache.get(hash);
    if (cached) return cached;

    const spec = SHADERS[label];
    const program = {
      label,
      spec,
      vertexBindings: parseBindings(spec.vertex.code, 1),
      fragmentBindings: parseBindings(spec.fragment.code, 0),
      vertexModule: null,
      fragmentModule: null,
      vertexUniformBuffer: null,
      fragmentUniformBuffer: null,
      pipelineKeys: new Map(),
      pendingUniforms: null,
    };

    this.programs.set(program, program);
    this.programCache.set(hash, program);
    return program;
  }

  ensureModules(program) {
    if (!program.vertexModule) {
      program.vertexModule = this.createShaderModuleTracked({ label: `${program.label}.vs`, code: program.spec.vertex.code });
      program.fragmentModule = this.createShaderModuleTracked({ label: `${program.label}.fs`, code: program.spec.fragment.code });
    }
  }

  makeUniformBuffer(program, stage, size) {
    const key = stage === "vertex" ? "vertexUniformBuffer" : "fragmentUniformBuffer";
    const aligned = Math.max(16, alignTo(size, 16));
    if (!program[key] || program[key].size < aligned) {
      program[key]?.destroy();
      program[key] = {
        size: aligned,
        raw: this.device.createBuffer({ size: aligned, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
      };
    }
    return program[key];
  }

  getPackScratch(bytes) {
    let entry = this.packScratch.get(bytes);
    if (!entry) {
      const buffer = new ArrayBuffer(bytes);
      entry = { buffer, view: new DataView(buffer), bytes: new Uint8Array(buffer) };
      this.packScratch.set(bytes, entry);
    }
    return entry;
  }

  packUniforms(meta, values) {
    const bytes = Math.max(4, meta ? Math.ceil(meta.size / 4) * 4 : 4);
    const scratch = this.getPackScratch(bytes);
    return packUniformsInto(meta, values, scratch);
  }

  getBindingPlan(bindings) {
    let plan = this.bindingPlans.get(bindings);
    if (!plan) {
      const sorted = [...bindings.byBinding.values()].sort((a, b) => a.binding - b.binding);
      const samplerTextures = new Map();
      const samplersByTexture = new Map();
      for (const entry of sorted) {
        if (entry.kind === "sampler") {
          const textureName = entry.name.replace(/_sampler$/, "");
          const texture = sorted.find((candidate) => candidate.kind !== "sampler" && candidate.kind !== "uniform" && candidate.name === textureName);
          samplerTextures.set(entry.binding, texture);
          if (texture) samplersByTexture.set(texture.binding, entry);
        }
      }
      plan = { sorted, samplerTextures, samplersByTexture };
      this.bindingPlans.set(bindings, plan);
    }
    return plan;
  }

  bindingSignature(bindings, values, stageVisibility) {
    const plan = this.getBindingPlan(bindings);
    const parts = [];
    for (const entry of plan.sorted) {
      if (entry.kind === "uniform") {
        parts.push(`${entry.binding}:u`);
      } else if (entry.kind === "texture2d" || entry.kind === "texturecube") {
        const value = this.textureValue(values, entry);
        const meta = this.getMeta(value);
        const samplerEntry = plan.samplersByTexture.get(entry.binding);
        if (!samplerEntry) throw new Error(`Missing sampler for ${entry.name}`);
        const filtering = meta.filter === this.LINEAR;
        const sampleType = filtering ? "float" : "unfilterable-float";
        const samplerType = filtering ? "filtering" : "non-filtering";
        const dimension = meta.isCube ? "cube" : "2d";
        parts.push(`${entry.binding}:t:${sampleType}:${dimension}`, `${samplerEntry.binding}:s:${samplerType}`);
      }
    }
    return `${stageVisibility}:${parts.join(",")}`;
  }

  getBindGroupLayout(program, stage, bindings, values, visibility = stage === "vertex" ? GPUShaderStage.VERTEX : GPUShaderStage.FRAGMENT) {
    const signature = this.bindingSignature(bindings, values, visibility);
    const layoutKey = `${program.label}:${stage}:${visibility}:${signature}`;
    if (this.layouts.has(layoutKey)) return this.layouts.get(layoutKey);

    const plan = this.getBindingPlan(bindings);
    const entries = [];
    for (const entry of plan.sorted) {
      if (entry.kind === "uniform") {
        const meta = stage === "vertex" ? program.spec.vertex.uniform : program.spec.fragment.uniform;
        entries.push({
          binding: entry.binding,
          visibility,
          buffer: { type: "uniform", hasDynamicOffset: true, ...(meta ? { minBindingSize: Math.max(4, alignTo(meta.size, 4)) } : {}) },
        });
      } else if (entry.kind === "texture2d" || entry.kind === "texturecube") {
        const value = this.textureValue(values, entry);
        const meta = this.getMeta(value);
        const filtering = meta.filter === this.LINEAR;
        entries.push({
          binding: entry.binding,
          visibility,
          texture: {
            sampleType: filtering ? "float" : "unfilterable-float",
            viewDimension: meta.isCube ? "cube" : "2d",
          },
        });
      } else if (entry.kind === "sampler") {
        const textureEntry = plan.samplerTextures.get(entry.binding);
        const meta = this.getMeta(this.textureValue(values, textureEntry));
        entries.push({
          binding: entry.binding,
          visibility,
          sampler: { type: meta.filter === this.LINEAR ? "filtering" : "non-filtering" },
        });
      }
    }

    const layout = this.device.createBindGroupLayout({ label: layoutKey, entries });
    this.layouts.set(layoutKey, layout);
    this.layoutKeys.set(layout, layoutKey);
    return layout;
  }

  getEmptyLayout(group) {
    if (!this.emptyLayouts.has(group)) {
      const layout = this.device.createBindGroupLayout({ entries: [] });
      this.emptyLayouts.set(group, layout);
      this.emptyBindGroups.set(group, this.device.createBindGroup({ layout, entries: [] }));
    }
    return this.emptyLayouts.get(group);
  }

  getEmptyBindGroup(group) {
    this.getEmptyLayout(group);
    return this.emptyBindGroups.get(group);
  }

  blendFactor(factor) {
    switch (factor) {
      case this.ZERO: return "zero";
      case this.ONE: return "one";
      case this.ONE_MINUS_SRC_ALPHA: return "one-minus-src-alpha";
      case this.ONE_MINUS_DST_ALPHA: return "one-minus-dst-alpha";
      default: throw new Error(`Unsupported WebGL blend factor ${factor}`);
    }
  }

  blendOperation(operation) {
    switch (operation) {
      case this.FUNC_ADD: return "add";
      case this.MAX: return "max";
      default: throw new Error(`Unsupported WebGL blend equation ${operation}`);
    }
  }

  getBlendState() {
    if (!this.enabled.has(this.BLEND)) return undefined;
    // WebGL ignores the factors of MAX, so they can be left over from another draw. WebGPU only takes "one" there.
    const component = (src, dst, equation) => {
      const operation = this.blendOperation(equation);
      const factor = (value) => (operation === "max" ? "one" : this.blendFactor(value));
      return { srcFactor: factor(src), dstFactor: factor(dst), operation };
    };
    const { srcRGB, dstRGB, eqRGB, srcAlpha, dstAlpha, eqAlpha } = this.blend;
    return { color: component(srcRGB, dstRGB, eqRGB), alpha: component(srcAlpha, dstAlpha, eqAlpha) };
  }

  collectVertexBuffers(vao) {
    const groups = new Map();
    for (const [location, attrib] of [...vao.attribs.entries()].sort((a, b) => a[0] - b[0])) {
      if (!vao.enabled.has(location) || !attrib.buffer?.active) continue;
      if (!groups.has(attrib.buffer)) groups.set(attrib.buffer, []);
      const format = attrib.size === 1 ? "float32" : `float32x${attrib.size}`;
      groups.get(attrib.buffer).push({
        shaderLocation: location,
        offset: attrib.offset,
        format,
      });
    }

    const buffers = [];
    let slot = 0;
    for (const [buffer, attributes] of groups) {
      const first = [...vao.attribs.values()].find((a) => a.buffer === buffer);
      buffers.push({ slot: slot++, buffer, attributes, stride: first?.stride || undefined });
    }
    return buffers;
  }

  getPipeline(program, attachments, topology) {
    this.ensureModules(program);
    const values = program.pendingUniforms ?? {};
    const fragmentLayout = program.fragmentBindings.byBinding.size > 0
      ? this.getBindGroupLayout(program, "fragment", program.fragmentBindings, values)
      : this.getEmptyLayout(0);
    const vertexLayout = program.vertexBindings.byBinding.size > 0
      ? this.getBindGroupLayout(program, "vertex", program.vertexBindings, values)
      : this.getEmptyLayout(1);
    const layoutSignature = `${fragmentLayout === this.emptyLayouts.get(0) ? "empty" : "full"}/${vertexLayout === this.emptyLayouts.get(1) ? "empty" : "full"}`;
    const vertexBuffers = this.collectVertexBuffers(this.currentVAO);
    const vertexSignature = vertexBuffers.map((b) => `${b.slot}:${b.stride ?? "auto"}:${b.attributes.map((a) => `${a.shaderLocation}/${a.format}/${a.offset}`).join("|")}`).join(",");
    const blendState = this.getBlendState();
    const blendSignature = blendState ? `${blendState.color.srcFactor},${blendState.color.dstFactor},${blendState.color.operation},${blendState.alpha.srcFactor},${blendState.alpha.dstFactor},${blendState.alpha.operation}` : "none";
    const formats = attachments.map((a) => a.format).join(",");
    const key = [
      program.label,
      formats,
      topology,
      this.colorWriteMask,
      blendSignature,
      vertexSignature,
      [...program.fragmentBindings.byBinding.keys()].map((b) => b).join("."),
      [...program.vertexBindings.byBinding.keys()].map((b) => b).join("."),
      // The layout signature also encodes which texture bindings are filtering.
      this.bindingSignature(program.fragmentBindings, values, GPUShaderStage.FRAGMENT),
      this.bindingSignature(program.vertexBindings, values, GPUShaderStage.VERTEX),
    ].join("~");

    if (program.pipelineKeys.has(key)) return { ...program.pipelineKeys.get(key), vertexBuffers, fragmentLayout, vertexLayout };

    const blend = blendState;
    const targets = attachments.map((attachment) => ({
      format: attachment.format,
      ...(blend && FLOAT_FORMATS.has(attachment.format) ? { blend } : FLOAT_FORMATS.has(attachment.format) ? {} : blend ? { blend } : {}),
      writeMask: this.colorWriteMask,
    }));

    const primitive = {
      topology,
      cullMode: "none",
      frontFace: "ccw",
      ...(topology === "triangle-strip" ? { stripIndexFormat: "uint32" } : {}),
    };

    const descriptor = {
      label: key,
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [fragmentLayout, vertexLayout] }),
      vertex: {
        module: program.vertexModule,
        entryPoint: "main",
        buffers: vertexBuffers.map((b) => ({
          arrayStride: b.stride ?? b.attributes.reduce((max, a) => {
            const bytes = Number(a.format.replace("float32x", "").replace("float32", "1")) * 4;
            return Math.max(max, a.offset + bytes);
          }, 0),
          stepMode: [...this.currentVAO.attribs.values()].find((a) => a.buffer === b.buffer)?.divisor ? "instance" : "vertex",
          attributes: b.attributes,
        })),
      },
      fragment: {
        module: program.fragmentModule,
        entryPoint: "main",
        targets,
      },
      primitive,
    };

    if (this.rehearsal) {
      this.rehearsal.pipelines.push(this.prepareRenderPipeline(program, key, descriptor, { fragmentLayout, vertexLayout }));
      return null;
    }

    const pipeline = this.createRenderPipelineTracked(descriptor, key);
    const built = { pipeline, fragmentLayout, vertexLayout };
    program.pipelineKeys.set(key, built);
    return { ...built, vertexBuffers, fragmentLayout, vertexLayout };
  }

  /** Compiles in the background. A failure is left for the draw that needs the pipeline, which reports it. */
  prepareRenderPipeline(program, key, descriptor, layouts) {
    const known = this.renderPipelinePromises.get(key);
    if (known) return known;
    if (typeof this.device.createRenderPipelineAsync !== "function") return Promise.resolve();
    const promise = this.device.createRenderPipelineAsync(descriptor).then((pipeline) => {
      if (!program.pipelineKeys.has(key)) program.pipelineKeys.set(key, { pipeline, ...layouts });
    }).catch(() => {}).finally(() => this.renderPipelinePromises.delete(key));
    this.renderPipelinePromises.set(key, promise);
    return promise;
  }

  samplerCacheKey(meta) {
    return `${meta.filter === this.LINEAR ? "l" : "n"}:${meta.mipmaps ? "m" : "0"}:${meta.wrapS}:${meta.wrapT}`;
  }

  createBindGroup(program, stage, bindings, layout, values) {
    const plan = this.getBindingPlan(bindings);
    const sorted = plan.sorted;
    let uniformSlot = null;
    for (const entry of sorted) {
      if (entry.kind !== "uniform") continue;
      const meta = stage === "vertex" ? program.spec.vertex.uniform : program.spec.fragment.uniform;
      if (!meta) throw new Error(`No uniform metadata for ${program.label}.${stage}`);
      uniformSlot = this.writeUniform(meta, values);
    }

    let key = `${stage}:${this.layoutKeys.get(layout) ?? "custom"}`;
    for (const entry of sorted) {
      if (entry.kind === "uniform") {
        key += `:${entry.binding}=u${uniformSlot ? uniformSlot.arena.id : 0}`;
      } else if (entry.kind === "texture2d" || entry.kind === "texturecube") {
        const texture = this.textureValue(values, entry);
        key += `:${entry.binding}=t${texture.id}`;
      } else if (entry.kind === "sampler") {
        const textureEntry = plan.samplerTextures.get(entry.binding);
        const texture = this.textureValue(values, textureEntry);
        key += `:${entry.binding}=s${this.samplerCacheKey(this.getMeta(texture))}`;
      }
    }

    program.bindGroups ??= new Map();
    let bindGroup = program.bindGroups.get(key);
    if (!bindGroup) {
      const entries = [];
      for (const entry of sorted) {
        if (entry.kind === "uniform") {
          entries.push({
            binding: entry.binding,
            resource: { buffer: uniformSlot.arena.buffer, offset: 0, size: uniformSlot.size },
          });
        } else if (entry.kind === "texture2d" || entry.kind === "texturecube") {
          const texture = this.textureValue(values, entry);
          entries.push({ binding: entry.binding, resource: this.getSampleView(texture) });
        } else if (entry.kind === "sampler") {
          const textureEntry = plan.samplerTextures.get(entry.binding);
          const texture = this.textureValue(values, textureEntry);
          entries.push({ binding: entry.binding, resource: this.getSampler(this.getMeta(texture)) });
        }
      }
      bindGroup = this.device.createBindGroup({ layout, entries });
      if (program.bindGroups.size > 64) program.bindGroups.clear();
      program.bindGroups.set(key, bindGroup);
    }

    return { bindGroup, dynamicOffsets: uniformSlot ? [uniformSlot.offset] : [] };
  }

  setPassBindGroup(pass, index, binding) {
    if (binding.dynamicOffsets?.length) pass.setBindGroup(index, binding.bindGroup, binding.dynamicOffsets);
    else pass.setBindGroup(index, binding.bindGroup);
  }

  getAttachments(framebuffer = this.currentDrawFramebuffer) {
    if (!framebuffer) {
      const texture = this.context.getCurrentTexture();
      return [{ view: texture.createView(), format: this.format, canvas: true }];
    }
    const attachments = [...framebuffer.attachments.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([attachment, { texture, level, face }]) => {
        const meta = this.getMeta(texture);
        return {
          allocation: attachment,
          view: this.getRenderView(texture, level, face),
          format: meta.format,
          width: meta.width >> level,
          height: meta.height >> level,
        };
      });
    if (attachments.length === 0) throw new Error("Drawing with an empty framebuffer");
    return attachments;
  }

  targetTextureList(framebuffer = this.currentDrawFramebuffer) {
    if (!framebuffer?.attachments?.size) return null;
    const entries = [...framebuffer.attachments.entries()].sort((a, b) => a[0] - b[0]);
    if (entries.some(([, attachment]) => attachment.level !== 0 || attachment.face !== 0)) return null;
    return entries.map(([, attachment]) => attachment.texture);
  }

  canFuseShape(mode, count, instanceCount, values) {
    if (!this.computeReady) return false;
    if (mode !== this.TRIANGLE_STRIP || count !== 4 || instanceCount <= 0) return false;
    if (!this.scissorRect) return false;
    const targets = this.targetTextureList();
    if (!targets || targets.length !== 1) return false;
    const meta = this.getMeta(targets[0]);
    if (meta.isCube || meta.levels !== 1 || (meta.format !== "rgba32float" && meta.format !== "rgba16float")) return false;
    if (!values.u_wetNow || !values.u_wetBefore || !values.u_firstTile || values.u_tilesAcross == null) return false;
    const across = Math.round(values.u_tilesAcross);
    return across > 0 && instanceCount % across === 0;
  }

  canFuseStep(pending, program, values, mode, count, instanceCount) {
    if (!this.computeReady || !pending) return false;
    if (mode !== this.TRIANGLE_STRIP || count !== 4 || instanceCount <= 0 || instanceCount !== pending.instanceCount) return false;
    if (!this.scissorRect || !pending.scissor) return false;
    const shapeTargets = pending.targets;
    const stepTargets = this.targetTextureList();
    if (!shapeTargets || !stepTargets || shapeTargets.length !== 1 || stepTargets.length !== 4) return false;
    const format = this.getMeta(shapeTargets[0]).format;
    if (format !== "rgba32float" && format !== "rgba16float") return false;
    const shapeMeta = this.getMeta(shapeTargets[0]);
    for (const texture of stepTargets) {
      const meta = this.getMeta(texture);
      if (meta.format !== format || meta.width !== shapeMeta.width || meta.height !== shapeMeta.height || meta.isCube || meta.levels !== 1) return false;
    }
    if (!values.u_firstTile || values.u_tilesAcross == null) return false;
    const across = Math.round(values.u_tilesAcross);
    return across > 0 && instanceCount % across === 0;
  }

  computeStepBindings(program, excluded) {
    const byBinding = new Map();
    const byName = new Map();
    for (const [binding, entry] of program.fragmentBindings.byBinding) {
      if (excluded.has(entry.name)) continue;
      byBinding.set(binding, entry);
      byName.set(entry.name, entry);
    }
    return { byBinding, byName };
  }

  getFusedComputeLayout(format) {
    const key = `fused-group2:${format}`;
    if (this.layouts.has(key)) return this.layouts.get(key);
    const entries = [];
    for (let binding = 0; binding < 5; binding += 1) {
      entries.push({ binding, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: "write-only", format } });
    }
    for (const binding of [5, 6]) {
      entries.push({ binding, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: "float", viewDimension: "2d" } });
    }
    entries.push({ binding: 7, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform", hasDynamicOffset: true, minBindingSize: 32 } });
    const layout = this.device.createBindGroupLayout({ label: key, entries });
    this.layouts.set(key, layout);
    this.layoutKeys.set(layout, key);
    return layout;
  }

  getSplitLayout(kind, format) {
    const key = `split-${kind}:${format}`;
    if (this.layouts.has(key)) return this.layouts.get(key);
    const entries = [];
    if (kind === "shape") {
      entries.push({ binding: 0, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: "write-only", format } });
      entries.push({ binding: 1, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: "float", viewDimension: "2d" } });
      entries.push({ binding: 2, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: "float", viewDimension: "2d" } });
      entries.push({ binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform", hasDynamicOffset: true, minBindingSize: 32 } });
    } else {
      for (let binding = 0; binding < 4; binding += 1) {
        entries.push({ binding, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: "write-only", format } });
      }
      entries.push({ binding: 4, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: "float", viewDimension: "2d" } });
      entries.push({ binding: 5, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: "float", viewDimension: "2d" } });
      entries.push({ binding: 6, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform", hasDynamicOffset: true, minBindingSize: 32 } });
    }
    const layout = this.device.createBindGroupLayout({ label: key, entries });
    this.layouts.set(key, layout);
    this.layoutKeys.set(layout, key);
    return layout;
  }

  getSplitPipeline(program, values, format, kind) {
    const bindings = program.fragmentBindings;
    const key = `${program.label}:${kind}:${format}`;
    if (this.splitPipelines.has(key)) return this.splitPipelines.get(key);
    if (this.failedComputePipelines.has(key) || this.splitPipelinePromises.has(key)) return null;

    const shaderKey = `${kind}:${format}`;
    let info = this.splitShaders.get(shaderKey);
    if (!info) {
      const code = kind === "shape"
        ? buildSplitShapeCompute(program.spec, format).code
        : buildSplitStepCompute(program.spec, format).code;
      info = { module: this.createShaderModuleTracked({ label: `split-${kind}:${format}`, code }) };
      this.splitShaders.set(shaderKey, info);
    }
    const group0Layout = this.getBindGroupLayout(program, "fragment", bindings, values, GPUShaderStage.COMPUTE);
    const group1Layout = this.getSplitLayout(kind, format);
    const descriptor = {
      label: key,
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [group0Layout, group1Layout] }),
      compute: { module: info.module, entryPoint: "main" },
    };
    this.splitPipelinePromises.add(key);
    const compiled = createPipelineChecked(this.device, descriptor, "compute").then((pipeline) => {
      this.splitPipelinePromises.delete(key);
      this.splitPipelines.set(key, { pipeline, group0Layout, group1Layout });
    }).catch((error) => {
      this.splitPipelinePromises.delete(key);
      this.failedComputePipelines.add(key);
      this.splitComputeReady = false;
      this.warn(`WebGPU split ${kind} compute pipeline failed; using render passes instead.`, error);
    });
    this.rehearsal?.pipelines.push(compiled);
    return null;
  }

  canSplitShape(mode, count, instanceCount, values) {
    if (!this.splitComputeReady) return false;
    if (mode !== this.TRIANGLE_STRIP || count !== 4 || instanceCount <= 0) return false;
    if (!this.scissorRect) return false;
    const targets = this.targetTextureList();
    if (!targets || targets.length !== 1) return false;
    const meta = this.getMeta(targets[0]);
    if (meta.isCube || meta.levels !== 1 || (meta.format !== "rgba32float" && meta.format !== "rgba16float")) return false;
    if (!values.u_wetNow || !values.u_wetBefore || !values.u_firstTile || values.u_tilesAcross == null) return false;
    const across = Math.round(values.u_tilesAcross);
    return across > 0 && instanceCount % across === 0;
  }

  canSplitStep(mode, count, instanceCount, values) {
    if (!this.splitComputeReady) return false;
    if (mode !== this.TRIANGLE_STRIP || count !== 4 || instanceCount <= 0) return false;
    if (!this.scissorRect) return false;
    const targets = this.targetTextureList();
    if (!targets || targets.length !== 4) return false;
    const format = this.getMeta(targets[0]).format;
    if (format !== "rgba32float" && format !== "rgba16float") return false;
    const first = this.getMeta(targets[0]);
    for (const texture of targets) {
      const meta = this.getMeta(texture);
      if (meta.format !== format || meta.isCube || meta.levels !== 1 || meta.width !== first.width || meta.height !== first.height) return false;
    }
    if (!values.u_wetNow || !values.u_wetBefore || !values.u_firstTile || values.u_tilesAcross == null) return false;
    const across = Math.round(values.u_tilesAcross);
    return across > 0 && instanceCount % across === 0;
  }

  splitParams(values, scissor, instanceCount) {
    if (!scissor) return null;
    const across = Math.round(values.u_tilesAcross);
    const up = Math.round(instanceCount / across);
    const first = values.u_firstTile;
    if (!first || across <= 0 || up <= 0) return null;
    const params = new Int32Array(8);
    params.set([
      Math.round(scissor[0]), Math.round(scissor[1]), Math.round(scissor[2]), Math.round(scissor[3]),
      Math.round(first[0]), Math.round(first[1]), across, up,
    ]);
    const packed = new Uint8Array(params.buffer);
    const slot = this.reserveUniform(packed.byteLength);
    this.device.queue.writeBuffer(slot.arena.buffer, slot.offset, packed);
    return { across, up, slot };
  }

  dispatchSplitShape(program, values, targets, scissor, instanceCount) {
    try {
      const params = this.splitParams(values, scissor, instanceCount);
      if (!params) return false;
      const format = this.getMeta(targets[0]).format;
      const built = this.getSplitPipeline(program, values, format, "shape");
      if (!built) return false;
      const group0 = this.createBindGroup(program, "fragment", program.fragmentBindings, built.group0Layout, values);
      const group1 = this.device.createBindGroup({
        layout: built.group1Layout,
        entries: [
          { binding: 0, resource: this.getStorageView(targets[0]) },
          { binding: 1, resource: this.getSampleView(values.u_wetNow) },
          { binding: 2, resource: this.getSampleView(values.u_wetBefore) },
          { binding: 3, resource: { buffer: params.slot.arena.buffer, offset: 0, size: params.slot.size } },
        ],
      });
      const encoder = this.ensureEncoder();
      const pass = this.beginComputePass(encoder);
      pass.setPipeline(built.pipeline);
      this.setPassBindGroup(pass, 0, group0);
      pass.setBindGroup(1, group1, [params.slot.offset]);
      pass.dispatchWorkgroups(params.across, params.up, 1);
      pass.end();
      return true;
    } catch (error) {
      console.warn("WebGPU split shape compute failed; using render pass instead.", error);
      this.splitComputeReady = false;
      return false;
    }
  }

  dispatchSplitStep(program, values, targets, scissor, instanceCount) {
    try {
      const params = this.splitParams(values, scissor, instanceCount);
      if (!params) return false;
      const format = this.getMeta(targets[0]).format;
      const built = this.getSplitPipeline(program, values, format, "step");
      if (!built) return false;
      const group0 = this.createBindGroup(program, "fragment", program.fragmentBindings, built.group0Layout, values);
      const group1 = this.device.createBindGroup({
        layout: built.group1Layout,
        entries: [
          { binding: 0, resource: this.getStorageView(targets[0]) },
          { binding: 1, resource: this.getStorageView(targets[1]) },
          { binding: 2, resource: this.getStorageView(targets[2]) },
          { binding: 3, resource: this.getStorageView(targets[3]) },
          { binding: 4, resource: this.getSampleView(values.u_wetNow) },
          { binding: 5, resource: this.getSampleView(values.u_wetBefore) },
          { binding: 6, resource: { buffer: params.slot.arena.buffer, offset: 0, size: params.slot.size } },
        ],
      });
      const encoder = this.ensureEncoder();
      const pass = this.beginComputePass(encoder);
      pass.setPipeline(built.pipeline);
      this.setPassBindGroup(pass, 0, group0);
      pass.setBindGroup(1, group1, [params.slot.offset]);
      pass.dispatchWorkgroups(params.across, params.up, 1);
      pass.end();
      return true;
    } catch (error) {
      console.warn("WebGPU split step compute failed; using render pass instead.", error);
      this.splitComputeReady = false;
      return false;
    }
  }

  getFusedPipeline(shapeProgram, shapeValues, stepProgram, stepValues, format) {
    const excluded = this.fusedShapeExcluded ?? (this.fusedShapeExcluded = buildFusedCompute(shapeProgram.spec, stepProgram.spec, format).stepExcluded);
    let stepBindings = this.stepBindingCache.get(stepProgram);
    if (!stepBindings) {
      stepBindings = this.computeStepBindings(stepProgram, excluded);
      this.stepBindingCache.set(stepProgram, stepBindings);
    }
    const key = `${shapeProgram.label}:${stepProgram.label}:${format}`;
    let shapeResults = this.fusedPipelineResults.get(shapeProgram);
    if (shapeResults) {
      const stepResults = shapeResults.get(stepProgram);
      if (stepResults?.has(format)) return stepResults.get(format);
    }
    if (this.computePipelines.has(key)) return this.computePipelines.get(key);
    if (this.failedComputePipelines.has(key) || this.fusedPipelinePromises.has(key)) return null;

    let shaderInfo = this.computeShaders.get(format);
    if (!shaderInfo) {
      const built = buildFusedCompute(shapeProgram.spec, stepProgram.spec, format);
      const module = this.createShaderModuleTracked({ label: `fused-shape-step:${format}`, code: built.code });
      shaderInfo = { module, built };
      this.computeShaders.set(format, shaderInfo);
    }

    const shapeLayout = this.getBindGroupLayout(shapeProgram, "fragment", shapeProgram.fragmentBindings, shapeValues, GPUShaderStage.COMPUTE);
    const stepLayout = this.getBindGroupLayout(stepProgram, "fragment", stepBindings, stepValues, GPUShaderStage.COMPUTE);
    const computeLayout = this.getFusedComputeLayout(format);
    const descriptor = {
      label: key,
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [shapeLayout, stepLayout, computeLayout] }),
      compute: { module: shaderInfo.module, entryPoint: "main" },
    };
    this.fusedPipelinePromises.add(key);
    const compiled = createPipelineChecked(this.device, descriptor, "compute").then((pipeline) => {
      this.fusedPipelinePromises.delete(key);
      const result = { pipeline, shapeLayout, stepLayout, computeLayout, stepBindings, excluded: shaderInfo.built.stepExcluded };
      this.computePipelines.set(key, result);
      let shapeMap = this.fusedPipelineResults.get(shapeProgram);
      if (!shapeMap) { shapeMap = new Map(); this.fusedPipelineResults.set(shapeProgram, shapeMap); }
      let stepMap = shapeMap.get(stepProgram);
      if (!stepMap) { stepMap = new Map(); shapeMap.set(stepProgram, stepMap); }
      stepMap.set(format, result);
    }).catch((error) => {
      this.fusedPipelinePromises.delete(key);
      this.failedComputePipelines.add(key);
      this.computeReady = false;
      this.warn("WebGPU fused compute pipeline failed; using render passes instead.", error);
    });
    this.rehearsal?.pipelines.push(compiled);
    return null;
  }

  dispatchFusedCompute(pending, stepProgram, stepValues, stepTargets, stepScissor, instanceCount) {
    try {
      const shapeProgram = pending.program;
      const shapeValues = pending.values;
      const shapeTargets = pending.targets;
      const format = this.getMeta(shapeTargets[0]).format;
      const across = Math.round(stepValues.u_tilesAcross);
      const up = Math.round(instanceCount / across);
      const first = stepValues.u_firstTile ?? shapeValues.u_firstTile;
      const bounds = stepScissor ?? pending.scissor;
      if (!first || !bounds || across <= 0 || up <= 0) return false;

      const fused = this.getFusedPipeline(shapeProgram, shapeValues, stepProgram, stepValues, format);
      if (!fused) return false;
      const shapeGroup = this.createBindGroup(shapeProgram, "fragment", shapeProgram.fragmentBindings, fused.shapeLayout, shapeValues);
      const stepGroup = this.createBindGroup(stepProgram, "fragment", fused.stepBindings, fused.stepLayout, stepValues);

      this.paramsScratch.set([
        Math.round(bounds[0]), Math.round(bounds[1]), Math.round(bounds[2]), Math.round(bounds[3]),
        Math.round(first[0]), Math.round(first[1]), across, up,
      ]);
      const paramsSlot = this.reserveUniform(this.paramsBytes.byteLength);
      this.device.queue.writeBuffer(paramsSlot.arena.buffer, paramsSlot.offset, this.paramsBytes);

      const wetNow = shapeValues.u_wetNow ?? stepValues.u_wetNow;
      const wetBefore = shapeValues.u_wetBefore ?? stepValues.u_wetBefore;
      const entries = [
        { binding: 0, resource: this.getStorageView(shapeTargets[0]) },
        ...[0, 1, 2, 3].map((index) => ({ binding: index + 1, resource: this.getStorageView(stepTargets[index]) })),
        { binding: 5, resource: this.getSampleView(wetNow) },
        { binding: 6, resource: this.getSampleView(wetBefore) },
        { binding: 7, resource: { buffer: paramsSlot.arena.buffer, offset: 0, size: paramsSlot.size } },
      ];
      const computeGroup = this.device.createBindGroup({ layout: fused.computeLayout, entries });

      const encoder = this.ensureEncoder();
      const pass = this.beginComputePass(encoder);
      pass.setPipeline(fused.pipeline);
      this.setPassBindGroup(pass, 0, shapeGroup);
      this.setPassBindGroup(pass, 1, stepGroup);
      pass.setBindGroup(2, computeGroup, [paramsSlot.offset]);
      pass.dispatchWorkgroups(across, up, 1);
      pass.end();
      return true;
    } catch (error) {
      console.warn("WebGPU fused compute failed; using render passes instead.", error);
      this.computeReady = false;
      return false;
    }
  }

  flushPendingShape() {
    if (!this.pendingShape) return;
    const pending = this.pendingShape;
    this.pendingShape = null;
    const savedFramebuffer = this.currentDrawFramebuffer;
    const savedProgram = this.currentProgram;
    const savedValues = pending.program.pendingUniforms;
    try {
      this.currentDrawFramebuffer = pending.framebuffer;
      this.currentProgram = pending.program;
      pending.program.pendingUniforms = pending.values;
      this.renderDrawNow(pending.program, pending.mode, pending.first, pending.count, pending.instanceCount);
    } finally {
      this.currentDrawFramebuffer = savedFramebuffer;
      this.currentProgram = savedProgram;
      pending.program.pendingUniforms = savedValues;
    }
  }

  beginBatch() {
    if (!this.isWebGpu) return;
    this.copyBatchDepth += 1;
  }

  endBatch() {
    if (!this.isWebGpu) return;
    this.copyBatchDepth = Math.max(0, this.copyBatchDepth - 1);
    if (this.copyBatchDepth === 0) this.flushBatch();
  }

  flushBatch() {
    if (!this.batchEncoder) return;
    const encoder = this.batchEncoder;
    this.batchEncoder = null;
    const measureWithQueue = !this.timestampSupported && this.queueTimingSupported && this.wallTimingFrame;
    if (measureWithQueue) this.wallTimingFrame = false;
    const submitStart = measureWithQueue ? performance.now() : 0;
    this.device.queue.submit([encoder.finish()]);
    if (measureWithQueue) {
      this.device.queue.onSubmittedWorkDone().then(() => {
        const milliseconds = performance.now() - submitStart;
        if (Number.isFinite(milliseconds) && milliseconds >= 0 && milliseconds < 500) {
          this.latestGpuMilliseconds = milliseconds;
        }
      }).catch(() => {});
    }
    this.bufferEpoch += 1;
    if (this.uniformArena) this.uniformArena.cursor = 0;
    if (this.pendingTimestampMaps?.length) {
      const pending = this.pendingTimestampMaps;
      this.pendingTimestampMaps = [];
      for (const slot of pending) {
        slot.readBuffer.mapAsync(GPUMapMode.READ).then(() => {
          const data = new BigUint64Array(slot.readBuffer.getMappedRange().slice(0));
          slot.readBuffer.unmap();
          const milliseconds = Number(data[1] - data[0]) / 1e6;
          if (Number.isFinite(milliseconds) && milliseconds >= 0 && milliseconds < 500) {
            this.latestGpuMilliseconds = milliseconds;
          }
          slot.pending = false;
        }).catch(() => {
          slot.pending = false;
        });
      }
    }
  }

  flushCopyBatch() {
    this.flushBatch();
  }

  /** Copies a same-format sub-rectangle between GPU textures without a shader pass. Returns false if it cannot. */
  copySubrectTextures(sources, target, offsetX, offsetY, viewport) {
    if (!target?.textures) return false;
    const dx = Math.round(viewport[0]);
    const dy = Math.round(viewport[1]);
    const width = Math.round(viewport[2]);
    const height = Math.round(viewport[3]);
    if (width <= 0 || height <= 0) return true;
    const sx = dx + Math.round(offsetX);
    const sy = dy + Math.round(offsetY);
    const sourceArray = Array.isArray(sources) ? sources : [sources];
    let encoder = null;

    for (let index = 0; index < target.textures.length; index += 1) {
      const destination = target.textures[index];
      const source = sourceArray[index] ?? sourceArray[0];
      const srcMeta = this.getMeta(source);
      const dstMeta = this.getMeta(destination);
      if (srcMeta.format !== dstMeta.format || srcMeta.isCube || dstMeta.isCube || !srcMeta.raw || !dstMeta.raw) {
        return false;
      }
      if (sx < 0 || sy < 0 || dx < 0 || dy < 0 || sx + width > srcMeta.width || sy + height > srcMeta.height || dx + width > dstMeta.width || dy + height > dstMeta.height) {
        return false;
      }
      if (!encoder) encoder = this.ensureEncoder();
      encoder.copyTextureToTexture(
        { texture: srcMeta.raw, origin: [sx, sy, 0], mipLevel: 0 },
        { texture: dstMeta.raw, origin: [dx, dy, 0], mipLevel: 0 },
        [width, height, 1],
      );
    }

    return true;
  }

  drawArrays(mode, first, count) {
    this.drawArraysInstanced(mode, first, count, 1);
  }

  drawArraysInstanced(mode, first, count, instanceCount) {
    const program = this.currentProgram;
    if (!program) throw new Error("No program bound");
    if (!count || !instanceCount) return;
    const values = program.pendingUniforms ?? {};

    if (program.label === "shape") {
      if (this.computeReady && this.canFuseShape(mode, count, instanceCount, values)) {
        if (this.pendingShape) this.flushPendingShape();
        this.pendingShape = {
          program,
          values: { ...values },
          framebuffer: this.currentDrawFramebuffer,
          targets: this.targetTextureList(),
          scissor: this.scissorRect ? [...this.scissorRect] : null,
          mode,
          first,
          count,
          instanceCount,
        };
        return;
      }
      if (this.pendingShape) this.flushPendingShape();
      // Split passes are for devices without the fused one; compiling them while that is on its way would only delay it.
      if (!this.computeReady && this.canSplitShape(mode, count, instanceCount, values)) {
        if (this.dispatchSplitShape(program, values, this.targetTextureList(), this.scissorRect ? [...this.scissorRect] : null, instanceCount) || this.rehearsal) {
          return;
        }
      }
    }

    if (program.label === "step") {
      if (this.pendingShape) {
        const pending = this.pendingShape;
        if (this.canFuseStep(pending, program, values, mode, count, instanceCount)) {
          this.pendingShape = null;
          if (this.dispatchFusedCompute(pending, program, values, this.targetTextureList(), this.scissorRect ? [...this.scissorRect] : null, instanceCount)) {
            return;
          }
          // The render passes only stand in for the compute pass, so they need no rehearsal.
          if (this.rehearsal) return;
          this.pendingShape = pending;
        }
        this.flushPendingShape();
      }
      if (!this.computeReady && this.canSplitStep(mode, count, instanceCount, values)) {
        if (this.dispatchSplitStep(program, values, this.targetTextureList(), this.scissorRect ? [...this.scissorRect] : null, instanceCount) || this.rehearsal) {
          return;
        }
      }
    }

    if (this.pendingShape) this.flushPendingShape();
    this.renderDrawNow(program, mode, first, count, instanceCount);
  }

  renderDrawNow(program, mode, first, count, instanceCount) {
    const values = program.pendingUniforms ?? {};
    const attachments = this.getAttachments();
    const topology = mode === this.TRIANGLE_STRIP ? "triangle-strip" : "triangle-list";
    const built = this.getPipeline(program, attachments, topology);
    if (this.rehearsal) return;

    const fragmentGroup = program.fragmentBindings.byBinding.size > 0
      ? this.createBindGroup(program, "fragment", program.fragmentBindings, built.fragmentLayout, values)
      : { bindGroup: this.getEmptyBindGroup(0), dynamicOffsets: [] };
    const vertexGroup = program.vertexBindings.byBinding.size > 0
      ? this.createBindGroup(program, "vertex", program.vertexBindings, built.vertexLayout, values)
      : { bindGroup: this.getEmptyBindGroup(1), dynamicOffsets: [] };

    const encoder = this.ensureEncoder();
    const colorAttachments = attachments.map((attachment) => ({
      view: attachment.view,
      loadOp: "load",
      storeOp: "store",
    }));
    const pass = this.beginRenderPass(encoder, { colorAttachments });

    const viewport = this.viewportRect ?? [0, 0, attachments[0].width, attachments[0].height];
    pass.setViewport(viewport[0], viewport[1], viewport[2], viewport[3], 0, 1);
    if (this.enabled.has(this.SCISSOR_TEST) && this.scissorRect) {
      pass.setScissorRect(this.scissorRect[0], this.scissorRect[1], Math.max(1, this.scissorRect[2]), Math.max(1, this.scissorRect[3]));
    }

    pass.setPipeline(built.pipeline);
    this.setPassBindGroup(pass, 0, fragmentGroup);
    this.setPassBindGroup(pass, 1, vertexGroup);

    for (const buffer of built.vertexBuffers) {
      const active = buffer.buffer.active;
      if (!active) throw new Error("Vertex buffer has no data");
      pass.setVertexBuffer(buffer.slot, active.raw);
    }

    pass.draw(count, instanceCount, first, 0);
    pass.end();
  }

  getClearPipeline(formats) {
    const key = `clear:${formats.join(",")}`;
    if (this.helpers?.clear.has(key)) return this.helpers.clear.get(key);
    if (!this.helpers) this.helpers = { clear: new Map(), mip: new Map(), blit: new Map() };
    const module = this.createShaderModuleTracked({ label: `clear:${formats.join(",")}`, code: clearWGSL(formats.length) });
    const layout = this.device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "uniform", minBindingSize: 16 } }],
    });
    const pipeline = this.createRenderPipelineTracked({
      label: key,
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint: "fs", targets: formats.map((format) => ({ format })) },
      primitive: { topology: "triangle-list" },
    }, key);
    const result = { pipeline, layout, key };
    this.helpers.clear.set(key, result);
    return result;
  }

  /** Clears each attachment of a target to its own colour. */
  clearTargetColors(target, colors) {
    const attachments = this.getAttachments(target.framebuffer);
    const encoder = this.ensureEncoder();
    const pass = this.beginRenderPass(encoder, {
      colorAttachments: attachments.map((attachment, index) => {
        const color = colors[index] ?? [0, 0, 0, 0];
        return {
          view: attachment.view,
          loadOp: "clear",
          storeOp: "store",
          clearValue: { r: color[0], g: color[1], b: color[2], a: color[3] },
        };
      }),
    });
    pass.end();
  }

  clear(mask) {
    if (!(mask & this.COLOR_BUFFER_BIT)) return;
    const attachments = this.getAttachments();
    const encoder = this.ensureEncoder();

    if (!this.enabled.has(this.SCISSOR_TEST)) {
      const pass = this.beginRenderPass(encoder, {
        colorAttachments: attachments.map((attachment) => ({
          view: attachment.view,
          loadOp: "clear",
          storeOp: "store",
          clearValue: {
            r: this.clearColorValue[0],
            g: this.clearColorValue[1],
            b: this.clearColorValue[2],
            a: this.clearColorValue[3],
          },
        })),
      });
      pass.end();
      return;
    }

    const formats = attachments.map((attachment) => attachment.format);
    const { pipeline, layout, key } = this.getClearPipeline(formats);
    const colorKey = `${key}:${this.clearColorValue.join(",")}`;
    this.batchClearGroups ??= new Map();
    let bindGroup = this.batchClearGroups.get(colorKey);
    if (!bindGroup) {
      const buffer = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.device.queue.writeBuffer(buffer, 0, new Float32Array(this.clearColorValue));
      bindGroup = this.device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer } }] });
      this.batchClearGroups.set(colorKey, bindGroup);
    }

    const pass = this.beginRenderPass(encoder, {
      colorAttachments: attachments.map((attachment) => ({ view: attachment.view, loadOp: "load", storeOp: "store" })),
    });
    if (this.scissorRect) pass.setScissorRect(this.scissorRect[0], this.scissorRect[1], Math.max(1, this.scissorRect[2]), Math.max(1, this.scissorRect[3]));
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(3, 1, 0, 0);
    pass.end();
  }

  generateMipmap(target, dirty = null) {
    const meta = this.getMeta(target === this.TEXTURE_CUBE_MAP ? this.boundCube : this.bound2D);
    if (!meta.raw || meta.levels <= 1) return;
    if (!this.helpers) this.helpers = { clear: new Map(), mip: new Map(), blit: new Map() };

    const plan = mipmapDirtyPlan(meta.width, meta.height, meta.levels, dirty, meta.mipsInitialized, meta.isCube);
    if (!plan) return;
    const fullMips = plan.full;
    const levelRects = new Map(plan.levelRects.map((rect) => [rect.level, rect]));

    const key = `mip:${meta.format}`;
    if (!this.mipLayout) {
      this.mipLayout = this.device.createBindGroupLayout({
        entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float", viewDimension: "2d" } }],
      });
    }
    if (!this.helpers.mip.has(key)) {
      const module = this.createShaderModuleTracked({ label: key, code: MIP_WGSL });
      const pipeline = this.createRenderPipelineTracked({
        label: key,
        layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.mipLayout] }),
        vertex: { module, entryPoint: "vs" },
        fragment: { module, entryPoint: "fs", targets: [{ format: meta.format }] },
        primitive: { topology: "triangle-list" },
      }, key);
      this.helpers.mip.set(key, { pipeline, layout: this.mipLayout });
    }

    const { pipeline, layout } = this.helpers.mip.get(key);
    const encoder = this.ensureEncoder();
    const faces = meta.isCube ? 6 : 1;
    let levelRect = null;

    for (let level = 1; level < meta.levels; level += 1) {
      if (!fullMips) {
        levelRect = levelRects.get(level);
        if (!levelRect) break;
      }
      for (let face = 0; face < faces; face += 1) {
        const groupKey = `${level}:${face}`;
        let bindGroup = meta.mipGroups.get(groupKey);
        if (!bindGroup) {
          const sourceView = this.getMipSourceView(meta, level - 1, face);
          bindGroup = this.device.createBindGroup({ layout, entries: [{ binding: 0, resource: sourceView }] });
          meta.mipGroups.set(groupKey, bindGroup);
        }
        const targetView = this.getMipTargetView(meta, level, face);
        const pass = this.beginRenderPass(encoder, {
          colorAttachments: [{
            view: targetView,
            loadOp: fullMips ? "clear" : "load",
            storeOp: "store",
            ...(fullMips ? { clearValue: { r: 0, g: 0, b: 0, a: 0 } } : {}),
          }],
        });
        if (!fullMips) pass.setScissorRect(levelRect.x, levelRect.y, levelRect.width, levelRect.height);
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bindGroup);
        pass.draw(3, 1, 0, 0);
        pass.end();
      }
    }

    meta.mipsInitialized = true;
  }

  getMipSourceView(meta, level, face) {
    const key = `mipsrc:${level}:${face}`;
    if (!meta.views.has(key)) {
      const view = meta.isCube
        ? meta.raw.createView({ dimension: "2d", baseMipLevel: level, mipLevelCount: 1, baseArrayLayer: face, arrayLayerCount: 1 })
        : meta.raw.createView({ dimension: "2d", baseMipLevel: level, mipLevelCount: 1 });
      meta.views.set(key, view);
    }
    return meta.views.get(key);
  }

  getMipTargetView(meta, level, face) {
    const key = `miptgt:${level}:${face}`;
    if (!meta.views.has(key)) {
      const view = meta.isCube
        ? meta.raw.createView({ dimension: "2d", baseMipLevel: level, mipLevelCount: 1, baseArrayLayer: face, arrayLayerCount: 1 })
        : meta.raw.createView({ dimension: "2d", baseMipLevel: level, mipLevelCount: 1 });
      meta.views.set(key, view);
    }
    return meta.views.get(key);
  }

  blitFramebuffer(srcX0, srcY0, srcX1, srcY1, dstX0, dstY0, dstX1, dstY1) {
    const srcFb = this.currentReadFramebuffer;
    const dstFb = this.currentDrawFramebuffer;
    if (!srcFb) throw new Error("blitFramebuffer with no read framebuffer");
    const srcAttachment = [...srcFb.attachments.entries()].sort((a, b) => a[0] - b[0])[0]?.[1];
    if (!srcAttachment) throw new Error("blitFramebuffer with no source attachment");
    const sourceMeta = this.getMeta(srcAttachment.texture);
    const sourceView = this.getRenderView(srcAttachment.texture, srcAttachment.level, srcAttachment.face);
    const destinationView = dstFb
      ? this.getAttachments(dstFb)[0].view
      : this.context.getCurrentTexture().createView();
    const destinationFormat = dstFb ? this.getAttachments(dstFb)[0].format : this.format;

    if (!this.helpers) this.helpers = { clear: new Map(), mip: new Map(), blit: new Map() };
    const key = `blit:${sourceMeta.format}:${destinationFormat}`;
    if (!this.helpers.blit.has(key)) {
      const module = this.createShaderModuleTracked({ label: key, code: BLIT_WGSL });
      const layout = this.device.createBindGroupLayout({
        entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: sourceMeta.format === "rgba32float" ? "unfilterable-float" : "float", viewDimension: "2d" } }],
      });
      const pipeline = this.createRenderPipelineTracked({
        label: key,
        layout: this.device.createPipelineLayout({ bindGroupLayouts: [layout] }),
        vertex: { module, entryPoint: "vs" },
        fragment: { module, entryPoint: "fs", targets: [{ format: destinationFormat }] },
        primitive: { topology: "triangle-list" },
      }, key);
      this.helpers.blit.set(key, { pipeline, layout });
    }

    const { pipeline, layout } = this.helpers.blit.get(key);
    const bindGroup = this.device.createBindGroup({ layout, entries: [{ binding: 0, resource: sourceView }] });
    const encoder = this.ensureEncoder();
    const pass = this.beginRenderPass(encoder, {
      colorAttachments: [{ view: destinationView, loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 1 } }],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(3, 1, 0, 0);
    pass.end();
  }

  getExtension(name) {
    if (name === "EXT_color_buffer_float") {
      return (this.device.limits.maxColorAttachmentBytesPerSample ?? 32) >= 64 ? {} : null;
    }
    if (name === "EXT_color_buffer_half_float") return {};
    return null;
  }

  getParameter() {
    return "WebGPU";
  }

  readTexturesAsync(requests) {
    return readTextures(this, requests);
  }

  flush() {}
}

function halfToFloat(half) {
  const sign = half & 0x8000 ? -1 : 1;
  const exponent = (half >> 10) & 0x1f;
  const fraction = half & 0x3ff;

  if (exponent === 0) return sign * fraction * 2 ** -24;
  if (exponent === 31) return fraction ? NaN : sign * Infinity;
  return sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
}

const READ_FORMATS = {
  rgba32float: { bytes: 16 },
  rgba16float: { bytes: 8 },
  rg32float: { bytes: 8 },
  rg16float: { bytes: 4 },
  r32float: { bytes: 4 },
  r16float: { bytes: 2 },
  rgba8unorm: { bytes: 4 },
};

/**
 * Reads whole rectangles of textures back as RGBA floats, like WebGL's readPixels with RGBA/FLOAT.
 * Every copy is submitted in one batch before any of them is awaited, so later frames cannot change
 * what is being read. Used by model readouts, snapshots and picture export.
 */
export async function readTextures(gl, requests) {
  if (requests.length === 0) return [];

  gl.flushBatch?.();
  const device = gl.device;
  const plans = requests.map(({ texture, x = 0, y = 0, width, height }) => {
    const meta = gl.getMeta(texture);
    const info = READ_FORMATS[meta.format];
    if (!info) throw new Error(`Cannot read ${meta.format} back`);
    const stride = Math.ceil((width * info.bytes) / 256) * 256;
    const buffer = device.createBuffer({ size: Math.max(256, stride * height), usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    return { meta, format: meta.format, x, y, width, height, stride, buffer };
  });
  const encoder = device.createCommandEncoder();

  for (const plan of plans) {
    encoder.copyTextureToBuffer(
      { texture: plan.meta.raw, origin: [plan.x, plan.y, 0] },
      { buffer: plan.buffer, bytesPerRow: plan.stride, rowsPerImage: plan.height },
      [plan.width, plan.height, 1],
    );
  }
  device.queue.submit([encoder.finish()]);

  try {
    await Promise.all(plans.map((plan) => plan.buffer.mapAsync(GPUMapMode.READ)));

    return plans.map((plan) => {
      const raw = new Uint8Array(plan.buffer.getMappedRange());
      const pixels = new Float32Array(plan.width * plan.height * 4);
      const { format, stride, width, height } = plan;

      for (let row = 0; row < height; row += 1) {
        const start = row * stride;
        const out = row * width * 4;

        if (format === "rgba32float") {
          pixels.set(new Float32Array(raw.buffer, raw.byteOffset + start, width * 4), out);
        } else if (format === "rgba16float") {
          const view = new Uint16Array(raw.buffer, raw.byteOffset + start, width * 4);
          for (let index = 0; index < width * 4; index += 1) pixels[out + index] = halfToFloat(view[index]);
        } else if (format === "rg32float") {
          const view = new Float32Array(raw.buffer, raw.byteOffset + start, width * 2);
          for (let index = 0; index < width; index += 1) {
            const at = out + index * 4;
            pixels[at] = view[index * 2];
            pixels[at + 1] = view[index * 2 + 1];
            pixels[at + 2] = 0;
            pixels[at + 3] = 1;
          }
        } else if (format === "rg16float") {
          const view = new Uint16Array(raw.buffer, raw.byteOffset + start, width * 2);
          for (let index = 0; index < width; index += 1) {
            const at = out + index * 4;
            pixels[at] = halfToFloat(view[index * 2]);
            pixels[at + 1] = halfToFloat(view[index * 2 + 1]);
            pixels[at + 2] = 0;
            pixels[at + 3] = 1;
          }
        } else if (format === "r32float") {
          const view = new Float32Array(raw.buffer, raw.byteOffset + start, width);
          for (let index = 0; index < width; index += 1) {
            const at = out + index * 4;
            pixels[at] = view[index];
            pixels[at + 1] = 0;
            pixels[at + 2] = 0;
            pixels[at + 3] = 1;
          }
        } else if (format === "r16float") {
          const view = new Uint16Array(raw.buffer, raw.byteOffset + start, width);
          for (let index = 0; index < width; index += 1) {
            const at = out + index * 4;
            pixels[at] = halfToFloat(view[index]);
            pixels[at + 1] = 0;
            pixels[at + 2] = 0;
            pixels[at + 3] = 1;
          }
        } else {
          const view = new Uint8Array(raw.buffer, raw.byteOffset + start, width * 4);
          for (let index = 0; index < width * 4; index += 1) pixels[out + index] = view[index] / 255;
        }
      }

      return pixels;
    });
  } finally {
    for (const plan of plans) {
      try {
        plan.buffer.unmap();
      } catch {
        // A failed map may already have released the range.
      }
      plan.buffer.destroy();
    }
  }
}

export async function createWebGpuContext(canvas, options = {}) {
  if (typeof navigator === "undefined" || !navigator.gpu) {
    console.warn("WebGPU is unavailable here. It requires a secure context (https:// or http://localhost).");
    return null;
  }

  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) return null;
  if (!usableWebGpuAdapter(adapter)) {
    console.warn("WebGPU only offered a software adapter; keeping WebGL2.");
    return null;
  }

  // RGBA32F x4 needs 64 bytes per sample; the default is 32.
  const colorBytes = Math.min(adapter.limits.maxColorAttachmentBytesPerSample ?? 32, 128);
  const limits = {
    maxColorAttachmentBytesPerSample: colorBytes,
  };
  if ((adapter.limits.maxTextureDimension2D ?? 8192) > 8192) {
    limits.maxTextureDimension2D = Math.min(adapter.limits.maxTextureDimension2D, 16384);
  }
  if ((adapter.limits.maxSampledTexturesPerShaderStage ?? 16) > 16) {
    limits.maxSampledTexturesPerShaderStage = Math.min(adapter.limits.maxSampledTexturesPerShaderStage, 32);
  }
  if ((adapter.limits.maxSamplersPerShaderStage ?? 16) > 16) {
    limits.maxSamplersPerShaderStage = Math.min(adapter.limits.maxSamplersPerShaderStage, 32);
  }
  if ((adapter.limits.maxStorageTexturesPerShaderStage ?? 4) >= 5) {
    limits.maxStorageTexturesPerShaderStage = Math.min(adapter.limits.maxStorageTexturesPerShaderStage, 8);
  }

  const requiredFeatures = [];
  if (adapter.features.has("float32-filterable")) requiredFeatures.push("float32-filterable");
  if (adapter.features.has("timestamp-query") &&
      typeof GPUCommandEncoder !== "undefined" &&
      typeof GPUCommandEncoder.prototype?.resolveQuerySet === "function") {
    requiredFeatures.push("timestamp-query");
  }

  let device;
  try {
    device = await adapter.requestDevice({ requiredLimits: limits, requiredFeatures });
  } catch (error) {
    console.warn("WebGPU device request with preferred limits failed", error);
    device = await adapter.requestDevice({ requiredLimits: { maxColorAttachmentBytesPerSample: colorBytes } });
  }

  const context = canvas.getContext("webgpu");
  if (!context) return null;
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: "premultiplied" });
  return new WebGpuContext(device, adapter, canvas, context, format, options);
}
