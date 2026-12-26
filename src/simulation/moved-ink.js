/**
 * Ink moved by breath or by the tip of a pencil. A pencil only drags what is wet. Breath first loosens ink that has soaked in or dried, or
 * there would be nothing left to move a second after writing. Real dry ink holds on better than this. The numbers here are guesses, set by
 * eye. What a finger does is in fingertip.js, except that pigment on top of the paper wears off here.
 */
import { createProgram } from "./gl.js";
import { USUAL_DOSE } from "./ink-properties.js";
import { GRID_VERTEX } from "./wet-tiles.js";

/** The furthest that ink moves in one go, as a share of the radius. Further, and it would jump over what lies between. */
const LONGEST_HOP = 0.25;
const MOST_HOPS = 24;
/** Mm a second, in the middle of the breath. */
const BREATH_SPEED = 55;

/** How strongly a finger, a rubber or breath acts at a place, and how much of the ink there it loosens. */
export const WORKING = `
uniform vec2 u_page;
uniform vec4 u_path;
uniform vec2 u_direction;
uniform float u_moved;
uniform float u_seconds;
uniform float u_radius;
uniform float u_strength;
uniform bool u_blowing;
uniform bool u_onlyWet;

float unevenness(float place) {
  vec2 ends = fract(sin(vec2(floor(place), floor(place) + 1.0) * 127.1) * 43758.5453);

  return mix(ends.x, ends.y, smoothstep(0.0, 1.0, fract(place)));
}

float reachAt(vec2 p) {
  vec2 along = u_path.zw - u_path.xy;
  float t = clamp(dot(p - u_path.xy, along) / max(dot(along, along), 1e-6), 0.0, 1.0);
  float away = length(p - u_path.xy - along * t) / u_radius;

  // A fingertip presses almost evenly, and breath fades towards its sides.
  return 1.0 - smoothstep(u_blowing ? 0.1 : 0.6, 1.0, away);
}

float loosenedShare(vec2 p) {
  float work = u_blowing ? 3.0 * u_seconds : 0.045 * u_moved;

  return 1.0 - exp(-work * u_strength * reachAt(p));
}`;

export const MOVE_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) out vec4 o_water;
layout(location = 1) out vec4 o_suspended;
layout(location = 2) out vec4 o_mobile;
layout(location = 3) out vec4 o_fixed;

uniform sampler2D u_water;
uniform sampler2D u_suspended;
uniform sampler2D u_mobile;
uniform sampler2D u_fixed;
uniform sampler2D u_paper;
${WORKING}

