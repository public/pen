/**
 * The skin of a finger. As it slides, it picks up what comes loose under it, gets dirty, and leaves some of that behind further on. What
 * was on the paper stays where it was, only paler: nothing is pushed along like paint. All numbers are guesses, set by eye.
 */
import { createProgram, createTarget, createTexture, deleteTarget } from "./gl.js";
import { WORKING, countHops } from "./moved-ink.js";
import { WAX_FILM } from "./wax-film.js";
import { GRID_VERTEX } from "./wet-tiles.js";

const TEXELS = 96;
/** How wide the picture of the skin is, in radii. The finger moves a little while it touches, so it is wider than the finger. */
const ROOM = 2.6;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;`;

/** Shared by the skin and the sheet, so that one gains what the other loses. */
const TOUCH = `
${WORKING}
// The middle of the finger, in mm from the middle of the sheet.
uniform vec2 u_at;

// Skin touches unevenly, always in the same places, which leaves streaks.
float gripAt(vec2 p) {
  float side = dot(p - u_at, vec2(-u_direction.y, u_direction.x));
  float skin = 0.55 * unevenness(side * 1.9 + 31.7) + 0.45 * unevenness(side * 6.5 + 67.2);

  return reachAt(p) * (0.25 + 1.5 * skin * skin);
}

// The share that comes along at so much for each mm.
float comesOff(float perMm, float grip) {
  return 1.0 - exp(-perMm * u_strength * grip * u_moved);
}

// The share of what is on the skin that stays on the paper. High places wipe off most, and a thick coat goes sooner than a thin one.
float wipesOff(float load, float paper, float grip) {
  float trail = mix(24.0, 5.0, load / (load + 0.4));

  return 1.0 - exp(-u_moved * grip * (0.3 + 1.4 * paper) / trail);
}`;

const INK_TOUCH = `
${TOUCH}
uniform sampler2D u_skin;
uniform sampler2D u_skinDoses;
uniform sampler2D u_water;
uniform sampler2D u_suspended;
uniform sampler2D u_mobile;
uniform sampler2D u_fixed;
uniform sampler2D u_paper;

// For each mm: of liquid, of what has soaked into wet paper, and of dry ink.
const vec3 LOOSE = vec3(1.4, 0.22, 0.045);

float total(vec3 hues) {
  return dot(hues, vec3(1.0));
}

// Shares of the liquid, of the soaked dye and of the dry dye.
vec3 lifts(vec4 water, float grip) {
  return vec3(comesOff(LOOSE.x, grip), comesOff(LOOSE.z + LOOSE.y * smoothstep(0.05, 0.8, water.y), grip), comesOff(LOOSE.z, grip));
}`;

/** Where a texel of the skin is on the sheet. It is wider than a cell, so it takes in a few of them. */
const ON_SKIN = `
const int TAPS = 3;

vec2 placeOf(int tap) {
  vec2 part = (vec2(float(tap % TAPS), float(tap / TAPS)) + 0.5) / float(TAPS);

  return u_at + ((floor(gl_FragCoord.xy) + part) / ${TEXELS}.0 - 0.5) * u_radius * ${ROOM.toFixed(1)};
}

bool isOnSheet(vec2 p) {
  return abs(p.x) < 0.5 * u_page.x && abs(p.y) < 0.5 * u_page.y;
}`;

export const SKIN_INK_FRAGMENT = `${HEAD}
// Red, green and blue: dye. Alpha: liquid.
layout(location = 0) out vec4 o_skin;
// Red: doses of that dye. Green: how many of them glow.
layout(location = 1) out vec4 o_doses;
${INK_TOUCH}
${ON_SKIN}

