import { createTexture } from "./gl.js";
import { layOutHandwriting } from "./handwriting.js";

/** Only ever seen blurred through the sheet, so plain lines will do and need not be fine. */
const TEXELS_PER_MM = 16;
const SEED = 41;
const TEXT =
  "We walked along the river until the rain stopped, then found a small cafe by the bridge. " +
  "The coffee was awful but nobody minded. I wrote most of this at the corner table, waiting for the train. " +
  "Tell everyone I said hello, and that I will write again when we get to the coast.";

/** A broad edge leaves a thin line along itself and a wide one across. */
function measureLine(direction, { nibWidth, stub, nibAngle }) {
  const across = direction - (nibAngle * Math.PI) / 180;

  return nibWidth * Math.hypot(Math.sin(across), (1 - 0.8 * stub) * Math.cos(across));
}

/** What someone wrote on the other side of the sheet, as it lies when seen from this side. Red is how much ink there is. */
export class BackOfPage {
  constructor(gl) {
    this.gl = gl;
    this.texture = createTexture(gl, 1, 1, gl.RGBA8);
    this.writtenFor = "";
  }

  write(page, settings) {
    const { letterSize, lineSpacing, slant, variation, joined, nibWidth, stub, nibAngle } = settings;
    const writtenFor = JSON.stringify([page, letterSize, lineSpacing, slant, variation, joined, nibWidth, stub, nibAngle]);

    if (writtenFor === this.writtenFor) {
      return;
    }

    this.writtenFor = writtenFor;

    const canvas = document.createElement("canvas");

    canvas.width = Math.round(page.width * TEXELS_PER_MM);
    canvas.height = Math.round(page.height * TEXELS_PER_MM);

    const context = canvas.getContext("2d");

    context.fillStyle = "#000";
    context.fillRect(0, 0, canvas.width, canvas.height);
    // Textures start at the bottom, so this is upside down on the canvas. Left and right swap as the page is turned over.
    context.setTransform(-TEXELS_PER_MM, 0, 0, TEXELS_PER_MM, canvas.width / 2, canvas.height / 2);
    context.strokeStyle = "#fff";
    context.lineCap = "round";

    for (const { xs, ys, word } of layOutHandwriting(TEXT, settings, page, SEED)) {
      // Large writing is shrunk to fit the page, and would clog if its lines stayed as wide.
      const shrunk = word.xHeight / letterSize;

      for (let index = 1; index < xs.length; index += 1) {
        const direction = Math.atan2(ys[index] - ys[index - 1], xs[index] - xs[index - 1]);

        context.beginPath();
        context.lineWidth = measureLine(direction, settings) * shrunk;
        context.moveTo(xs[index - 1], ys[index - 1]);
        context.lineTo(xs[index], ys[index]);
        context.stroke();
      }
    }

    const { gl } = this;

    gl.deleteTexture(this.texture);
    this.texture = createTexture(gl, canvas.width, canvas.height, gl.RGBA8, { filter: gl.LINEAR, mipmaps: true });
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
}
