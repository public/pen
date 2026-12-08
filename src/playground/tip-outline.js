import { pressWith } from "../hand/pen-motion.js";
import { highlighter } from "../simulation/highlighter.js";
import { outlineFootprint } from "../simulation/pen-contact.js";
import { PENS } from "../simulation/pens.js";

/** In pixels from the middle. A fine tip is only a few pixels wide, so marks around it help you find it. */
const MARKED_BELOW = 4;
const MARK_GAP = 4;
const MARK_LENGTH = 6;

function drawMarks(reach) {
  const from = reach + MARK_GAP;
  const to = from + MARK_LENGTH;

  return `M${from},0H${to}M${-from},0H${-to}M0,${from}V${to}M0,${-from}V${-to}`;
}

/** Shows the part of the pen that touches the paper, at its true size, in place of the mouse pointer. */
export class TipOutline {
  constructor(element, canvas) {
    this.element = element;
    this.canvas = canvas;
    this.group = element.querySelector("g");
    this.pointer = null;

    for (const type of ["pointerenter", "pointerdown", "pointermove"]) {
      canvas.addEventListener(type, (event) => this.follow(event));
    }

    canvas.addEventListener("pointerleave", () => {
      this.pointer = null;
    });
  }

  /** A finger hides what is under it, so it gets no outline. */
  follow({ pointerType, clientX, clientY }) {
    this.pointer = pointerType === "touch" ? null : { clientX, clientY };
  }

  update({ page, shownView, settings, freehand }) {
    const { canvas, element, group, pointer } = this;

    canvas.parentElement.classList.toggle("showing-tip", pointer !== null);

    if (!pointer) {
      return;
    }

    const bounds = canvas.getBoundingClientRect();
    const pixels = (bounds.width * shownView.zoom) / page.width;
    const medium = settings.highlight ? highlighter : PENS[settings.pen];
    const footprint = medium.footprint(settings, freehand?.down ? freehand.pressure : pressWith(settings, 0));
    const points = outlineFootprint(footprint).map(({ x, y }) => `${(x * pixels).toFixed(2)},${(-y * pixels).toFixed(2)}`);
    const reach = Math.max(footprint.across, footprint.along) * pixels;
    const shape = `M${points.join("L")}Z${reach < MARKED_BELOW ? drawMarks(reach) : ""}`;

    group.setAttribute("transform", `translate(${pointer.clientX - bounds.left} ${pointer.clientY - bounds.top})`);

    if (shape !== this.shape) {
      this.shape = shape;

      for (const path of element.querySelectorAll("path")) {
        path.setAttribute("d", shape);
      }
    }
  }
}