void main() {
  vec4 skin = texelFetch(u_skin, ivec2(gl_FragCoord.xy), 0);
  vec4 doses = texelFetch(u_skinDoses, ivec2(gl_FragCoord.xy), 0);
  vec4 gained = vec4(0.0);
  vec4 gainedDoses = vec4(0.0);
  float left = 0.0;

  for (int tap = 0; tap < TAPS * TAPS; tap++) {
    vec2 p = placeOf(tap);

    if (!isOnSheet(p)) {
      continue;
    }

    ivec2 cell = ivec2((p / u_page + 0.5) * vec2(textureSize(u_water, 0)));
    float grip = gripAt(p);
    vec4 water = texelFetch(u_water, cell, 0);
    vec4 suspended = texelFetch(u_suspended, cell, 0);
    vec3 share = lifts(water, grip);
    vec3 dye = suspended.rgb * share.x + texelFetch(u_mobile, cell, 0).rgb * share.y + texelFetch(u_fixed, cell, 0).rgb * share.z;
    float dose = total(dye) * water.z;

    gained += vec4(dye, water.x * share.x);
    gainedDoses += vec4(dose, dose * suspended.a, 0.0, 0.0);
    left += wipesOff(total(skin.rgb), texelFetch(u_paper, cell, 0).r, grip);
  }

  float each = 1.0 / float(TAPS * TAPS);

  o_skin = skin * (1.0 - left * each) + gained * each;
  o_doses = doses * (1.0 - left * each) + gainedDoses * each;
}`;

export const SMEAR_INK_FRAGMENT = `${HEAD}
layout(location = 0) out vec4 o_water;
layout(location = 1) out vec4 o_suspended;
layout(location = 2) out vec4 o_mobile;
layout(location = 3) out vec4 o_fixed;
${INK_TOUCH}

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec2 p = (gl_FragCoord.xy / vec2(textureSize(u_water, 0)) - 0.5) * u_page;
  vec4 water = texelFetch(u_water, here, 0);
  vec4 suspended = texelFetch(u_suspended, here, 0);
  vec4 mobile = texelFetch(u_mobile, here, 0);
  vec4 fixedDye = texelFetch(u_fixed, here, 0);
  float grip = u_moved > 0.0 ? gripAt(p) : 0.0;

  if (grip > 0.0) {
    vec2 onSkin = (p - u_at) / (u_radius * ${ROOM.toFixed(1)}) + 0.5;
    vec4 skin = textureLod(u_skin, onSkin, 0.0);
    vec3 share = lifts(water, grip);
    float left = wipesOff(total(skin.rgb), texelFetch(u_paper, here, 0).r, grip);
    vec2 leftDoses = textureLod(u_skinDoses, onSkin, 0.0).rg * left;
    vec3 leftDye = skin.rgb * left;

    suspended.rgb *= 1.0 - share.x;
    mobile.rgb *= 1.0 - share.y;
    fixedDye *= 1.0 - share.z;

    float doses = water.z * total(suspended.rgb + mobile.rgb + fixedDye.rgb);

    suspended.a = (doses * suspended.a + leftDoses.y) / max(doses + leftDoses.x, 1e-6);
    mobile.rgb += leftDye;
    // Where ink has been stays inked.
    mobile.a = max(mobile.a, min(1.0, total(mobile.rgb) * 3.0));

    if (doses + leftDoses.x > 1e-9) {
      water.z = (doses + leftDoses.x) / max(total(suspended.rgb + mobile.rgb + fixedDye.rgb), 1e-9);
    }

    water.x *= 1.0 - share.x;
    water.w *= 1.0 - share.x;
    // The liquid on the skin only makes the paper damp. A trace is enough for the ink's own step to bind to it what was left here.
    water.y = max(water.y, step(1e-6, total(leftDye)) * min(0.4, 0.03 + skin.a * left * 10.0));
  }

  o_water = water;
  o_suspended = suspended;
  o_mobile = mobile;
  o_fixed = fixedDye;
}`;

const GRAPHITE_TOUCH = `
${TOUCH}
uniform sampler2D u_skin;
uniform sampler2D u_graphite;
uniform sampler2D u_dust;
uniform sampler2D u_paper;

const float LOOSENS = 0.2;
const float LIFTS_DUST = 0.14;
// How much of what comes loose is ground into the paper where it was. The rest stays on the skin.
const float GROUND_IN = 0.45;
// Ground finer, the same graphite covers more paper.
const float FINER = 1.5;
// How much of the graphite under a line of ink the ink holds on to.
const float HELD_BY_INK = 0.8;

float loosens(vec4 graphite, float paper, float grip) {
  return comesOff(LOOSENS * (0.5 + paper), grip) * (1.0 - HELD_BY_INK * graphite.a);
}`;

export const SKIN_GRAPHITE_FRAGMENT = `${HEAD}
// As in the layer of dust: how much there is, and how much of it lay on a gel pen's pigment.
layout(location = 0) out vec4 o_skin;
${GRAPHITE_TOUCH}
${ON_SKIN}

