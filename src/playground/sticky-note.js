/**
 * The sticky note that says shaders are compiling. It is a piece of the simulation's own paper, with the fibres and
 * bumps of the sheet under it, only yellow, seen from closer by and in lower light, and with a loose edge that lifts.
 *
 * It has its own small shader, as the one for the big sheet is what takes long to compile. In WebGPU
 * highlighted-progress.js draws it while the highlighter goes. WebGL cannot draw while it compiles, so there the
 * whole line is written at once before that, and style.css uncovers the picture of it.
 */
import { DEFAULT_PARAMETERS } from "../presets/default-parameters.js";
import { PEN_PRESETS } from "../presets/pen-presets.js";
import { FULLSCREEN_VERTEX, createProgram, setUniforms } from "../simulation/gl.js";
import { describeInkPhysics, toLinearColor } from "../simulation/ink-properties.js";
import { InkSimulation } from "../simulation/ink-simulation.js";
import { SURFACE_TILE_MM } from "../simulation/paper-surface.js";
import { findFootprint, outlineFootprint, putPenDown } from "../simulation/pen-contact.js";
import { PENS } from "../simulation/pens.js";
import { deleteScratchSheet } from "./rehearse-pens.js";

const NOTE_COLOR = "#ffee7d";
/** Yellow would hardly show on a yellow note. */
const HIGHLIGHTER = { ...DEFAULT_PARAMETERS, ...PEN_PRESETS.find(({ nameInLink }) => nameInLink === "pink-highlighter").values };
const PRESSURE = 0.5;
const HIGHLIGHTER_TIP = findFootprint(PENS.highlighter, HIGHLIGHTER, PRESSURE, 0);
/** At its real size the grain is finer than a pixel and evens out, so the note shows its paper this much larger. */
const PAPER_ZOOM = 1.6;
/** The light comes from the same side as on the big sheet, but at most this many degrees high, so that it glances over the grain. */
const HIGHEST_LIGHT = 38;
/** How high the loose edge is off the page, and how far its shadow reaches at most, both as a share of the note's height. */
const LIFT = 0.06;
const LONGEST_SHADE = 0.14;
/** How much thin and thick patches of pulp differ, as on the big sheet for each percent of its mottling. */
const MOTTLE_SHARE = 0.125;
/** How far from the edges of the note the line starts and ends. */
const EDGE_MM = 2;
const FRAME_SECONDS = 1 / 60;
const STEPS = 4;
const DETAIL = 1024;
/** As long as the swipe in style.css. */
const LINE_SECONDS = 1;

// The same as in highlighted-progress.js. The plain note comes first, and does without ink.
const describeFragment = (inked) => `#version 300 es
#define INKED ${inked ? 1 : 0}
precision highp float;
in vec2 v_uv;
out vec4 o_color;
uniform sampler2D u_paperSurface;
uniform sampler2D u_pile;
uniform float u_zoom;
uniform float u_mottle;
uniform vec2 u_page;
uniform float u_pixel;
uniform vec3 u_note;
uniform vec3 u_light;
uniform sampler2D u_transmission;
uniform sampler2D u_extent;

void main() {
  float texels = float(textureSize(u_paperSurface, 0).x) / ${SURFACE_TILE_MM};
  vec2 place = v_uv * u_page / u_zoom / ${SURFACE_TILE_MM};
  vec4 bumps = textureLod(u_paperSurface, place, log2(max(u_pixel / u_zoom * texels, 1.0)));
  // Less light comes back where the pulp is thin.
  float pulp = textureLod(u_pile, place, log2(0.13 * texels)).r - textureLod(u_pile, place, log2(1.2 * texels)).r;
  pulp /= textureLod(u_pile, vec2(0.5), 20.0).r;
  float loose = smoothstep(0.5, 0.0, v_uv.y);
  vec3 facing = normalize(vec3(-bumps.y, -bumps.z + 0.1 * loose * loose, 1.0));
  float lit = 0.4 + 0.6 * clamp(dot(facing, u_light) / u_light.z, 0.0, 1.6);
  vec3 color = u_note * lit * (1.0 + pulp * u_mottle);
#if INKED
  vec2 texel = 1.0 / vec2(textureSize(u_transmission, 0));
  vec4 light = textureLod(u_transmission, v_uv, 0.0);
  vec4 inked = textureLod(u_extent, v_uv, 0.0);
  float left = textureLod(u_transmission, v_uv - vec2(texel.x, 0.0), 0.0).a;
  float below = textureLod(u_transmission, v_uv - vec2(0.0, texel.y), 0.0).a;
  // Ink runs off the high points of the paper and collects in the hollows.
  vec3 ink = pow(max(light.rgb, vec3(1e-3)), vec3(clamp(1.0 - bumps.x * 22.0, 0.35, 1.8)));
  float glow = inked.b / max(inked.r, 0.02);
  color *= ink + ink * dot(1.0 - ink, vec3(0.1, 0.35, 0.55)) * glow * 0.95;
  // Wet ink catches the light where its film slopes.
  color += clamp((light.a - left) - (light.a - below), 0.0, 0.2);
#endif
  color = clamp(color, 0.0, 1.0);
  o_color = vec4(mix(1.055 * pow(color, vec3(1.0 / 2.4)) - 0.055, color * 12.92, vec3(lessThanEqual(color, vec3(0.0031308)))), 1.0);
}`;

