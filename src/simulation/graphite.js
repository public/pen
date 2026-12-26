import { createProgram } from "./gl.js";
import { findBumpHeight } from "./paper-surface.js";
import { TOUCHING } from "./pen-contact.js";
import { SheetLayer } from "./sheet-layer.js";
import { GRID_VERTEX } from "./wet-tiles.js";

/**
 * Paper gives way under a tip, so only bumps narrower than this decide where it touches, in mm. A guess: with only the finest ones,
 * flakes lie as evenly as pepper.
 */
const EVENED_OUT_MM = 0.45;
/** How far graphite strays from the high points, as a share of the usual height of those bumps. More gives fewer solid flakes and more grey film. A guess. */
const STRAY = 0.8;

/**
 * Graphite is dry, so none of it flows. Each cell stores:
 *   red    share of the paper around here that it covers
 *   green  how much was rubbed off here, in the same unit, which goes on rising once the paper is full
 *   blue   share of it that lies on top of a gel pen's pigment
 *   alpha  share of it that a pen has since written over, so that ink lies on top of it
 *
 * Its flakes are smaller than a cell, so they are only placed when the sheet is drawn: the highest places are covered first, until
 * that share of the paper is, as in the same study.
 */
export const GRAPHITE_FLAKES = `
// Usual height of the bumps that a tip rides on, and the share of their variation that shows at this pixel size.
uniform vec2 u_grain;

// How many usual heights above the middle the highest part of a rough surface begins, if it is to make up this share.
float heightAbove(float share) {
  float rare = clamp(min(share, 1.0 - share), 1e-5, 0.5);
  float t = sqrt(-2.0 * log(rare));
  float height = t - (2.30753 + 0.27061 * t) / (1.0 + 0.99229 * t + 0.04481 * t * t);

  return share < 0.5 ? height : -height;
}

// How much of this pixel graphite covers, from its height above the paper around it. The average over the paper is the share given.
float flakesAt(float height, float share) {
  if (share < 1e-4) {
    return 0.0;
  }

  float spread = sqrt(${(1 + STRAY ** 2).toFixed(4)} - u_grain.y);
  float past = (height / u_grain.x - heightAbove(share) * ${Math.sqrt(1 + STRAY ** 2).toFixed(6)}) / spread;

  return 1.0 / (1.0 + exp(-past * (1.5976 + 0.07056 * past * past)));
}`;

/** Where it lies thick, it keeps ink out of the paper. From how much of it is a guess. */
export const GRAPHITE_REPELS = `
uniform sampler2D u_graphite;
uniform bool u_hasGraphite;
const vec2 THICK_GRAPHITE = vec2(0.4, 2.5);

float repelledAt(ivec2 here) {
  if (!u_hasGraphite) {
    return 0.0;
  }

  vec4 graphite = texelFetch(u_graphite, here, 0);

  return graphite.r * smoothstep(THICK_GRAPHITE.x, THICK_GRAPHITE.y, graphite.g);
}`;

export const GRAPHITE_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 o_graphite;