void main() {
  vec4 skin = texelFetch(u_skin, ivec2(gl_FragCoord.xy), 0);
  vec2 gained = vec2(0.0);
  float left = 0.0;

  for (int tap = 0; tap < TAPS * TAPS; tap++) {
    vec2 p = placeOf(tap);

    if (!isOnSheet(p)) {
      continue;
    }

    ivec2 cell = ivec2((p / u_page + 0.5) * vec2(textureSize(u_graphite, 0)));
    float grip = gripAt(p);
    float paper = texelFetch(u_paper, cell, 0).r;
    vec4 graphite = texelFetch(u_graphite, cell, 0);

    gained += graphite.r * loosens(graphite, paper, grip) * FINER * (1.0 - GROUND_IN) * vec2(1.0, graphite.b);
    gained += texelFetch(u_dust, cell, 0).rg * comesOff(LIFTS_DUST, grip);
    left += wipesOff(skin.r, paper, grip);
  }

  float each = 1.0 / float(TAPS * TAPS);

  o_skin = vec4(skin.rg * (1.0 - left * each) + gained * each, 0.0, 0.0);
}`;

export const SMEAR_GRAPHITE_FRAGMENT = `${HEAD}
layout(location = 0) out vec4 o_graphite;
layout(location = 1) out vec4 o_dust;
${GRAPHITE_TOUCH}

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec2 p = (gl_FragCoord.xy / vec2(textureSize(u_graphite, 0)) - 0.5) * u_page;
  vec4 graphite = texelFetch(u_graphite, here, 0);
  vec4 dust = texelFetch(u_dust, here, 0);
  float grip = u_moved > 0.0 ? gripAt(p) : 0.0;

  if (grip > 0.0) {
    float paper = texelFetch(u_paper, here, 0).r;
    float loosened = loosens(graphite, paper, grip);
    vec2 skin = textureLod(u_skin, (p - u_at) / (u_radius * ${ROOM.toFixed(1)}) + 0.5, 0.0).rg;
    vec2 dusty = dust.rg * (1.0 - comesOff(LIFTS_DUST, grip)) + skin * wipesOff(skin.r, paper, grip)
      + graphite.r * loosened * FINER * GROUND_IN * vec2(1.0, graphite.b);

    dust = vec4(dusty, dust.ba);
    graphite = vec4(graphite.rg * (1.0 - loosened), graphite.ba);
  }

  o_graphite = graphite;
  o_dust = dust;
}`;

const WAX_TOUCH = `
${TOUCH}
${WAX_FILM}
uniform sampler2D u_skin;
uniform sampler2D u_skinDoses;
uniform sampler2D u_wax;
uniform sampler2D u_blocked;
uniform sampler2D u_paper;

// Wax is stiff, and little of it comes along.
const float LIFTS_WAX = 0.017;

float leaves(float load, float paper, float grip) {
  return wipesOff(load * 0.4, paper, grip);
}`;

export const SKIN_WAX_FRAGMENT = `${HEAD}
// Red, green and blue: how strongly the wax takes up each colour. Alpha: how much of it there is, in microns.
layout(location = 0) out vec4 o_skin;
// Red: how strongly it scatters light.
layout(location = 1) out vec4 o_doses;
${WAX_TOUCH}
${ON_SKIN}