/** A sheet the size of the note, and the highlighter that goes over it. */
export class NoteInk {
  constructor(gl, simulation, page) {
    this.gl = gl;
    this.page = page;
    this.sheet = new InkSimulation(gl);
    this.sheet.setSheet(page, DETAIL);
    // The paper is only looked at, and making another would take as long as the first.
    this.sheet.paperSurface = simulation.paperSurface;
    this.sheet.paperStrands = simulation.paperStrands;
    this.physics = describeInkPhysics(HIGHLIGHTER);
    this.delivery = PENS.highlighter.delivery(HIGHLIGHTER);
  }

  /** Starts with a clean sheet that takes up ink as the paper does. */
  layPaper() {
    const { sheet, page } = this;

    sheet.clear();
    sheet.drawGrid(sheet.paperProgram, sheet.paperTarget, null, {
      u_page: [page.width, page.height],
      u_fibres: HIGHLIGHTER.fibres,
      u_laid: HIGHLIGHTER.laid,
      u_paperSurface: sheet.paperSurface.texture,
      u_strands: sheet.paperStrands.texture,
      u_hasStrands: 0,
      u_cell: sheet.cell,
    });
    // The pen only updates the places it touches, and the rest would stay black.
    sheet.opticsNeedsFullRedraw = true;
    sheet.updateOptics(null, HIGHLIGHTER);
  }

  move(from, to) {
    putPenDown(this.sheet, HIGHLIGHTER_TIP, from, to, FRAME_SECONDS, PRESSURE);

    const area = this.sheet.advance(FRAME_SECONDS, STEPS, this.physics, this.delivery);

    this.sheet.updateOptics(area, HIGHLIGHTER);
  }

  release() {
    deleteScratchSheet(this.gl, this.sheet);
  }
}

/** Where the shadow of the loose edge falls, to the right and down, as a share of the note's height. It gets longer as the light gets lower. */
export function findShade({ lightAzimuth, lightElevation }) {
  const azimuth = (lightAzimuth * Math.PI) / 180;
  const length = Math.min(LIFT / Math.tan((lightElevation * Math.PI) / 180), LONGEST_SHADE);

  return { x: -Math.cos(azimuth) * length, y: Math.sin(azimuth) * length };
}

