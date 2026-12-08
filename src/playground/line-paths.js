const SVG = "http://www.w3.org/2000/svg";
/** Widest first, so that each can be seen on top of the last. */
const KINDS = ["ink", "spring", "mouse"];

function writePoints(points) {
  return points.map(({ x, y }) => `${x.toFixed(3)},${y.toFixed(3)}`).join(" ");
}

/** Shows how each line drawn by hand got from the mouse to the ink, in place of the ink itself. */
export class LinePaths {
  constructor(element, stage) {
    this.element = element;
    this.stage = stage;
    this.group = element.querySelector("g");
    /** The lines on show, with what has been drawn of each. */
    this.shown = new Map();
  }

  update({ canvas, page, shownView, linePaths, settings }) {
    const showing = settings.showPaths && settings.content === "freehand";

    this.stage.classList.toggle("showing-paths", showing);

    if (!showing) {
      return;
    }

    const pixels = (canvas.clientWidth * shownView.zoom) / page.width;
    const left = canvas.clientWidth / 2 - shownView.x * pixels;
    const top = canvas.clientHeight / 2 + shownView.y * pixels;

    this.group.setAttribute("transform", `matrix(${pixels} 0 0 ${-pixels} ${left} ${top})`);

    for (const [line, { elements }] of this.shown) {
      if (!linePaths.includes(line)) {
        for (const element of Object.values(elements)) {
          element.remove();
        }

        this.shown.delete(line);
      }
    }

    for (const line of linePaths) {
      this.show(line);
    }
  }

  show(line) {
    if (!this.shown.has(line)) {
      const elements = {};

      for (const kind of KINDS) {
        elements[kind] = document.createElementNS(SVG, "polyline");
        elements[kind].setAttribute("class", kind);
        this.group.append(elements[kind]);
      }

      this.shown.set(line, { elements, counts: {} });
    }

    const { elements, counts } = this.shown.get(line);

    for (const kind of KINDS) {
      if (counts[kind] !== line[kind].length) {
        counts[kind] = line[kind].length;
        elements[kind].setAttribute("points", writePoints(line[kind]));
      }
    }
  }
}
