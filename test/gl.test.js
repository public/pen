import test from "node:test";
import assert from "node:assert/strict";

import { checkTargetSupport } from "../src/simulation/gl.js";

function fakeGl(status) {
  let next = 0;
  const calls = [];

  return {
    calls,
    TEXTURE_2D: 1,
    TEXTURE_MIN_FILTER: 2,
    TEXTURE_MAG_FILTER: 3,
    TEXTURE_WRAP_S: 4,
    TEXTURE_WRAP_T: 5,
    NEAREST: 6,
    LINEAR: 7,
    CLAMP_TO_EDGE: 8,
    FRAMEBUFFER: 9,
    COLOR_ATTACHMENT0: 10,
    FRAMEBUFFER_COMPLETE: 11,
    createTexture() { const texture = ++next; calls.push(["createTexture", texture]); return texture; },
    bindTexture() {},
    texStorage2D() {},
    texParameteri() {},
    createFramebuffer() { calls.push(["createFramebuffer"]); return "fb"; },
    bindFramebuffer(_target, framebuffer) { calls.push(["bindFramebuffer", framebuffer]); },
    framebufferTexture2D(_target, attachment, _type, texture) { calls.push(["attach", attachment, texture]); },
    drawBuffers(attachments) { calls.push(["drawBuffers", attachments]); },
    checkFramebufferStatus() { calls.push(["check"]); return status; },
    deleteFramebuffer(value) { calls.push(["deleteFramebuffer", value]); },
    deleteTexture(value) { calls.push(["deleteTexture", value]); },
    isContextLost() { return false; },
  };
}

test("a format check uses tiny textures once and cleans up", () => {
  const gl = fakeGl(11);
  checkTargetSupport(gl, [10, 20, 30]);

  assert.deepEqual(gl.calls.filter(([what]) => what === "attach"), [
    ["attach", 10, 1],
    ["attach", 11, 2],
    ["attach", 12, 3],
  ]);
  assert.deepEqual(gl.calls.filter(([what]) => what === "deleteTexture").map(([, texture]) => texture), [1, 2, 3]);
  assert.deepEqual(gl.calls.filter(([what]) => what === "deleteFramebuffer"), [["deleteFramebuffer", "fb"]]);
});

test("an incomplete format combination is reported as a problem", () => {
  const gl = fakeGl(36054);
  assert.throws(() => checkTargetSupport(gl, [10]), /cannot draw to the ink textures/i);
  assert.deepEqual(gl.calls.filter(([what]) => what === "deleteFramebuffer"), [["deleteFramebuffer", "fb"]]);
});
