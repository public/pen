import { pressWith } from "../hand/pen-motion.js";
import { highlighter } from "../simulation/highlighter.js";
import { findFootprint, outlineFootprint } from "../simulation/pen-contact.js";
import { PENS } from "../simulation/pens.js";
import { GuideLines } from "./guide-lines.js";

/** In pixels from the middle. A fine tip is only a few pixels wide, so marks around it help you find it. */
const MARKED_BELOW = 4;
/** Marks go by the size at this pressure, or they would come and go within a stroke. */
const USUAL_PRESSURE = 0.5;
const MARK_GAP = 4;
const MARK_LENGTH = 6;

function findReach({ across, along }, pixels) {
  return Math.max(across, along) * pixels;
}

function drawMarks(reach) {
  const from = reach + MARK_GAP;
  const to = from + MARK_LENGTH;

  return `M${from},0H${to}M${-from},0H${-to}M0,${from}V${to}M0,${-from}V${-to}`;
}

/** The part of a pen that touches the paper, at its true size. */
class TipOutline {
  constructor(group) {
    this.group = group;
    this.paths = group.querySelectorAll("path");
    this.shape = "";
  }

  hide() {
    this.group.setAttribute("display", "none");
  }

  /** The place is in pixels from the corner of the stage. */
  show(place, { medium, settings, pressure, turn = 0 }, pixels) {
    const footprint = findFootprint(medium, settings, pressure, turn);
    const marked = findReach(medium.footprint(settings, USUAL_PRESSURE), pixels) < MARKED_BELOW;
    const points = outlineFootprint(footprint).map(({ x, y }) => `${(x * pixels).toFixed(2)},${(-y * pixels).toFixed(2)}`);
    const shape = `M${points.join("L")}Z${marked ? drawMarks(findReach(footprint, pixels)) : ""}`;

    this.group.removeAttribute("display");
    this.group.setAttribute("transform", `translate(${place.x} ${place.y})`);

    if (shape !== this.shape) {
      this.shape = shape;

      for (const path of this.paths) {
        path.setAttribute("d", shape);
      }
    }
  }
}

/** Shows your own pen in place of the mouse pointer, and the pen that writes, draws or replays by itself. */
export class TipOutlines {
  constructor(element, canvas) {
    this.canvas = canvas;
    this.own = new TipOutline(element.querySelector(".own"));
    this.played = new TipOutline(element.querySelector(".played"));
    this.guides = new GuideLines(element.querySelector(".guides"));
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

  update(playground) {
    const bounds = this.canvas.getBoundingClientRect();
    const pixels = (bounds.width * playground.shownView.zoom) / playground.page.width;

    this.showOwn(playground, bounds, pixels);
    this.showPlayed(playground, bounds, pixels);
    this.guides.update(playground, bounds, pixels);
  }

  showOwn({ settings, freehand }, bounds, pixels) {
    const { canvas, own, pointer } = this;

    canvas.parentElement.classList.toggle("showing-own-tip", pointer !== null);

    if (!pointer) {
      own.hide();
      return;
    }

    const medium = settings.highlight ? highlighter : PENS[settings.pen];
    const pressure = freehand?.down ? freehand.pressure : pressWith(settings, 0);

    own.show({ x: pointer.clientX - bounds.left, y: pointer.clientY - bounds.top }, { medium, settings, pressure }, pixels);
  }

  showPlayed({ shownView, tip, isPlayingPen, medium, toolSettings, penPressure, penTurn }, bounds, pixels) {
    const { played } = this;

    if (!isPlayingPen) {
      played.hide();
      return;
    }

    const place = { x: bounds.width / 2 + (tip.x - shownView.x) * pixels, y: bounds.height / 2 - (tip.y - shownView.y) * pixels };

    played.group.classList.toggle("lifted", penPressure === 0);
    played.show(place, { medium, settings: toolSettings, pressure: penPressure, turn: penTurn }, pixels);
  }
}
