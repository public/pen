import { createProgram } from "./gl.js";
import { rubAlong } from "./graphite.js";
import { WORKING } from "./moved-ink.js";
import { SURFACE_TILE_MM, findBumpHeight } from "./paper-surface.js";
import { TOUCHING } from "./pen-contact.js";
import { SheetLayer } from "./sheet-layer.js";
import { WAX_FILM } from "./wax-film.js";
import { GRID_VERTEX } from "./wet-tiles.js";

/** Lead slips on wax, and leaves a paler grey there than on paper. It adds nothing to the film's thickness. Guesses. */
const LEAD_ON_WAX = { ridesOver: 0.45, pushedIn: 0, fullest: 1, yields: 6, edge: 0.5, absorbs: [3, 3, 2.9], hides: 0.6 };

/**
 * Wax lies on the paper as a film with crisp gaps. Colours lie on top of each other in it, so each cell stores what the whole film does to light:
 *   first, rgb    light it sends back itself
 *   first, alpha  how thick it is, in microns
 *   second, rgb   share of the light that does not get down through it to what is under it and up again
 *   second, alpha share of it that a pen has since written over
 * What is seen is the light sent back plus what gets through, times what lies under it. Both average well, so it looks the same from afar.
 */
export const WAX_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) out vec4 o_wax;
layout(location = 1) out vec4 o_blocked;

uniform sampler2D u_contact;
uniform sampler2D u_paper;
uniform sampler2D u_paperSurface;
uniform sampler2D u_water;
uniform sampler2D u_wax;
uniform sampler2D u_blocked;
uniform vec2 u_page;
uniform float u_cell;
uniform float u_skipping;
// The tip rides over bumps up to this wide, in mm, and reaches the bottom of wider ones. Then the usual height of those bumps, in mm.
uniform float u_ridesOver;
uniform float u_usualBump;
// The thickest film it builds, in microns, or 0 for a pen that writes over the wax.
uniform float u_fullest;
// For a lead, which marks the wax but leaves the bare paper beside it to the graphite.
uniform bool u_onlyOnWax;
// How far the tip gives way to pressure, and how gradually its touch ends beside a hollow, in usual heights.
uniform float u_yields;
uniform float u_edge;
// How strongly the wax takes up each colour next to how strongly it scatters light, and how strongly a micron of it scatters.
uniform vec3 u_absorbs;
uniform float u_hides;
// Wax slips on wax, but some of it always stays.
const float SLIPS = 0.65;
// How much of its own thickness lifts the surface that the next stroke meets. Less than all, as soft wax is pressed flat.
const float RAISES = 0.45;
// Share of the wax that is pushed over the edge into the hollows, on bare paper and where some lies already.
uniform float u_pushedIn;
const float PUSHED_ALONG = 0.25;
${TOUCHING}
${WAX_FILM}

// How many usual heights above the middle the highest part of a rough surface begins, if it is to make up this share.
float heightAbove(float share) {
  float rare = clamp(min(share, 1.0 - share), 1e-5, 0.5);
  float t = sqrt(-2.0 * log(rare));
  float height = t - (2.30753 + 0.27061 * t) / (1.0 + 0.99229 * t + 0.04481 * t * t);

  return share < 0.5 ? height : -height;
}

float bumpAt(vec2 place, float width) {
  return textureLod(u_paperSurface, place / ${SURFACE_TILE_MM}, log2(max(width * float(textureSize(u_paperSurface, 0).x) / ${SURFACE_TILE_MM}, 1.0))).r;
}

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec4 contact = texelFetch(u_contact, here, 0);
  vec4 wax = texelFetch(u_wax, here, 0);
  vec4 blocked = texelFetch(u_blocked, here, 0);

  o_wax = wax;
  o_blocked = blocked;

  if (contact.x <= 0.0) {
    return;
  }

  if (u_fullest <= 0.0) {
    o_blocked.a = max(blocked.a, contact.a * touchingShare(contact, texelFetch(u_paper, here, 0).r, u_skipping));
    return;
  }

  vec2 place = gl_FragCoord.xy / vec2(textureSize(u_wax, 0)) * u_page;
  float pressure = contact.y / contact.x;
  float height = (bumpAt(place, u_cell) - bumpAt(place, u_ridesOver) + RAISES * wax.a * 0.001) / u_usualBump;
  float level = heightAbove(1.0 - exp(-pressure * u_yields));
  float touching = smoothstep(level - u_edge, level + u_edge, height);
  float pushed = exp(min(0.0, (height - level) * 1.5)) * mix(u_pushedIn, PUSHED_ALONG, smoothstep(0.3, 0.9, wax.a));
  // Wax does not stick to a wet sheet.
  float offered = contact.y * max(touching, pushed) * (1.0 - smoothstep(0.004, 0.05, texelFetch(u_water, here, 0).x));

  if (u_onlyOnWax) {
    offered *= smoothstep(0.5, 2.0, wax.a);
  }

  float fullest = u_fullest * (0.35 + 0.65 * min(1.0, pressure * 1.1));
  float full = clamp(wax.a / fullest, 0.0, 1.0);
  float laid = offered * (1.0 - SLIPS * full);

  if (laid <= 0.0) {
    return;
  }

  float before = wax.a;

  layOver(wax.rgb, blocked.rgb, u_absorbs * u_hides * laid, u_hides * laid);
  wax.a += laid * (1.0 - full);
  blocked.a *= before / (before + laid);
  o_wax = wax;
  o_blocked = blocked;
}`;

/** A rubber takes some wax off the high places and leaves a stain: thin wax is ground into the paper, and holds on. All numbers are guesses. */
export const RUB_WAX_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) out vec4 o_wax;
layout(location = 1) out vec4 o_blocked;

uniform sampler2D u_wax;
uniform sampler2D u_blocked;
uniform sampler2D u_paper;
// How hard the rubber is pressed, from 0 to 1.
uniform float u_pressure;
// How much it takes off by the time it has moved on by its own radius. Graphite comes off about eight times as fast.
const float LIFTS = 0.4;
// Wax this thin, in microns, comes off half as fast as thick wax.
const float HOLDS_ON = 1.5;
// The usual height of the bumps of office paper, in the scale of u_paper.
const float BUMP = 0.128;
${WORKING}
${WAX_FILM}

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec2 p = (gl_FragCoord.xy / vec2(textureSize(u_wax, 0)) - 0.5) * u_page;
  vec4 wax = texelFetch(u_wax, here, 0);
  vec4 blocked = texelFetch(u_blocked, here, 0);
  float reach = reachAt(p);

  if (reach > 0.0 && u_moved > 0.0 && wax.a > 0.0005) {
    float side = dot(p, vec2(-u_direction.y, u_direction.x));
    float height = (texelFetch(u_paper, here, 0).r - 0.5) / BUMP;
    float lowest = 1.5 - 4.2 * u_pressure;
    float touching = mix(0.25, 1.0, smoothstep(lowest - 0.5, lowest + 0.5, height));
    float work = LIFTS * u_strength * (0.4 + 1.2 * u_pressure) * smoothstep(0.1, 0.4, reach) * touching * (0.7 + 0.6 * unevenness(side * 3.7 + 9.4))
      * u_moved / u_radius * 2.0 * wax.a / (wax.a + HOLDS_ON);

    thin(wax, blocked, 1.0 - exp(-work));
  }

  o_wax = wax;
  o_blocked = blocked;
}`;

