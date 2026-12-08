/**
 * A sheet on a soft mat, pushed down by a hard ball. The sheet and the mat push back until they carry the load, which spreads the dip well past
 * the ball. Behind the ball the sheet springs up again, and only what was bent past its elastic limit stays.
 * Going over a groove again as hard does not deepen it, and two grooves close together pull down the paper between them.
 */
import { createProgram, createTarget, createTexture, deleteTarget, setUniforms } from "./gl.js";
import { findThickness } from "./ink-properties.js";

/** Bends are far wider than ink cells. Reading this grid smoothly also rounds off any fold sharper than a sheet can make. */
const CELL_MM = 0.2;

/** N per mm². Typical of office paper, between its two directions. It gives an 80 g sheet the stiffness of 0.3 mN·m that is usual for one. */
const ELASTIC_MODULUS = 3000;
const POISSON_RATIO = 0.3;
/** N per mm² for each mm down. A pad of paper or a craft mat. A guess. */
const MAT_STIFFNESS = 3;
/** N, pressing as hard as you can. A guess. */
const HARDEST_PUSH = 8;
/** How far the surface of the sheet stretches before it no longer springs back. Office paper tears at 0.018 to 0.047. A guess. */
const ELASTIC_STRAIN = 0.004;
/**
 * A sheet bent further than its own thickness has to stretch, and then resists far more. A round plate that only springs has about 0.4.
 * Paper past its limit gives more easily: braille stands 0.5 mm high on dots 1.5 mm wide. How much more is a guess.
 */
const STRETCH_RESISTANCE = 0.08;
/** The load spreads over part of the ball. A guess. */
const BALL_SHARE = 0.4;

/** Everything in mm. */
const SPRINGINESS = `
// Of what went past the elastic limit, the share that stays. A guess.
const float STAYS = 0.7;

// The shape of a plate on a springy bed under a point load, within 0.03 of the exact one.
float dipShape(float distance, float reach) {
  float q = distance / reach;

  return exp(-0.46 * (pow(q * q + 0.05, 0.75) - 0.1057));
}

// Paper has no sharp limit, so it starts to give gradually.
float staysBent(float pressed, float limit) {
  float past = max(pressed - limit, 0.0);

  return STAYS * past * past / (past + limit);
}`;

/** The dip under the ball, for anything that shows the sheet. Needs u_pressing: the place, depth and reach, and u_elasticLimit. */
export const SPRINGING_DIP = `
uniform vec4 u_pressing;
uniform float u_elasticLimit;
${SPRINGINESS}

// The part of the dip that goes with the ball.
float springingDip(vec2 point) {
  if (u_pressing.z <= 0.0) {
    return 0.0;
  }

  float pressed = u_pressing.z * dipShape(length(point - u_pressing.xy), u_pressing.w);

  return pressed - staysBent(pressed, u_elasticLimit);
}`;

const BEND_VERTEX = `#version 300 es
layout(location = 0) in vec4 a_press;
uniform vec2 u_page;
out vec2 v_offset;
flat out vec2 v_dip;

void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;

  v_offset = corner * a_press.w * 5.0;
  v_dip = a_press.zw;
  gl_Position = vec4((a_press.xy + v_offset) / (u_page * 0.5), 0.0, 1.0);
}`;

const BEND_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_offset;
flat in vec2 v_dip;
uniform float u_elasticLimit;
out vec4 o_bend;
${SPRINGINESS}

void main() {
  o_bend = vec4(staysBent(v_dip.x * dipShape(length(v_offset), v_dip.y), u_elasticLimit));
}`;

/** How a sheet gives way to a ball of this radius, in mm and N. */
export function describeBending({ paperWeight, softness, impression }, ballRadius) {
  const thickness = findThickness(paperWeight);
  const stiffness = (ELASTIC_MODULUS * thickness ** 3) / (12 * (1 - POISSON_RATIO ** 2));
  const naturalReach = (stiffness / MAT_STIFFNESS) ** 0.25;
  const reach = Math.hypot(naturalReach, BALL_SHARE * ballRadius);

  return {
    thickness,
    reach,
    // How far a full push would bend a sheet that could not stretch. At the usual softness, the last part is 1.
    fullDip: ((HARDEST_PUSH * impression) / (8 * Math.sqrt(stiffness * MAT_STIFFNESS))) * (naturalReach / reach) ** 2 * (0.4 + 1.7 * softness),
    // The middle of the dip curves by about 0.7 of its depth over its reach squared.
    elasticLimit: (ELASTIC_STRAIN * reach ** 2) / (0.7 * (thickness / 2)),
  };
}

/** How far down the ball goes before the sheet and the mat carry it. */
export function findDip({ fullDip, thickness }, pressure) {
  const unstretched = fullDip * pressure;
  const resistance = STRETCH_RESISTANCE / thickness ** 2;
  let dip = Math.min(unstretched, Math.cbrt(unstretched / resistance));

  for (let round = 0; round < 6; round += 1) {
    dip -= (dip + resistance * dip ** 3 - unstretched) / (1 + 3 * resistance * dip ** 2);
  }

  return dip;
}

export class BentSheet {
  constructor(gl) {
    this.gl = gl;
    this.program = createProgram(gl, BEND_VERTEX, BEND_FRAGMENT);
    this.array = gl.createVertexArray();
    this.buffer = gl.createBuffer();
    this.page = null;
    this.isBent = false;
    this.target = this.createTarget(1, 1);
    this.lift();

    gl.bindVertexArray(this.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.bindVertexArray(null);
  }

  createTarget(width, height) {
    const { gl } = this;

    this.width = width;
    this.height = height;

    return createTarget(gl, [createTexture(gl, width, height, gl.R16F, { filter: gl.LINEAR })]);
  }

  /** Makes the sheet flat. It takes up a single cell until something bends it. */
  flatten(page) {
    this.page = page;
    this.lift();

    if (this.isBent) {
      deleteTarget(this.gl, this.target);
      this.target = this.createTarget(1, 1);
      this.isBent = false;
    }
  }

  /** Call before drawing into the target. */
  makeRoom() {
    if (!this.isBent) {
      deleteTarget(this.gl, this.target);
      this.target = this.createTarget(Math.round(this.page.width / CELL_MM), Math.round(this.page.height / CELL_MM));
      this.isBent = true;
    }
  }

  /** The ball has left the sheet, which springs back. */
  lift() {
    this.pressing = [0, 0, 0, 1];
    this.elasticLimit = 1;
  }

  /** Takes every place the ball has been since the last call, with how hard it pressed there. */
  press(touches, bending) {
    const { gl, page } = this;
    const { reach, elasticLimit } = bending;
    const dips = touches.flatMap(({ x, y, pressure }) => [x, y, findDip(bending, pressure), reach]);

    this.makeRoom();
    this.pressing = dips.slice(-4);
    this.elasticLimit = elasticLimit;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target.framebuffer);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.program.program);
    setUniforms(gl, this.program, { u_page: [page.width, page.height], u_elasticLimit: elasticLimit });
    gl.bindVertexArray(this.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dips), gl.STREAM_DRAW);
    // Paper that has given way only gives further under a harder push.
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, touches.length);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  /** For shaders that show the sheet. */
  describe() {
    return { u_bent: this.target.textures[0], u_isBent: this.isBent, u_pressing: this.pressing, u_elasticLimit: this.elasticLimit };
  }
}
