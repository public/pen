/**
 * Ink that a wet felt tip lifts off the page and carries along, leaving streaks and darker ends.
 * Only dye that dried on top of the paper comes loose. Dye among the fibres holds, and so does the paste of ball pens.
 */

import { FULLSCREEN_VERTEX, createProgram, createTarget, createTexture, setUniforms } from "./gl.js";

const STRIPS = 64;

/** Shared with the ink's own step, so that the tip gains what the page loses. */
export const LIFTING = `
vec3 liftedDye(vec4 fixedDye, float dosesPerDye, float seconds, float lifting) {
  float loose = clamp(fixedDye.a / max(dot(fixedDye.rgb, vec3(1.0)) * dosesPerDye, 1e-6), 0.0, 1.0);

  return fixedDye.rgb * loose * (1.0 - exp(-seconds * lifting));
}`;

const CARRY_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 o_carried;

uniform sampler2D u_carried;
uniform sampler2D u_contact;
uniform sampler2D u_water;
uniform sampler2D u_fixed;
uniform vec2 u_page;
uniform vec4 u_tip;
uniform vec2 u_tipSize;
uniform vec2 u_moved;
uniform float u_seconds;
uniform float u_lifting;
uniform float u_releasing;
${LIFTING}

const int SAMPLES = 48;

void main() {
  vec2 across = u_tip.zw;
  vec2 along = vec2(-across.y, across.x);
  float strip = (gl_FragCoord.x / ${STRIPS}.0 * 2.0 - 1.0) * u_tipSize.x;
  float advanced = dot(u_moved, along);
  float reach = u_tipSize.y + 0.5 * abs(advanced);
  vec2 slant = across * 0.5 * dot(u_moved, across) * (advanced < 0.0 ? -1.0 : 1.0);
  vec4 gained = vec4(0.0);

  for (int i = 0; i < SAMPLES; i++) {
    float share = (float(i) + 0.5) / float(SAMPLES) * 2.0 - 1.0;
    vec2 uv = (u_tip.xy + across * strip + along * share * reach + slant * share) / u_page + 0.5;
    float dosesPerDye = textureLod(u_water, uv, 0.0).z;
    vec3 lifted = liftedDye(textureLod(u_fixed, uv, 0.0), dosesPerDye, textureLod(u_contact, uv, 0.0).x, u_lifting);

    gained += vec4(lifted, dot(lifted, vec3(1.0)) * dosesPerDye);
  }

  // Dye per area of the tip.
  gained *= reach / u_tipSize.y / float(SAMPLES);
  o_carried = texelFetch(u_carried, ivec2(gl_FragCoord.xy), 0) * exp(-u_seconds * u_releasing) + gained;
}`;

export class FeltTip {
  constructor(gl) {
    this.gl = gl;
    this.program = createProgram(gl, FULLSCREEN_VERTEX, CARRY_FRAGMENT);
    this.carried = this.createStrips();
    this.spare = this.createStrips();
    this.clean();
  }

  createStrips() {
    const { gl } = this;

    return createTarget(gl, [createTexture(gl, STRIPS, 1, gl.RGBA16F, { filter: gl.LINEAR })]);
  }

  clean() {
    const { gl } = this;

    this.ink = null;

    for (const target of [this.carried, this.spare]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }

  /** Call before the ink's own step, while the page still holds what the tip will lift. */
  carry({ page, contact, water, fixed }, touch, seconds, { inkAbsorbance, felt: { lifting, releasing } }) {
    const { gl, program } = this;
    const ink = inkAbsorbance.join();

    // Another colour is another pen, with a clean tip.
    if (this.ink !== ink) {
      this.clean();
      this.ink = ink;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.spare.framebuffer);
    gl.viewport(0, 0, STRIPS, 1);
    gl.useProgram(program.program);
    setUniforms(gl, program, {
      u_carried: this.carried.textures[0],
      u_contact: contact,
      u_water: water,
      u_fixed: fixed,
      u_page: page,
      u_tip: touch.tip,
      u_tipSize: touch.size,
      u_moved: touch.moved,
      u_seconds: seconds,
      u_lifting: lifting,
      u_releasing: releasing,
    });
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    [this.carried, this.spare] = [this.spare, this.carried];
  }
}
