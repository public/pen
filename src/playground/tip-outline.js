import { pressWith } from "../hand/pen-motion.js";
import { findFootprint, outlineFootprint } from "../simulation/pen-contact.js";
import { PointerConditioner, orientationFromPointer } from "../hand/pointer-conditioning.js";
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

/** A needle from the centre along the nib edge so its rotation stays visible even for a round tip. */
function drawOrientation(angle, reach) {
  const length = Math.max(reach + MARK_GAP + MARK_LENGTH, MARK_GAP + MARK_LENGTH);
  const x = Math.cos(angle) * length;
  const y = -Math.sin(angle) * length;

  return `M0,0L${x.toFixed(2)},${y.toFixed(2)}`;
}

/** What the tool in use reaches. Water and blow are no pens, and reach as far as their radius says. */
export function findOwnFootprint(medium, settings, pressure, turn) {
  if (settings.wetTool === "water" || settings.wetTool === "blow") {
    return { across: settings.wetRadius, along: settings.wetRadius, angle: 0, isRound: true };
  }

  return findFootprint(medium, settings, pressure, turn);
}

/** The part of a tool that touches the paper, at its true size. */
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
    const footprint = findOwnFootprint(medium, settings, pressure, turn);
    const marked = findReach(footprint.isRound ? footprint : medium.footprint(settings, USUAL_PRESSURE), pixels) < MARKED_BELOW;
    const points = outlineFootprint(footprint).map(({ x, y }) => `${(x * pixels).toFixed(2)},${(-y * pixels).toFixed(2)}`);
    const reach = findReach(footprint, pixels);
    const shape = `M${points.join("L")}Z${marked ? drawMarks(reach) : ""}${footprint.isRound ? "" : drawOrientation(footprint.angle, reach)}`;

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
    this.hover = null;
    this.watchSettings = null;

    for (const type of ["pointerenter", "pointerdown", "pointermove"]) {
      canvas.addEventListener(type, (event) => this.follow(event));
    }

    canvas.addEventListener("pointerleave", () => {
      this.pointer = null;
      this.hover = null;
    });
  }

  /** A finger hides what is under it, so it gets no outline. */
  follow(event) {
    if (event.pointerType === "touch") {
      this.pointer = null;
      this.hover = null;
      return;
    }

    this.pointer = { clientX: event.clientX, clientY: event.clientY };

    const settings = this.watchSettings ?? {};

    if (!this.hover || this.hover.pointerType !== (event.pointerType || "mouse")) {
      this.hover = new PointerConditioner(settings, event.pointerType || "mouse");
      const pressure = event.pointerType === "pen" ? Math.max(0.05, event.pressure || 0.05) : null;
      const previewPoint = { x: event.clientX, y: -event.clientY };
      this.hover.start(previewPoint, {
        pressure,
        orientation: orientationFromPointer(event),
        time: Number.isFinite(event.timeStamp) ? event.timeStamp / 1000 : performance.now() / 1000,
      });
      return;
    }

    this.hover.follow({ x: event.clientX, y: -event.clientY }, {
      pressure: event.pointerType === "pen" ? Math.max(0.05, event.pressure || 0.05) : null,
      orientation: orientationFromPointer(event),
      time: Number.isFinite(event.timeStamp) ? event.timeStamp / 1000 : performance.now() / 1000,
    });
  }

  update(playground) {
    const bounds = this.canvas.getBoundingClientRect();
    const pixels = (bounds.width * playground.shownView.zoom) / playground.page.width;

    if (this.watchSettings !== playground.settings) {
      this.watchSettings = playground.settings;
      this.hover = null;
    }

    playground.placer.update(bounds, pixels);
    this.showOwn(playground, bounds, pixels);
    this.showPlayed(playground, bounds, pixels);
    this.guides.update(playground, bounds, pixels);
  }

  showOwn({ placer, settings, freehand, shownView, page, tip, medium: activeMedium, toolSettings, penTurn }, bounds, pixels) {
    const { canvas, own, pointer } = this;

    canvas.parentElement.classList.toggle("showing-own-tip", pointer !== null);

    // The words themselves show where the pointer is.
    if (!pointer || placer.isActive) {
      own.hide();
      return;
    }

    const drawing = Boolean(freehand?.down);
    const medium = drawing ? (activeMedium ?? PENS[settings.pen]) : PENS[settings.pen];
    const look = drawing ? (toolSettings ?? settings) : settings;
    const place = drawing && tip
      ? { x: bounds.width / 2 + (tip.x - shownView.x) * pixels, y: bounds.height / 2 - (tip.y - shownView.y) * pixels }
      : { x: pointer.clientX - bounds.left, y: pointer.clientY - bounds.top };
    const pressure = drawing ? freehand.pressure : pressWith(settings, 0);
    const turn = drawing ? (freehand.calligraphy ? freehand.calligraphy.turn : penTurn ?? freehand.penTurn ?? 0) : this.hover?.refreshTurn() ?? 0;

    own.show(place, { medium, settings: look, pressure, turn }, pixels);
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