float total(vec3 hues) {
  return dot(hues, vec3(1.0));
}

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec2 size = vec2(textureSize(u_water, 0));
  vec2 p = (gl_FragCoord.xy / size - 0.5) * u_page;
  vec4 water = texelFetch(u_water, here, 0);
  vec4 suspended = texelFetch(u_suspended, here, 0);
  vec4 mobile = texelFetch(u_mobile, here, 0);
  vec4 fixedDye = texelFetch(u_fixed, here, 0);
  float reach = reachAt(p);

  o_water = water;
  o_suspended = suspended;
  o_mobile = mobile;
  o_fixed = fixedDye;

  if (reach <= 0.0 || u_moved <= 0.0) {
    return;
  }

  float paper = texelFetch(u_paper, here, 0).r;
  float side = dot(p, vec2(-u_direction.y, u_direction.x));
  float hop = u_moved;
  // How many mm of ink trail behind, from skin that touches unevenly and paper that catches it.
  float trail;

  if (u_blowing) {
    // Ink runs furthest where most has gathered, so it goes out in runs that wander a little.
    float wander = 0.8 * sin(0.45 * dot(p, u_direction)) + side;
    float runs = 0.6 * unevenness(wander * 0.7 + 31.4) + 0.4 * unevenness(wander * 2.1 + 5.7);

    hop *= reach * (0.1 + 2.2 * runs * runs);
    trail = 9.0;
  } else {
    float skin = 0.6 * unevenness(side * 1.7 + 11.7) + 0.4 * unevenness(side * 6.0 + 47.2);

    // The grain holds some of it back, or whole lines would move along unchanged.
    hop *= 0.4 + 1.2 * paper;
    trail = 7.0 * u_strength * reach * (0.35 + 1.3 * skin) * (0.6 + 0.8 * paper);
  }

  // The same trail however many hops it takes.
  float share = exp(-hop / max(trail, 1e-3));
  vec2 from = (p - u_direction * hop) / u_page * size + 0.5 * size - 0.5;
  ivec2 corner = ivec2(floor(from));
  ivec2 limit = ivec2(size) - 1;
  vec2 f = fract(from);
  vec4 liquid = vec4(0.0);
  vec3 afloat = vec3(0.0);
  vec3 soaked = vec3(0.0);
  // Of the dye afloat, and of the dye that has soaked in.
  vec2 doses = vec2(0.0);
  vec2 glowing = vec2(0.0);

  for (int i = 0; i < 4; i++) {
    ivec2 step = ivec2(i & 1, i >> 1);
    ivec2 there = clamp(corner + step, ivec2(0), limit);
    vec2 near = mix(1.0 - f, f, vec2(step));
    float weight = near.x * near.y;
    vec4 otherWater = texelFetch(u_water, there, 0);
    vec4 otherAfloat = texelFetch(u_suspended, there, 0);
    vec4 otherSoaked = texelFetch(u_mobile, there, 0);
    vec2 otherDoses = weight * otherWater.z * vec2(total(otherAfloat.rgb), total(otherSoaked.rgb));

    liquid += weight * vec4(otherWater.xyw, otherSoaked.a);
    afloat += weight * otherAfloat.rgb;
    soaked += weight * otherSoaked.rgb;
    doses += otherDoses;
    glowing += otherDoses * otherAfloat.a;
  }

  // A hard tip pushes liquid along, but only a little of what has soaked into damp paper.
  float sunk = share * (u_onlyWet ? 0.35 * smoothstep(0.1, 0.8, max(water.y, liquid.y)) : 1.0);
  vec2 shares = vec2(share, sunk);
  float dosesHere = water.z * (total(fixedDye.rgb) + dot(1.0 - shares, vec2(total(suspended.rgb), total(mobile.rgb))));

  suspended.rgb = mix(suspended.rgb, afloat, share);
  mobile.rgb = mix(mobile.rgb, soaked, sunk);
  water.xyw = mix(water.xyw, liquid.xyz, vec3(share, sunk, share));
  // Where ink has been stays inked.
  mobile.a = max(mobile.a, (u_onlyWet ? max(sunk, share * smoothstep(0.0, 0.02, liquid.x)) : share) * liquid.w);
  suspended.a = (dosesHere * suspended.a + dot(shares, glowing)) / max(dosesHere + dot(shares, doses), 1e-6);
  water.z = (dosesHere + dot(shares, doses)) / max(total(suspended.rgb + mobile.rgb + fixedDye.rgb), 1e-9);

  float loosened = u_onlyWet ? 0.0 : loosenedShare(p);
  vec3 loose = fixedDye.rgb * loosened;

  fixedDye *= 1.0 - loosened;

  if (u_blowing) {
    loose += mobile.rgb * loosened;
    mobile.rgb *= 1.0 - loosened;
    suspended.rgb += loose;
    water.x += total(loose) * water.z * ${USUAL_DOSE.toFixed(3)};
    water.w = max(water.w, min(1.0, total(loose) * 20.0) * mobile.a);
  }

  o_water = water;
  o_suspended = suspended;
  o_mobile = mobile;
  o_fixed = fixedDye;
}`;

/** Pigment that lies on top wears off. What moves is its dye, which has the same colour. */
export const WEAR_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) out vec4 o_first;
layout(location = 1) out vec4 o_second;
layout(location = 2) out vec4 o_third;

uniform sampler2D u_water;
${WORKING}

void main() {
  vec2 p = (gl_FragCoord.xy / vec2(textureSize(u_water, 0)) - 0.5) * u_page;
  vec4 worn = vec4(loosenedShare(p));

  if (u_onlyWet) {
    float film = texelFetch(u_water, ivec2(gl_FragCoord.xy), 0).x;

    worn = vec4((1.0 - exp(-1.5 * u_moved)) * reachAt(p) * smoothstep(0.004, 0.04, film));
  }

  o_first = worn;
  o_second = worn;
  o_third = worn;
}`;

