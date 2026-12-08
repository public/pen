import { createProgram, createTarget, createTexture, deleteTarget } from "./gl.js";
import { TOUCHING } from "./pen-contact.js";
import { GRID_VERTEX } from "./wet-tiles.js";

const WRITE_OVER_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) out vec4 o_first;
layout(location = 1) out vec4 o_second;
layout(location = 2) out vec4 o_third;
layout(location = 3) out vec4 o_fourth;

uniform sampler2D u_contact;
uniform sampler2D u_paper;
uniform float u_skipping;
${TOUCHING}

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec4 contact = texelFetch(u_contact, here, 0);

  if (contact.x <= 0.0) {
    discard;
  }

  vec4 touched = vec4(contact.a * touchingShare(contact, texelFetch(u_paper, here, 0).r, u_skipping));

  o_first = touched;
  o_second = touched;
  o_third = touched;
  o_fourth = touched;
}`;

/**
 * Values that ink on the sheet keeps once another pen is in use. Each cell holds them times the share of it that keeps them, which is
 * the alpha. The rest follows the pen in use.
 */
export class KeptLayer {
  /** Takes up to four texture formats. */
  constructor(gl, formats) {
    this.gl = gl;
    this.formats = formats;
    this.target = null;
    this.writeOverProgram = createProgram(gl, GRID_VERTEX, WRITE_OVER_FRAGMENT);
  }

  get textures() {
    return this.target.textures;
  }

  /** Makes room for a grid of another size. `copy` draws the old textures into a target. */
  resize(width, height, copy) {
    const { gl, target } = this;

    this.target = createTarget(gl, this.formats.map((format) => createTexture(gl, width, height, format)));

    if (target) {
      copy(target.textures, this.target);
      deleteTarget(gl, target);
    }
  }

  clear() {
    const { gl } = this;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target.framebuffer);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** Adds values where none are kept yet. */
  fill(simulation, program, area, uniforms) {
    const { gl } = this;

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE);
    simulation.drawGrid(program, this.target, area, uniforms);
    gl.disable(gl.BLEND);
  }

  /** New ink brings its own values where the pen touches. */
  writeOver(simulation, area, delivery) {
    const { gl } = this;

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    simulation.drawGrid(this.writeOverProgram, this.target, area, {
      u_contact: simulation.contactTarget.textures[0],
      u_paper: simulation.paperTarget.textures[0],
      u_skipping: delivery.skipping,
    });
    gl.disable(gl.BLEND);
  }
}
