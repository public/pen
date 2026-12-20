import { FULLSCREEN_VERTEX, createProgram, createTarget, createTexture, deleteTarget, setUniforms } from "../simulation/gl.js";
import { readTextures } from "../webgpu/context.js";
import { FILM_UNIT_MM } from "../simulation/ink-properties.js";
import { INK_FLOW, MATCHED_CELL, WETTED_SHARE } from "../simulation/ink-simulation.js";
import { GRID_VERTEX } from "../simulation/wet-tiles.js";

const MICRONS = FILM_UNIT_MM * 1000;

/** Dark to light whatever your colour vision: the cividis scale, at even steps. */
export const SCALE_COLORS = ["#00224e", "#434e6c", "#7d7c78", "#bcaf6f", "#fee838"];
export const FILM_STATES = [
  { name: "Holds on", color: SCALE_COLORS[0] },
  { name: "Weak spot", color: SCALE_COLORS[2] },
  { name: "Let go", color: SCALE_COLORS[4] },
];

const ARROW_SPACING_PX = 26;
const STRETCH = 2;
/** Paper is so flat that its true normals would all look alike. */
export const NORMALS_STEEPER = 4;

/** The usual colours of a normal map: more red facing right, more green facing up. Takes the slope that way. */
const NORMAL_COLOR = `
vec3 normalColor(vec2 tilt) {
  return normalize(vec3(tilt * ${NORMALS_STEEPER.toFixed(1)}, 1.0)) * 0.5 + 0.5;
}`;

/**
 * What the overlay can show. `measure` is GLSL that gives a value for one ink cell, and `shown` whether the cell has one.
 *
 *   amount    one number, from `from` to `to`. `stretched` gives more of the scale to small amounts, as thin ink matters as much as thick
 *   flow      how fast and which way liquid moves, in mm per second
 *   normals   which way the surface faces, as the renderer lights it, so for each pixel and not each cell
 *   state     a place in FILM_STATES, counted from 1
 */
export const OVERLAY_GROUPS = [
  {
    label: "Wet ink",
    views: [
      { id: "film", label: "Wet ink on top", kind: "amount", measure: `water.x * ${MICRONS.toFixed(1)}`, shown: "water.x > WET", from: 0, to: 60, stretched: true, unit: "µm" },
      { id: "soaked", label: "Damp inside the paper", kind: "amount", measure: "water.y * 100.0", shown: "water.y > DAMP", from: 0, to: 80, stretched: true, unit: "%" },
      { id: "film-flow", label: "Where ink runs on top", kind: "flow", measure: "measureFilmFlow()", shown: "water.x > WET", from: 0, to: 1, stretched: true, unit: "mm/s" },
      { id: "soaked-flow", label: "Where ink runs inside", kind: "flow", measure: "measureSoakedFlow()", shown: "water.y > DAMP", from: 0, to: 1, stretched: true, unit: "mm/s" },
      { id: "state", label: "Holding on or letting go", kind: "state", measure: "shapes.a >= 1.0 ? 3.0 : shapes.a < 0.0 ? 2.0 : 1.0", shown: "water.x > WET" },
    ],
  },
  {
    label: "Dye",
    views: [
      { id: "floating-dye", label: "Dye afloat in wet ink", kind: "amount", measure: "total(suspended.rgb) * water.z", shown: "value > 0.002", from: 0, to: 2, stretched: true, unit: "" },
      { id: "soaked-dye", label: "Dye loose in the paper", kind: "amount", measure: "total(mobile.rgb) * water.z", shown: "value > 0.002", from: 0, to: 2, stretched: true, unit: "" },
      { id: "fixed-dye", label: "Dye that has settled", kind: "amount", measure: "total(fixedDye.rgb) * water.z", shown: "value > 0.002", from: 0, to: 2, stretched: true, unit: "" },
    ],
  },
  {
    label: "Paper",
    views: [
      { id: "height", label: "Bumps that steer ink", kind: "amount", measure: "paper.r", shown: "true", from: 0.2, to: 0.8, unit: "" },
      { id: "openness", label: "How easily ink passes", kind: "amount", measure: "paper.g", shown: "true", from: 0.4, to: 1.6, unit: "" },
      { id: "resistance", label: "How damp before ink passes", kind: "amount", measure: "paper.b * 100.0", shown: "true", from: 10, to: 40, unit: "%" },
      { id: "dents", label: "Dents from the nib", kind: "amount", measure: "dents.r * 100.0", shown: "dents.r > 0.001", from: 0, to: 60, stretched: true, unit: "%" },
      { id: "bends", label: "How far the sheet is bent", kind: "amount", measure: `bentAt(ivec2(gl_FragCoord.xy)).x * ${MICRONS.toFixed(1)}`, shown: "u_isBent && value > 1.0", from: 0, to: 300, unit: "µm" },
    ],
  },
  {
    label: "Normal maps",
    views: [
      { id: "paper-normals", label: "Normals, paper and dents", kind: "normals", surface: "paper" },
      { id: "shine-normals", label: "Normals, with wet ink on top", kind: "normals", surface: "shine" },
    ],
  },
];