void main() {
  vec4 skin = texelFetch(u_skin, ivec2(gl_FragCoord.xy), 0);
  float scattering = texelFetch(u_skinDoses, ivec2(gl_FragCoord.xy), 0).r;
  vec4 gained = vec4(0.0);
  float gainedScattering = 0.0;
  float left = 0.0;

  for (int tap = 0; tap < TAPS * TAPS; tap++) {
    vec2 p = placeOf(tap);

    if (!isOnSheet(p)) {
      continue;
    }

    ivec2 cell = ivec2((p / u_page + 0.5) * vec2(textureSize(u_wax, 0)));
    float grip = gripAt(p);
    vec4 wax = texelFetch(u_wax, cell, 0);

    if (wax.a > 0.0005) {
      vec3 absorbs;
      float scatters;
      float share = comesOff(LIFTS_WAX, grip);

      readFilm(wax.rgb, texelFetch(u_blocked, cell, 0).rgb, absorbs, scatters);
      gained += vec4(absorbs, wax.a) * share;
      gainedScattering += scatters * share;
    }

    left += leaves(skin.a, texelFetch(u_paper, cell, 0).r, grip);
  }

  float each = 1.0 / float(TAPS * TAPS);

  o_skin = skin * (1.0 - left * each) + gained * each;
  o_doses = vec4(scattering * (1.0 - left * each) + gainedScattering * each, 0.0, 0.0, 0.0);
}`;

export const SMEAR_WAX_FRAGMENT = `${HEAD}
layout(location = 0) out vec4 o_wax;
layout(location = 1) out vec4 o_blocked;
${WAX_TOUCH}

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec2 p = (gl_FragCoord.xy / vec2(textureSize(u_wax, 0)) - 0.5) * u_page;
  vec4 wax = texelFetch(u_wax, here, 0);
  vec4 blocked = texelFetch(u_blocked, here, 0);
  float grip = u_moved > 0.0 ? gripAt(p) : 0.0;

  if (grip > 0.0) {
    vec2 onSkin = (p - u_at) / (u_radius * ${ROOM.toFixed(1)}) + 0.5;
    vec4 skin = textureLod(u_skin, onSkin, 0.0);
    float left = leaves(skin.a, texelFetch(u_paper, here, 0).r, grip);

    if (wax.a > 0.0005) {
      thin(wax, blocked, comesOff(LIFTS_WAX, grip));
    }

    if (skin.a * left > 1e-5) {
      layOver(wax.rgb, blocked.rgb, skin.rgb * left, textureLod(u_skinDoses, onSkin, 0.0).r * left);
      blocked.a *= wax.a / (wax.a + skin.a * left);
      wax.a += skin.a * left;
    }
  }

  o_wax = wax;
  o_blocked = blocked;
}`;

/** The skin with ink, graphite or wax on it. */
class Skin {
  constructor(gl, formats, skinFragment, smearFragment) {
    this.gl = gl;
    this.formats = formats;
    this.skinProgram = createProgram(gl, GRID_VERTEX, skinFragment);
    this.smearProgram = createProgram(gl, GRID_VERTEX, smearFragment);
    this.now = null;
    this.spare = null;
  }

  wipe() {
    const { gl, formats } = this;

    for (const name of ["now", "spare"]) {
      this[name] ??= createTarget(gl, formats.map((format) => createTexture(gl, TEXELS, TEXELS, format, { filter: gl.LINEAR })));
      gl.bindFramebuffer(gl.FRAMEBUFFER, this[name].framebuffer);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }

  /** Slides on by one hop. `target` is the sheet's. */
  slide(simulation, target, area, uniforms) {
    const { now, spare } = this;
    const all = { ...uniforms, u_skin: now.textures[0], ...(now.textures.length > 1 && { u_skinDoses: now.textures[1] }) };

    simulation.drawWhole(this.skinProgram, spare, { x: 0, y: 0, width: TEXELS, height: TEXELS }, all, [TEXELS, TEXELS]);
    simulation.drawWhole(this.smearProgram, target, area, all);
    [this.now, this.spare] = [spare, now];
  }

  release() {
    for (const target of [this.now, this.spare]) {
      if (target) {
        deleteTarget(this.gl, target);
      }
    }

    this.now = null;
    this.spare = null;
  }
}

/** A stroke cut into an even number of hops, so that two targets can take turns. Each has what the shaders of a finger or rubber need. */
export function listHops(simulation, { from, to, radius, strength }) {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const distance = Math.hypot(dx, dy);
  const hops = countHops(distance, radius);
  const placeAt = (share) => [from.x + dx * share, from.y + dy * share];

  return Array.from({ length: hops }, (_, hop) => ({
    u_paper: simulation.paperTarget.textures[0],
    u_page: [simulation.page.width, simulation.page.height],
    u_path: [...placeAt(hop / hops), ...placeAt((hop + 1) / hops)],
    u_at: placeAt((hop + 0.5) / hops),
    u_direction: [dx / distance, dy / distance],
    u_moved: distance / hops,
    u_seconds: 0,
    u_radius: radius,
    u_strength: strength,
    u_blowing: false,
    u_onlyWet: false,
  }));
}

export class Fingertip {
  constructor(gl) {
    this.ink = new Skin(gl, [gl.RGBA16F, gl.RGBA16F], SKIN_INK_FRAGMENT, SMEAR_INK_FRAGMENT);
    this.graphite = new Skin(gl, [gl.RG16F], SKIN_GRAPHITE_FRAGMENT, SMEAR_GRAPHITE_FRAGMENT);
    this.wax = new Skin(gl, [gl.RGBA16F, gl.RGBA16F], SKIN_WAX_FRAGMENT, SMEAR_WAX_FRAGMENT);
  }

  /** Call at the start of each stroke. With a clean finger, undo and replays always give the same. */
  wipe() {
    this.ink.wipe();
    this.graphite.wipe();
    this.wax.wipe();
  }

  release() {
    this.ink.release();
    this.graphite.release();
    this.wax.release();
  }

  /** Smears the ink, the graphite and the wax in an area along a stroke, in mm from the middle of the sheet. */
  smear(simulation, stroke, area) {
    const { graphite, wax } = simulation;
    const hops = listHops(simulation, stroke);
    const slideInk = (hop) => {
      const [water, suspended, mobile, fixed] = simulation.state.textures;

      this.ink.slide(simulation, simulation.spare, area, { ...hop, u_water: water, u_suspended: suspended, u_mobile: mobile, u_fixed: fixed });
    };

    for (const hop of hops) {
      slideInk(hop);
      [simulation.state, simulation.spare] = [simulation.spare, simulation.state];
    }

    // This one moves nothing, and leaves the same ink in both textures.
    slideInk({ ...hops.at(-1), u_moved: 0 });

    if (graphite.isThere) {
      graphite.takeTurns(hops, (uniforms, target) => this.graphite.slide(simulation, target, area, uniforms));
    }

    if (wax.isThere) {
      wax.takeTurns(hops, (uniforms, target) => this.wax.slide(simulation, target, area, uniforms));
    }
  }
}
