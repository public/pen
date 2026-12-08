/** A thin line from the pen to the pointer, where the ink has yet to follow. */
export class GuideLine {
  constructor(element) {
    this.line = element.querySelector("polyline");
    this.shown = "";
  }

  update({ canvas, page, shownView, freehand }) {
    const ahead = freehand?.down ? freehand.motion.ahead : [];
    const pixels = (canvas.clientWidth * shownView.zoom) / page.width;
    const points = ahead
      .map(({ x, y }) => `${(canvas.clientWidth / 2 + (x - shownView.x) * pixels).toFixed(1)},${(canvas.clientHeight / 2 - (y - shownView.y) * pixels).toFixed(1)}`)
      .join(" ");

    if (points !== this.shown) {
      this.line.setAttribute("points", points);
      this.shown = points;
    }
  }
}
