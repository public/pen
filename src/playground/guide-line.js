/** A thin line where the pointer really went, to compare with the neatened ink. It fades once the line is done. */
export class GuideLine {
  constructor(element) {
    this.line = element.querySelector("polyline");
    this.shown = "";
  }

  update({ canvas, page, shownView, freehand }) {
    const path = freehand?.motion.pointerPath ?? [];
    const pixels = (canvas.clientWidth * shownView.zoom) / page.width;
    const points = path
      .map(({ x, y }) => `${(canvas.clientWidth / 2 + (x - shownView.x) * pixels).toFixed(1)},${(canvas.clientHeight / 2 - (y - shownView.y) * pixels).toFixed(1)}`)
      .join(" ");

    this.line.classList.toggle("done", !freehand?.down);

    if (points !== this.shown) {
      this.line.setAttribute("points", points);
      this.shown = points;
    }
  }
}