uniform sampler2D u_contact;
uniform sampler2D u_paper;
uniform sampler2D u_water;
uniform sampler2D u_graphite;
uniform float u_skipping;
// The most of the paper this lead can cover, pressed hard. 0 for a pen, whose pigment hides what is under it.
uniform float u_fullest;
uniform float u_opacity;
// How much harder this tip presses on each bit of paper than one 0.5 mm wide does with the same force, as it has another area.
uniform float u_squeeze;
// A light tip rides over the hollows, and lead only works its way into them as it passes again and again. How much of the paper it reaches
// at once, and how much slower the rest fills, are guesses. In photos of swatches even hard leads end up almost solid.
const float LIGHTEST_REACH = 0.35;
const float HOLLOWS_FILL = 0.3;
${TOUCHING}

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec4 contact = texelFetch(u_contact, here, 0);
  vec4 graphite = texelFetch(u_graphite, here, 0);

  if (contact.x > 0.0 && u_fullest > 0.0) {
    vec4 water = texelFetch(u_water, here, 0);
    // The lead slides over liquid, and damp fibres are too soft to wear it down.
    float rubbed = contact.y * (1.0 - smoothstep(0.004, 0.05, water.x)) * (1.0 - 0.6 * min(water.y, 1.0));
    float reached = u_fullest * mix(LIGHTEST_REACH, 1.0, sqrt(clamp(u_squeeze * contact.y / contact.x, 0.0, 1.0)));
    float added = max(0.0, reached - graphite.r) * (1.0 - exp(-rubbed / reached))
      + max(0.0, u_fullest - max(graphite.r, reached)) * (1.0 - exp(-rubbed * HOLLOWS_FILL));
    float covered = graphite.r + added;

    graphite = vec4(covered, min(graphite.g + rubbed, 16.0), (graphite.b * graphite.r + added) / max(covered, 1e-5),
      graphite.a * graphite.r / max(covered, 1e-5));
  } else if (contact.x > 0.0) {
    float touched = contact.a * touchingShare(contact, texelFetch(u_paper, here, 0).r, u_skipping);

    graphite.b *= 1.0 - u_opacity * touched;
    graphite.a = max(graphite.a, touched);
  }

  o_graphite = graphite;
}`;

export class GraphiteLayer {
  constructor(gl) {
    this.program = createProgram(gl, GRID_VERTEX, GRAPHITE_FRAGMENT);
    this.kept = new SheetLayer(gl, [gl.RGBA16F], { filter: gl.LINEAR, mipmaps: true });
    this.spare = new SheetLayer(gl, [gl.RGBA16F]);
    this.isThere = false;
    this.paper = null;
  }

  resize(simulation, width, height) {
    this.kept.resize(width, height, (textures, target) => simulation.copyTextures(textures, target));
    this.spare.resize(width, height);
  }

  clear() {
    this.isThere = false;
    this.kept.release();
    this.spare.release();
  }

  describe() {
    return { u_graphite: this.kept.textures[0], u_hasGraphite: this.isThere };
  }

  /** For drawing it with pixels of this size, in mm. */
  describeFlakes(pixelSize) {
    const whole = Math.max(findBumpHeight(this.paper, 0, EVENED_OUT_MM), 1e-6);
    const shown = findBumpHeight(this.paper, pixelSize, EVENED_OUT_MM);

    return { u_grain: [whole, Math.min(1, (shown / whole) ** 2)], u_evenedOut: EVENED_OUT_MM };
  }

  /** Averaged copies, for drawing it from further away. */
  average(gl, area) {
    if (this.isThere) {
      gl.bindTexture(gl.TEXTURE_2D, this.kept.textures[0]);
      gl.generateMipmap(gl.TEXTURE_2D, ...(gl.isWebGpu && area ? [area] : []));
    }
  }

  /** Rubs lead off along the touches just drawn, or puts a pen's ink on top of the graphite. */
  change(simulation, area, delivery) {
    if (!delivery.lead && !this.isThere) {
      return;
    }

    this.isThere = true;
    this.kept.makeRoom();
    this.spare.makeRoom();
    simulation.drawGrid(this.program, this.spare.target, area, {
      u_contact: simulation.contactTarget.textures[0],
      u_paper: simulation.paperTarget.textures[0],
      u_water: simulation.state.textures[0],
      u_graphite: this.kept.textures[0],
      u_skipping: delivery.skipping,
      u_fullest: delivery.lead?.fullest ?? 0,
      u_squeeze: delivery.lead?.squeeze ?? 1,
      u_opacity: delivery.cover?.opacity ?? 0,
    });
    simulation.copyTiles(this.spare.textures, this.kept.target, area);
  }
}

/** What a tip leaves when it is only put down, as a share of what it leaves by sliding its own width. A guess. */
const DAB = 0.1;

/**
 * Turns the seconds of each touch into how much lead it rubs off. That depends on how far the tip slides, not on how long it takes.
 * `touches` holds `count` rows of `size` numbers, which start with x, y, half sizes across and along, angle and seconds.
 * `came` is where the tip was before, or null. The tip is also turned to face the way it goes, so that its streaks follow the line.
 */
export function rubLead(touches, count, size, came, { wear }) {
  let last = came;

  for (let start = 0; start < count * size; start += size) {
    const [x, y, across, along] = touches.subarray(start, start + 4);
    const slid = last ? Math.hypot(x - last.x, y - last.y) : Infinity;

    if (last && slid > 1e-5) {
      touches[start + 4] = Math.atan2(last.x - x, y - last.y);
    }

    // Further than this, it was lifted in between.
    touches[start + 5] = ((slid > across * 1.5 ? DAB : slid / (2 * across)) * wear) / Math.sqrt(across * along);
    last = { x, y };
  }
}
