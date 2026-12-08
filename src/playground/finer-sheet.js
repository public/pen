/** A copy of a drawing, made out of sight at a quality or size of its own. The sheet on screen goes on as it was. */
import { describeScene } from "../renderer/scene-description.js";
import { SceneRenderer } from "../renderer/scene-renderer.js";
import { InkSimulation } from "../simulation/ink-simulation.js";
import { putInkBack, takeInk } from "../simulation/ink-snapshot.js";
import { replaySheet } from "../simulation/sheet-recording.js";

export class FinerSheet {
  constructor(drawing, quality, { transparent = false } = {}) {
    this.drawing = drawing;
    this.quality = quality;
    this.transparent = transparent;
    this.canvas = new OffscreenCanvas(1, 1);
    this.gl = this.canvas.getContext("webgl2", { antialias: false, alpha: transparent, powerPreference: "high-performance" });

    if (!this.gl) {
      throw new Error("The graphics card has no room for another sheet");
    }

    this.simulation = new InkSimulation(this.gl);
  }

  /** Makes the ink again from its recording. Without one, the ink as it is gets spread over the finer grid. */
  async make(onProgress) {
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

  takeInk() {
    return takeInk(this.simulation);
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

    canvas.width = width;
    canvas.height = height;
    simulation.updateOptics(null, look);
    renderer.reflectedRoom.update(scene.uniforms);
    await renderer.reflectedRoom.loading;
    renderer.draw(simulation, scene, this.chooseLayer(), null);

    const picture = await canvas.convertToBlob({ type: "image/png" });

    if (gl.isContextLost()) {
      throw new Error("The graphics card ran out of room. Try a smaller picture");
    }

    return picture;
  }

  /** A browser only allows a few of these at a time, and they are large. */
  close() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