/** The amount shown with the colour this far along the scale. */
export function readScale({ from, to, stretched }, share) {
  return from + (to - from) * Math.pow(share, stretched ? STRETCH : 1);
}

const VIEWS = new Map(OVERLAY_GROUPS.flatMap((group) => group.views).map((view) => [view.id, view]));

/** Red and green hold the value times the share of the cell that has one, and alpha that share, so that averages leave out empty cells. */
export function writeMeasureFragment({ kind, measure, shown }) {
  const type = kind === "flow" ? "vec2" : "float";

  return `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 v_uv;
out vec4 o_measured;

uniform sampler2D u_water;
uniform sampler2D u_suspended;
uniform sampler2D u_mobile;
uniform sampler2D u_fixed;
uniform sampler2D u_paper;
uniform sampler2D u_shape;
uniform sampler2D u_dents;
uniform vec2 u_page;
${MATCHED_CELL}
${INK_FLOW}
${WETTED_SHARE}

const ivec2 BESIDE[4] = ivec2[4](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1));

float total(vec3 hues) {
  return dot(hues, vec3(1.0));
}

ivec2 findBeside(int side) {
  return clamp(ivec2(gl_FragCoord.xy) + BESIDE[side], ivec2(0), textureSize(u_water, 0) - 1);
}

// Cells crossed in a step, made into mm per second.
vec2 measureSpeed(vec2 moved, float amount) {
  return u_dt > 0.0 ? moved / amount * u_cell / u_dt : vec2(0.0);
}

vec2 measureFilmFlow() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec4 water = texelFetch(u_water, here, 0);
  float coverage = wettedShare(water, texelFetch(u_mobile, here, 0).a);
  vec2 moved = vec2(0.0);

  for (int side = 0; side < 4; side++) {
    ivec2 there = findBeside(side);
    vec4 otherWater = texelFetch(u_water, there, 0);
    float otherCoverage = wettedShare(otherWater, texelFetch(u_mobile, there, 0).a);
    vec4 shapes = texelFetch(u_shape, here, 0);
    vec4 otherShapes = texelFetch(u_shape, there, 0);
    float arriving = filmFlow(water.x, otherWater.x, coverage, otherCoverage, shapes, otherShapes, texelFetch(u_paper, here, 0), texelFetch(u_paper, there, 0),
      flowingInkAt(here), flowingInkAt(there), easeOfRunning(shapes.r, otherShapes.r, here, there));
    arriving += sinkingFlow(water.x, otherWater.x, coverage, otherCoverage, here, there);

    moved -= 0.5 * arriving * vec2(BESIDE[side]);
  }

  return measureSpeed(moved, max(water.x, WET));
}

vec2 measureSoakedFlow() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  float saturation = texelFetch(u_water, here, 0).y;
  vec2 moved = vec2(0.0);

  for (int side = 0; side < 4; side++) {
    ivec2 there = findBeside(side);
    float arriving = soakedFlow(saturation, texelFetch(u_water, there, 0).y, texelFetch(u_paper, here, 0), texelFetch(u_paper, there, 0),
      texelFetch(u_dents, here, 0).r, texelFetch(u_dents, there, 0).r, flowingInkAt(here), flowingInkAt(there));

    moved -= 0.5 * arriving * vec2(BESIDE[side]);
  }

  return measureSpeed(moved, max(saturation, DAMP));
}

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec4 water = texelFetch(u_water, here, 0);
  vec4 suspended = texelFetch(u_suspended, here, 0);
  vec4 mobile = texelFetch(u_mobile, here, 0);
  vec4 fixedDye = texelFetch(u_fixed, here, 0);
  vec4 paper = texelFetch(u_paper, here, 0);
  vec4 shapes = texelFetch(u_shape, here, 0);
  vec4 dents = texelFetch(u_dents, here, 0);
  ${type} value = ${measure};

  o_measured = ${shown} ? vec4(value, ${type === "vec2" ? "" : "0.0, "}0.0, 1.0) : vec4(0.0);
}`;
}

