/** Which part of the preview shows. It is zoomed with the wheel, two fingers or keys, and moved by dragging, as a map is. */
export const MOST_ZOOM = 40;
const WHEEL_SPEED = 0.0016;
const STEP = 1.5;

/** Places are shares of the preview: 0 is its left or top edge, and 1 the other. */
export class PreviewPlace {
  constructor() {
    this.reset();
  }

  reset() {
    this.zoom = 1;
    this.x = 0.5;
    this.y = 0.5;
  }

  /** Zooms so that what is under this point stays there. */
  zoomAt(factor, x, y) {
    const zoom = Math.min(MOST_ZOOM, Math.max(1, this.zoom * factor));
    const under = { x: this.x + (x - 0.5) / this.zoom, y: this.y + (y - 0.5) / this.zoom };

    this.zoom = zoom;
    this.x = under.x - (x - 0.5) / zoom;
    this.y = under.y - (y - 0.5) / zoom;
    this.limit();
  }

  moveBy(x, y) {
    this.x -= x / this.zoom;
    this.y -= y / this.zoom;
    this.limit();
  }

  /** The paper always fills the preview. */
  limit() {
    const half = 0.5 / this.zoom;

    this.x = Math.min(1 - half, Math.max(half, this.x));
    this.y = Math.min(1 - half, Math.max(half, this.y));
  }
}

export function connectPreviewView(canvas, { zoomIn, zoomOut, fit, onChange }) {
  const place = new PreviewPlace();
  const fingers = new Map();
  let frame = 0;

  function changed() {
    fit.textContent = `${Math.round(place.zoom * 100)}%`;
    zoomOut.disabled = place.zoom <= 1;
    zoomIn.disabled = place.zoom >= MOST_ZOOM;
    canvas.classList.toggle("zoomed", place.zoom > 1);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(onChange);
  }

  function shareOf({ clientX, clientY }) {
    const { left, top, width, height } = canvas.getBoundingClientRect();

    return { x: (clientX - left) / width, y: (clientY - top) / height };
  }

  function zoom(factor, { x, y } = { x: 0.5, y: 0.5 }) {
    place.zoomAt(factor, x, y);
    changed();
  }

  function reset() {
    place.reset();
    changed();
  }

  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    // Some mice count in lines, and some in pages.
    zoom(Math.exp(-event.deltaY * [1, 16, 400][event.deltaMode] * WHEEL_SPEED * (event.ctrlKey ? 5 : 1)), shareOf(event));
  }, { passive: false });
  canvas.addEventListener("pointerdown", (event) => {
    fingers.set(event.pointerId, shareOf(event));
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    const before = fingers.get(event.pointerId);

    if (!before) {
      return;
    }

    const now = shareOf(event);
    const other = [...fingers].find(([id]) => id !== event.pointerId)?.[1];

    if (other) {
      const { width, height } = canvas.getBoundingClientRect();
      const apart = (one) => Math.hypot((one.x - other.x) * width, (one.y - other.y) * height);

      place.moveBy((now.x - before.x) / 2, (now.y - before.y) / 2);
      place.zoomAt(apart(now) / Math.max(1, apart(before)), (now.x + other.x) / 2, (now.y + other.y) / 2);
    } else {
      place.moveBy(now.x - before.x, now.y - before.y);
    }

    fingers.set(event.pointerId, now);
    changed();
  });

  for (const type of ["pointerup", "pointercancel"]) {
    canvas.addEventListener(type, (event) => fingers.delete(event.pointerId));
  }

  canvas.addEventListener("dblclick", (event) => (place.zoom > 1 ? reset() : zoom(4, shareOf(event))));
  canvas.addEventListener("keydown", (event) => {
    const move = { ArrowLeft: [0.1, 0], ArrowRight: [-0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[event.key];

    if (move && place.zoom > 1) {
      place.moveBy(...move);
      changed();
    } else if (event.key === "+" || event.key === "=") {
      zoom(STEP);
    } else if (event.key === "-") {
      zoom(1 / STEP);
    } else if (event.key === "0") {
      reset();
    } else {
      return;
    }

    event.preventDefault();
  });
  zoomIn.addEventListener("click", () => zoom(STEP));
  zoomOut.addEventListener("click", () => zoom(1 / STEP));
  fit.addEventListener("click", reset);

  return { place, reset };
}
