/** A copy of a drawing, made out of sight at a quality or size of its own. The sheet on screen goes on as it was. */
import { describeScene } from "../renderer/scene-description.js";
import { SceneRenderer } from "../renderer/scene-renderer.js";
import { InkSimulation } from "../simulation/ink-simulation.js";
import { putInkBack, takeInkAsync } from "../simulation/ink-snapshot.js";
import { replaySheet } from "../simulation/sheet-recording.js";

export class FinerSheet {
  constructor(drawing, quality, { transparent = false } = {}) {
    this.drawing = drawing;
    this.quality = quality;
    this.transparent = transparent;
    this.canvas = new OffscreenCanvas(1, 1);
    this.gl = null;
    this.simulation = null;
    this.webGpu = Boolean(drawing.webGpu && typeof navigator !== "undefined" && navigator.gpu);

    if (!this.webGpu) {
      this.useWebGl();
    }
  }

  useWebGl() {
    this.canvas = new OffscreenCanvas(1, 1);
    this.gl = this.canvas.getContext("webgl2", { antialias: false, alpha: this.transparent, powerPreference: "high-performance" });

    if (!this.gl) {
      throw new Error("The graphics card has no room for another sheet");
    }

    this.webGpu = false;
    this.simulation = new InkSimulation(this.gl);
  }

  async useWebGpu() {
    const { createWebGpuContext } = await import("../webgpu/context.js");
    const gl = await createWebGpuContext(this.canvas);

    if (!gl) {
      this.useWebGl();
      return;
    }

    this.gl = gl;
    this.webGpu = true;
    this.simulation = new InkSimulation(gl);
  }

  /** Makes the ink again from its recording. Without one, the ink as it is gets spread over the finer grid. */
  async make(onProgress) {
    if (!this.gl) {
      await this.useWebGpu();
    }

    const { drawing, quality, simulation } = this;

    simulation.setSheet(drawing.page, quality.detail);

    if (drawing.ink) {
      simulation.makePaper(drawing.settings);
      putInkBack(simulation, drawing.ink);
    } else {
      await replaySheet(simulation, drawing.recording, quality, onProgress);
    }

    if (this.gl.isContextLost()) {
      throw new Error("The graphics card ran out of room. Try a lower quality");
    }
  }

  async takeInk() {
    return takeInkAsync(this.simulation);
  }

  chooseLayer() {
    if (this.transparent) {
      return "cutout";
    }

    return this.drawing.settings.surface === "web" ? "on-white" : "everything";
  }

  async drawPicture(width, height) {
    const { canvas, gl, simulation, quality } = this;
    const { settings, lastTool, shownView } = this.drawing;
    const look = { ...settings, ...lastTool };
    const scene = describeScene(look, { view: shownView, scatterTaps: quality.scatterTaps });
    const renderer = new SceneRenderer(gl, () => {});
    const layer = this.chooseLayer();

    canvas.width = width;
    canvas.height = height;
    simulation.updateOptics(null, look);
    renderer.reflectedRoom.update(scene.uniforms);
    await renderer.reflectedRoom.loading;
    renderer.draw(simulation, scene, layer, null);

    if (this.webGpu) {
      const picture = renderer.pictures.get(layer);
      const [pixels] = await gl.readTexturesAsync([{ texture: picture.target.textures[0], x: 0, y: 0, width, height }]);
      const output = new OffscreenCanvas(width, height);
      const context = output.getContext("2d");
      const image = context.createImageData(width, height);

      for (let y = 0; y < height; y += 1) {
        const from = y * width * 4;
        const to = (height - 1 - y) * width * 4;

        for (let x = 0; x < width; x += 1) {
          const source = from + x * 4;
          const target = to + x * 4;
          let red = pixels[source];
          let green = pixels[source + 1];
          let blue = pixels[source + 2];
          let alpha = this.transparent ? pixels[source + 3] : 1;

          // The picture layer holds ink premultiplied by its opacity, as the canvas expects; ImageData is straight.
          if (this.transparent && alpha > 0) {
            red = Math.min(1, red / alpha);
            green = Math.min(1, green / alpha);
            blue = Math.min(1, blue / alpha);
          } else if (this.transparent) {
            red = 0;
            green = 0;
            blue = 0;
          }

          image.data[target] = Math.round(Math.max(0, Math.min(1, red)) * 255);
          image.data[target + 1] = Math.round(Math.max(0, Math.min(1, green)) * 255);
          image.data[target + 2] = Math.round(Math.max(0, Math.min(1, blue)) * 255);
          image.data[target + 3] = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
        }
      }

      context.putImageData(image, 0, 0);

      const blob = await output.convertToBlob({ type: "image/png" });

      if (gl.isContextLost()) {
        throw new Error("The graphics card ran out of room. Try a smaller picture");
      }

      return blob;
    }

    const picture = await canvas.convertToBlob({ type: "image/png" });

    if (gl.isContextLost()) {
      throw new Error("The graphics card ran out of room. Try a smaller picture");
    }

    return picture;
  }

  /** A browser only allows a few of these at a time, and they are large. */
  close() {
    if (this.webGpu && this.gl) {
      this.gl.flushBatch?.();
      this.gl.device?.destroy();
      this.gl = null;
      return;
    }

    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
