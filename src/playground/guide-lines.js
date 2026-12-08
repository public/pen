/** Thin lines over the page that show where ink is about to go. They are not part of the drawing. */
export class GuideLines {
  constructor(group) {
    this.paths = group.querySelectorAll("path");
    this.shape = "";
  }

  update({ freehand, shownView }, bounds, pixels) {
    const guides = freehand?.calligraphy?.listGuides() ?? [];
    let shape = "";

    for (const points of guides) {
      const places = points.map(({ x, y }) => `${(bounds.width / 2 + (x - shownView.x) * pixels).toFixed(1)},${(bounds.height / 2 - (y - shownView.y) * pixels).toFixed(1)}`);

      shape += `M${places.join("L")}`;
    }

    if (shape !== this.shape) {
      this.shape = shape;

      for (const path of this.paths) {
        path.setAttribute("d", shape);
      }
    }
  }
}