/** How far breath of this strength, from 0 to 2, carries ink in this time, in mm. */
export function findBlownDistance(strength, seconds) {
  return BREATH_SPEED * strength * seconds;
}

/** An even number of hops that together go this far. */
export function countHops(distance, radius) {
  return 2 * Math.min(MOST_HOPS / 2, Math.max(1, Math.ceil(distance / (radius * LONGEST_HOP) / 2)));
}

export class InkMover {
  constructor(gl) {
    this.gl = gl;
    this.program = createProgram(gl, GRID_VERTEX, MOVE_FRAGMENT);
    this.wearProgram = createProgram(gl, GRID_VERTEX, WEAR_FRAGMENT);
  }

  /**
   * Moves the ink along a stroke, in mm from the middle of the sheet. Returns the box it changed, or null.
   * `isBlown` ink keeps going the way the stroke points; otherwise it goes as far as the finger does.
   */
  move(simulation, { from, to, radius, strength, seconds, isBlown = false, isSmeared = false, onlyWet = false }) {
    const { gl } = this;
    const { page } = simulation;
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const travelled = Math.hypot(dx, dy);

    if (travelled < 1e-4 || !(strength > 0)) {
      return null;
    }

    const distance = isBlown ? findBlownDistance(strength, seconds) : travelled;
    const hops = countHops(isBlown ? distance * 2 : distance, radius);
    const room = radius + (isBlown ? distance * 2.5 : 0) + simulation.cell * 2;
    const box = { left: Math.min(from.x, to.x) - room, right: Math.max(from.x, to.x) + room, bottom: Math.min(from.y, to.y) - room, top: Math.max(from.y, to.y) + room };
    const area = simulation.findCells(box);

    if (!area) {
      return null;
    }

    const working = { u_page: [page.width, page.height], u_direction: [dx / travelled, dy / travelled], u_radius: radius, u_strength: strength, u_blowing: isBlown, u_onlyWet: onlyWet };

    if (simulation.hasCover) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      simulation.drawWhole(this.wearProgram, simulation.cover.target, area, {
        ...working, u_water: simulation.state.textures[0], u_path: [from.x, from.y, to.x, to.y], u_moved: distance, u_seconds: seconds,
      });
      gl.disable(gl.BLEND);
    }

    if (isSmeared) {
      simulation.fingertip.smear(simulation, { from, to, radius, strength }, area);
      return box;
    }

    // The last one moves nothing, and leaves the same ink in both textures.
    for (let hop = 0; hop <= hops; hop += 1) {
      const [water, suspended, mobile, fixed] = simulation.state.textures;
      const [start, end] = isBlown ? [0, 1] : [hop / hops, (hop + 1) / hops];

      simulation.drawWhole(this.program, simulation.spare, area, {
        ...working,
        u_water: water,
        u_suspended: suspended,
        u_mobile: mobile,
        u_fixed: fixed,
        u_paper: simulation.paperTarget.textures[0],
        u_path: [from.x + dx * start, from.y + dy * start, from.x + dx * end, from.y + dy * end],
        u_moved: hop < hops ? distance / hops : 0,
        u_seconds: seconds / hops,
      });

      if (hop < hops) {
        [simulation.state, simulation.spare] = [simulation.spare, simulation.state];
      }
    }

    return box;
  }
}