function writeColor(hex) {
  return `vec3(${[1, 3, 5].map((start) => (parseInt(hex.slice(start, start + 2), 16) / 255).toFixed(4)).join(", ")})`;
}

export const OVERLAY_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 o_color;

uniform sampler2D u_measured;
uniform int u_kind;
uniform vec2 u_range;
uniform float u_bend;
uniform float u_strength;
uniform vec2 u_canvasSize;
uniform vec2 u_viewCentre;
uniform vec2 u_viewSize;
uniform vec2 u_page;
uniform float u_cell;
uniform float u_screenPixel;

${NORMAL_COLOR}

const vec3 SCALE[5] = vec3[5](${SCALE_COLORS.map(writeColor).join(", ")});

vec3 scaleColor(float share) {
  float place = clamp(share, 0.0, 1.0) * 4.0;
  int step = min(int(place), 3);

  return mix(SCALE[step], SCALE[step + 1], place - float(step));
}

float segment(vec2 point, vec2 from, vec2 to) {
  vec2 along = to - from;

  return length(point - from - along * clamp(dot(point - from, along) / dot(along, along), 0.0, 1.0));
}

void main() {
  float pixelSize = u_viewSize.x / u_canvasSize.x;
  vec2 point = u_viewCentre + (gl_FragCoord.xy / u_canvasSize - 0.5) * u_viewSize;
  vec2 uv = point / u_page + 0.5;
  float level = max(0.0, log2(pixelSize / u_cell));
  vec4 measured = u_kind == 2 ? texelFetch(u_measured, ivec2(gl_FragCoord.xy), 0)
    : u_kind == 3 ? texelFetch(u_measured, ivec2(uv * vec2(textureSize(u_measured, 0))), 0)
    : textureLod(u_measured, uv, level);

  o_color = vec4(0.0);

  if (measured.a <= 0.0) {
    return;
  }

  vec2 value = measured.rg / measured.a;
  vec3 color;

  if (u_kind == 2) {
    color = normalColor(measured.xy / max(measured.z, 0.01));
  } else if (u_kind == 3) {
    color = SCALE[2 * int(value.x + 0.5) - 2];
  } else {
    float amount = u_kind == 1 ? length(value) : value.x;
    color = scaleColor(pow(clamp((amount - u_range.x) / (u_range.y - u_range.x), 0.0, 1.0), u_bend));
  }

  float strength = u_strength * measured.a;

  if (u_kind == 1) {
    float spacing = ${ARROW_SPACING_PX}.0 * u_screenPixel;
    vec2 middle = (floor(gl_FragCoord.xy / spacing) + 0.5) * spacing;
    vec2 middleUv = (u_viewCentre + (middle / u_canvasSize - 0.5) * u_viewSize) / u_page + 0.5;
    vec4 around = textureLod(u_measured, middleUv, max(0.0, log2(0.5 * spacing * pixelSize / u_cell)));
    vec2 flow = around.rg / max(around.a, 1e-4);
    float speed = length(flow);

    if (around.a > 0.1 && speed > 0.01 * u_range.y) {
      float reach = spacing * mix(0.16, 0.42, sqrt(min(1.0, speed / u_range.y)));
      vec2 ahead = flow / speed * reach;
      vec2 aside = vec2(-ahead.y, ahead.x);
      vec2 place = gl_FragCoord.xy - middle;
      float away = min(segment(place, -ahead, ahead), min(segment(place, ahead, 0.35 * ahead + 0.5 * aside), segment(place, ahead, 0.35 * ahead - 0.5 * aside)));

      color = mix(color, vec3(0.0), 1.0 - smoothstep(1.4, 2.2, away / u_screenPixel));
      color = mix(color, vec3(1.0), 1.0 - smoothstep(0.5, 1.1, away / u_screenPixel));
    }
  }

  o_color = vec4(color * strength, strength);
}`;

const KINDS = ["amount", "flow", "normals", "state"];
const STILL = { u_dt: 0, u_fullFilm: 1, u_levelling: 0, u_deepFlow: 0, u_stain: 0, u_spread: 0, u_dyeSplit: 0, u_retreat: 0, u_hasKeptDrying: false };
const FLOATS_PER_TEXTURE = 4;

/** Colours the picture by what the model holds in each ink cell, and reads the numbers of single cells. It never changes the ink. */
export class ModelOverlay {
  constructor(gl) {
    this.gl = gl;
    this.view = null;
    this.strength = 1;
    this.measured = null;
    this.emptyArray = gl.createVertexArray();
    this.reading = null;
    this.readBuffer = gl.createBuffer();
    this.shownView = null;
  }

  choose(id) {
    this.view = VIEWS.get(id) ?? null;

    if (!this.view && this.measured) {
      deleteTarget(this.gl, this.measured.target);
      this.measured = null;
    }
  }

  findMeasured(width, height, mipmaps) {
    const { gl } = this;

    if (this.measured?.width !== width || this.measured.height !== height || this.measured.mipmaps !== mipmaps) {
      if (this.measured) {
        deleteTarget(gl, this.measured.target);
      }

      this.measured = { width, height, mipmaps, target: createTarget(gl, [createTexture(gl, width, height, gl.RGBA16F, { mipmaps })]) };
    }

    return this.measured.target;
  }

  /** Writes the value of every ink cell, and averages of them for seeing the sheet from farther away. */
  measureCells(simulation) {
    const { gl, view } = this;
    const { page } = simulation;
    const [water, suspended, mobile, fixed] = simulation.state.textures;
    const target = this.findMeasured(simulation.width, simulation.height, true);

    simulation.drawGrid(createProgram(gl, GRID_VERTEX, writeMeasureFragment(view)), target, null, {
      u_water: water,
      u_suspended: suspended,
      u_mobile: mobile,
      u_fixed: fixed,
      u_paper: simulation.paperTarget.textures[0],
      u_shape: simulation.shape.textures[0],
      u_dents: simulation.dents.textures[0],
      u_page: [page.width, page.height],
      ...(simulation.flowing ?? STILL),
      ...simulation.bentSheet.describeDepths(),
      u_cell: simulation.cell,
    });
    gl.bindTexture(gl.TEXTURE_2D, target.textures[0]);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** Draws over whatever is on the canvas. `scene` is what the renderer drew there. */
  draw(simulation, renderer, scene) {
    const { gl, view } = this;

    if (!view) {
      return;
    }

    if (view.kind === "normals") {
      renderer.drawNormals(simulation, scene, view.surface, this.findMeasured(gl.drawingBufferWidth, gl.drawingBufferHeight, false));
    } else {
      this.measureCells(simulation);
    }

    const { page, cell } = simulation;
    const shownView = { ...scene.view };

    this.shownView = shownView;

    const program = createProgram(gl, FULLSCREEN_VERTEX, OVERLAY_FRAGMENT);
    const width = gl.drawingBufferWidth;
    const viewWidth = page.width / shownView.zoom;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, gl.drawingBufferHeight);
    gl.useProgram(program.program);
    setUniforms(gl, program, {
      u_measured: this.measured.target.textures[0],
      u_kind: KINDS.indexOf(view.kind),
      u_range: [view.from ?? 0, view.to ?? 1],
      u_bend: view.stretched ? 1 / STRETCH : 1,
      u_strength: this.strength,
      u_canvasSize: [width, gl.drawingBufferHeight],
      u_viewCentre: [shownView.x, shownView.y],
      u_viewSize: [viewWidth, page.height / shownView.zoom],
      u_page: [page.width, page.height],
      u_cell: cell,
      u_screenPixel: width / gl.canvas.clientWidth,
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.emptyArray);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
  }

  /** The pixel or cell of the drawn values that a point on the sheet falls in. */
  findMeasuredPlace(page, point, cell) {
    const { measured, shownView } = this;

    if (measured.mipmaps) {
      return cell;
    }

    const x = (((point.x - shownView.x) * shownView.zoom) / page.width + 0.5) * measured.width;
    const y = (((point.y - shownView.y) * shownView.zoom) / page.height + 0.5) * measured.height;

    return { x: Math.max(0, Math.min(measured.width - 1, Math.floor(x))), y: Math.max(0, Math.min(measured.height - 1, Math.floor(y))) };
  }

  /**
   * Asks for the numbers of the cell at a point in mm from the middle of the sheet. They arrive a few frames later through collect(),
   * because waiting for them would hold up the drawing.
   */
  ask(simulation, point) {
    const { gl } = this;
    const { page, width, height, cell } = simulation;
    const x = Math.floor((point.x + page.width / 2) / cell);
    const y = Math.floor((point.y + page.height / 2) / cell);

    if (this.reading || !this.measured || x < 0 || y < 0 || x >= width || y >= height) {
      return;
    }

    const here = { x, y };
    const sources = [0, 1, 2, 3].map((attachment) => [simulation.state, attachment, here]);

    sources.push([simulation.paperTarget, 0, here], [simulation.dents, 0, here], [simulation.shape, 0, here]);
    sources.push([this.measured.target, 0, this.findMeasuredPlace(page, point, here)]);
    const readingBase = {
      cell: here,
      point: { x: (x + 0.5) * cell - page.width / 2, y: (y + 0.5) * cell - page.height / 2 },
      view: this.view,
      count: sources.length * FLOATS_PER_TEXTURE,
    };

    if (gl.isWebGpu) {
      const reading = { ...readingBase, pending: true, numbers: null };

      this.reading = reading;
      readTextures(
        gl,
        sources.map(([target, attachment, place]) => ({ texture: target.textures[attachment], x: place.x, y: place.y, width: 1, height: 1 })),
      ).then((pixels) => {
        if (this.reading !== reading) return;
        const numbers = new Float32Array(reading.count);
        for (let index = 0; index < pixels.length; index += 1) {
          numbers.set(pixels[index], index * FLOATS_PER_TEXTURE);
        }
        reading.numbers = numbers;
        reading.pending = false;
      }, () => {
        if (this.reading === reading) this.reading = null;
      });
      return;
    }

    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.readBuffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, sources.length * FLOATS_PER_TEXTURE * 4, gl.STREAM_READ);

    for (const [index, [target, attachment, place]] of sources.entries()) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target.framebuffer);
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + attachment);
      gl.readPixels(place.x, place.y, 1, 1, gl.RGBA, gl.FLOAT, index * FLOATS_PER_TEXTURE * 4);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
    }

    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);

    this.reading = { ...readingBase, fence: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) };
    gl.flush();
  }

  /** The numbers asked for earlier, or null while there are none. */
  collect() {
    const { gl, reading } = this;

    if (!reading) return null;

    let numbers;

    if (gl.isWebGpu) {
      if (reading.pending) return null;
      if (!reading.numbers) {
        this.reading = null;
        return null;
      }
      numbers = reading.numbers;
      this.reading = null;
    } else {
      if (gl.getSyncParameter(reading.fence, gl.SYNC_STATUS) !== gl.SIGNALED) {
        return null;
      }

      numbers = new Float32Array(reading.count);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.readBuffer);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, numbers);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.deleteSync(reading.fence);
      this.reading = null;
    }

    const [water, suspended, mobile, fixed, paper, dents, shape, measured] = Array.from({ length: reading.count / FLOATS_PER_TEXTURE }, (_, index) =>
      numbers.subarray(index * FLOATS_PER_TEXTURE, (index + 1) * FLOATS_PER_TEXTURE),
    );

    function countDoses([first, second, third]) {
      return (first + second + third) * water[2];
    }

    return {
      cell: reading.cell,
      point: reading.point,
      view: reading.view,
      count: reading.count,
      film: water[0] * MICRONS,
      soaked: water[1] * 100,
      floatingDye: countDoses(suspended),
      soakedDye: countDoses(mobile),
      fixedDye: countDoses(fixed),
      height: paper[0],
      openness: paper[1],
      resistance: paper[2] * 100,
      dent: dents[0] * 100,
      state: water[0] > 0.002 ? FILM_STATES[shape[3] >= 1 ? 2 : shape[3] < 0 ? 1 : 0].name : null,
      measured: measured[3] > 0 ? { x: measured[0], y: measured[1], z: measured[2] } : null,
    };
  }
}
