import { drawRuler } from "../ruler.js";

/** Takes pictures of the bench with the renderer, light and paper of the version under test. */
export class Camera {
  /** playground is that version's own, used only to describe the scene. */
  constructor(bench, playground, { SceneRenderer }, { view, width, ruler = true, finer = 1 }) {
    const { page } = bench.simulation;
    const { canvas } = bench.gl;

    this.bench = bench;
    this.playground = playground;
    this.view = view;
    this.ruler = ruler;
    /** Changes to the light, for films that move it. */
    this.light = {};
    this.renderer = new SceneRenderer(bench.gl, () => {});

    // Even numbers of pixels, as films need.
    canvas.width = Math.round(width / 2) * 2;
    canvas.height = Math.round((canvas.width * page.height) / page.width / 2) * 2;
    this.picture = new OffscreenCanvas(canvas.width, canvas.height);
    this.context = this.picture.getContext("2d", { willReadFrequently: true, alpha: false });
    this.context.imageSmoothingQuality = "high";

    // Drawn larger and then shrunk, so fine grain does not shimmer when the camera moves.
    canvas.width *= finer;
    canvas.height *= finer;
  }

  async waitForRoom() {
    const { reflectedRoom } = this.renderer;

    for (let waited = 0; this.bench.settings.room === "studio" && reflectedRoom && !reflectedRoom.photo; waited += 50) {
      if (waited > 10_000) {
        throw new Error("The room photo did not load");
      }

      this.draw();
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  draw() {
    const { simulation, settings } = this.bench;
    const scene = this.playground.describeScene.call({ settings: { ...settings, ...this.light }, shownView: this.view, quality: this.playground.quality, freshSheet: null });

    simulation.updateOptics(null, settings);
    this.renderer.draw(simulation, scene, "everything", null);
  }

  /** The picture as rows of RGBA from the top. */
  take() {
    const { width, height } = this.picture;

    this.draw();
    this.context.drawImage(this.bench.gl.canvas, 0, 0, width, height);

    if (this.ruler) {
      drawRuler(this.picture, (width * this.view.zoom) / this.bench.simulation.page.width);
    }

    return this.context.getImageData(0, 0, width, height).data;
  }
}