/** Where the line goes on the note, in mm from its middle, and how it is lit. Sizes its canvas for the screen. */
export function describeNote(element, settings) {
  const [canvas, inkedCanvas] = element.querySelectorAll("canvas");
  const words = element.querySelector("p");
  const sharpness = window.devicePixelRatio || 1;
  // The words are as high as the tip is wide.
  const scale = HIGHLIGHTER.nibWidth / words.offsetHeight;
  const { clientWidth: width, clientHeight: height } = element;
  const azimuth = (settings.lightAzimuth * Math.PI) / 180;
  const elevation = (Math.min(settings.lightElevation, HIGHEST_LIGHT) * Math.PI) / 180;

  for (const picture of [canvas, inkedCanvas]) {
    picture.width = Math.round(width * sharpness);
    picture.height = Math.round(height * sharpness);
  }

  // The same outline as that of the pen in hand, where the line starts.
  const outline = outlineFootprint(HIGHLIGHTER_TIP).map(({ x, y }) => `${(x / scale).toFixed(2)} ${(words.offsetHeight / 2 - y / scale).toFixed(2)}`);

  for (const path of element.querySelectorAll("svg path")) {
    path.setAttribute("d", `M${outline.join("L")}Z`);
  }

  // The picture of the line is uncovered up to the front of the tip.
  const reach = Math.max(...outlineFootprint(HIGHLIGHTER_TIP).map(({ x }) => x));

  const shade = findShade(settings);

  element.style.setProperty("--shade-x", shade.x.toFixed(3));
  element.style.setProperty("--shade-y", shade.y.toFixed(3));
  element.style.setProperty("--line", `${width - (2 * EDGE_MM) / scale}px`);
  element.style.setProperty("--rest", `${(EDGE_MM - reach) / scale}px`);
  element.style.setProperty("--before", `${words.offsetLeft - EDGE_MM / scale}px`);
  element.style.setProperty("--beyond", `${width - words.offsetLeft - words.offsetWidth - EDGE_MM / scale}px`);

  return {
    canvas,
    inkedCanvas,
    page: { width: width * scale, height: height * scale },
    line: {
      from: EDGE_MM - (width / 2) * scale,
      to: (width / 2) * scale - EDGE_MM,
      y: (height / 2 - words.offsetTop - words.offsetHeight / 2) * scale,
    },
    pixel: scale / sharpness,
    zoom: PAPER_ZOOM,
    mottle: settings.mottle * MOTTLE_SHARE,
    color: toLinearColor(NOTE_COLOR),
    light: [Math.cos(elevation) * Math.cos(azimuth), Math.cos(elevation) * Math.sin(azimuth), Math.sin(elevation)],
  };
}

/** WebGL has one canvas, so the note is drawn in its corner and copied. The sheet has to be drawn again right after. */
export function drawNote(gl, simulation, note, { canvas = note.canvas, sheet = null } = {}) {
  const { page, pixel, zoom, mottle, color, light } = note;
  const program = createProgram(gl, FULLSCREEN_VERTEX, describeFragment(Boolean(sheet)));
  const { width, height } = canvas;

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, width, height);
  gl.disable(gl.BLEND);
  gl.disable(gl.SCISSOR_TEST);
  gl.useProgram(program.program);
  setUniforms(gl, program, {
    u_paperSurface: simulation.paperSurface.texture,
    u_pile: simulation.paperSurface.pile,
    u_page: [page.width, page.height],
    u_pixel: pixel,
    u_zoom: zoom,
    u_mottle: mottle,
    u_note: color,
    u_light: light,
    ...(sheet && { u_transmission: sheet.opticsTarget.textures[0], u_extent: sheet.opticsTarget.textures[2] }),
  });
  gl.bindVertexArray(simulation.emptyArray);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  canvas.getContext("2d").drawImage(gl.canvas, 0, gl.drawingBufferHeight - height, width, height, 0, 0, width, height);
}

/** Writes the whole line at once and draws the note with it. Takes as long as compiling the highlighter does. */
export function drawInkedNote(gl, simulation, note) {
  const ink = new NoteInk(gl, simulation, note.page);
  const { from, to, y } = note.line;
  const frames = Math.round(LINE_SECONDS / FRAME_SECONDS);
  const findPlace = (frame) => {
    const share = frame / frames;

    return { x: from + (to - from) * share * share * (3 - 2 * share), y };
  };

  try {
    ink.layPaper();

    for (let frame = 0; frame < frames; frame += 1) {
      ink.move(findPlace(frame), findPlace(frame + 1));
    }

    drawNote(gl, simulation, note, { canvas: note.inkedCanvas, sheet: ink.sheet });
  } finally {
    ink.release();
  }
}