/** Water-based ink runs off wax. How thick it has to be, in microns, and by how much it keeps a pen from writing are guesses. */
export const WAX_REPELS = `
uniform sampler2D u_wax;
uniform bool u_hasWax;
const float WAX_REFUSES_INK = 0.8;

float waxedAt(ivec2 here) {
  return u_hasWax ? smoothstep(0.5, 3.0, texelFetch(u_wax, here, 0).a) : 0.0;
}`;

export class WaxLayer {
  constructor(gl) {
    this.program = createProgram(gl, GRID_VERTEX, WAX_FRAGMENT);
    this.rubProgram = createProgram(gl, GRID_VERTEX, RUB_WAX_FRAGMENT);
    this.formats = [gl.RGBA16F, gl.RGBA16F];
    this.kept = new SheetLayer(gl, this.formats, { filter: gl.LINEAR, mipmaps: true });
    this.spare = new SheetLayer(gl, this.formats);
    this.isThere = false;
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
    return { u_wax: this.kept.textures[0], u_hasWax: this.isThere };
  }

  /** Averaged copies, for drawing it from further away. */
  average(gl, area) {
    if (!this.isThere) {
      return;
    }

    for (const texture of this.kept.textures) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.generateMipmap(gl.TEXTURE_2D, ...(gl.isWebGpu && area ? [area] : []));
    }
  }

  /** Call before drawing into it. */
  makeRoom() {
    this.isThere = true;
    this.kept.makeRoom();
    this.spare.makeRoom();
  }

  /** A rubber takes some of it off, along a stroke in mm from the middle of the sheet. */
  lift(simulation, stroke) {
    if (this.isThere) {
      rubAlong(simulation, stroke, (hops, area) => this.takeTurns(hops, (uniforms, target) => simulation.drawWhole(this.rubProgram, target, area, { ...uniforms, u_pressure: stroke.pressure ?? 0.5 })));
    }
  }

  /** Draws an even number of hops from one layer into the other and back, so that the last ends in the one that is kept. */
  takeTurns(hops, draw) {
    this.spare.makeRoom();

    let [now, next] = [this.kept, this.spare];

    for (const hop of hops) {
      draw({ ...hop, u_wax: now.textures[0], u_blocked: now.textures[1] }, next.target);
      [now, next] = [next, now];
    }
  }

  /** Lays down wax along the touches just drawn, or puts a pen's ink or a pencil's lead on top of it. */
  change(simulation, area, { wax: laid, lead, skipping }) {
    if (!laid && !this.isThere) {
      return;
    }

    const wax = laid ?? (lead ? LEAD_ON_WAX : null);
    const ridesOver = wax?.ridesOver ?? 1;

    this.makeRoom();
    simulation.drawGrid(this.program, this.spare.target, area, {
      u_contact: simulation.contactTarget.textures[0],
      u_paper: simulation.paperTarget.textures[0],
      u_paperSurface: simulation.paperSurface.texture,
      u_water: simulation.state.textures[0],
      u_wax: this.kept.textures[0],
      u_blocked: this.kept.textures[1],
      u_page: [simulation.page.width, simulation.page.height],
      u_cell: simulation.cell,
      u_skipping: skipping,
      u_ridesOver: ridesOver,
      u_usualBump: Math.max(findBumpHeight(simulation.graphite.paper, Math.min(simulation.cell, ridesOver / 2), ridesOver), 1e-6),
      u_pushedIn: wax?.pushedIn ?? 0,
      u_fullest: wax?.fullest ?? 0,
      u_onlyOnWax: Boolean(!laid && lead),
      u_yields: wax?.yields ?? 0,
      u_edge: wax?.edge ?? 1,
      u_absorbs: wax?.absorbs ?? [0, 0, 0],
      u_hides: wax?.hides ?? 0,
    });
    simulation.copyTiles(this.spare.textures, this.kept.target, area);
  }
}
