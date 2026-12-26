/**
 * With the text tool, the words follow the pointer as a thin line without ink, and a click writes them there. The line is the very
 * path the pen will take. While a learned hand is still being worked out, built-in letters stand in for it, fainter.
 */

/** After a click the next preview would lie on the words being written, until the pointer has moved this far. In pixels. */
const CLEAR_AFTER = 24;

/** The box around some pen paths, in mm, or null where nothing is drawn. */
export function findBox(paths) {
  const box = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };

  for (const { xs, ys } of paths) {
    for (let index = 0; index < xs.length; index += 1) {
      box.left = Math.min(box.left, xs[index]);
      box.right = Math.max(box.right, xs[index]);
      box.bottom = Math.min(box.bottom, ys[index]);
      box.top = Math.max(box.top, ys[index]);
    }
  }

  return box.left <= box.right ? box : null;
}

/** An outline in pixels around the middle of the box, so that following the pointer only has to move it. */
export function outlinePaths(paths, { left, right, bottom, top }, pixels) {
  const x = (left + right) / 2;
  const y = (bottom + top) / 2;
  let shape = "";

  for (const { xs, ys } of paths) {
    for (let index = 0; index < xs.length; index += 1) {
      shape += `${index === 0 ? "M" : "L"}${((xs[index] - x) * pixels).toFixed(1)},${((y - ys[index]) * pixels).toFixed(1)}`;
    }
  }

  return shape;
}

export class TextPlacer {
  /** `waiting` is a path for the words that were placed, and have yet to be written. */
  constructor(playground, group, waiting = null) {
    this.playground = playground;
    this.group = group;
    this.waiting = waiting;
    this.waitingKey = "";
    /** Where the pointer is in the window, as the view can move under it. */
    this.pointer = null;
    /** Whether the text tool is in use. */
    this.enabled = false;
    /** Where the middle of the words goes, in mm on the sheet. */
    this.at = null;
    this.leftFrom = null;
    this.plan = null;
    this.key = "";
  }

  /** A web page has a note of its own to write in. */
  get isActive() {
    return this.enabled && !this.playground.overWebPage;
  }

  get isShown() {
    return this.isActive && this.at !== null && this.leftFrom === null;
  }

  follow(point, { clientX, clientY }) {
    this.at = point;
    this.pointer = { x: clientX, y: clientY };

    if (this.leftFrom && Math.hypot(clientX - this.leftFrom.x, clientY - this.leftFrom.y) > CLEAR_AFTER) {
      this.leftFrom = null;
    }
  }

  leave() {
    this.at = null;
    this.leftFrom = null;
  }

  /** Something about the words or the hand has changed. */
  forget() {
    this.plan = null;
  }

  write({ clientX, clientY }) {
    this.playground.writeOnPage(this.playground.settings.text, this.at);
    this.leftFrom = { x: clientX, y: clientY };
    this.forget();
  }

  /** Outlines the words that wait for the pen, right where they will be. */
  showWaiting(bounds, pixels) {
    const { waitingWriting = [], shownView } = this.playground;
    const outlined = waitingWriting.filter(({ started, text }) => !started && text !== null);

    if (!this.waiting) {
      return;
    }

    const key = outlined.length === 0 ? "" : JSON.stringify([bounds.width, bounds.height, pixels, shownView.x, shownView.y, outlined.map(({ seed, performance }) => [seed, performance !== null])]);

    if (key === this.waitingKey) {
      return;
    }

    this.waitingKey = key;
    this.waiting.setAttribute("d", outlined.map((entry) => {
      const corner = { x: shownView.x - bounds.width / 2 / pixels, y: shownView.y + bounds.height / 2 / pixels };
      const around = ({ x, y }) => ({ left: x, right: x, bottom: y, top: y });

      if (entry.paths) {
        return outlinePaths(entry.paths, around(corner), pixels);
      }

      if (!entry.guess) {
        const paths = this.playground.guessPaths(entry);

        entry.guess = { paths, box: findBox(paths) };
      }

      const { paths, box } = entry.guess;

      if (!box) {
        return "";
      }

      const { x, y } = entry.place ?? { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
      const moved = { x: corner.x - x + (box.left + box.right) / 2, y: corner.y - y + (box.top + box.bottom) / 2 };

      return outlinePaths(paths, around(moved), pixels);
    }).join(""));
  }

  update(bounds, pixels) {
    this.showWaiting(bounds, pixels);

    if (!this.isShown) {
      this.group.setAttribute("display", "none");
      return;
    }

    const { playground } = this;
    const { seed, settings } = playground;
    // The words wrap to the part of the sheet in view, which the panels cover some of. Each writing varies with the seed.
    const { left, right, top, bottom } = playground.findOpenArea();
    const key = [seed, pixels.toFixed(3), (right - left).toFixed(2), (top - bottom).toFixed(2), settings.text].join("|");

    if (!this.plan || this.key !== key) {
      const { paths, ready } = playground.planText();
      const box = findBox(paths);
      const shape = box ? outlinePaths(paths, box, pixels) : "";

      this.key = key;
      this.plan = { ready };
      this.group.setAttribute("data-stands-in", !ready);

      for (const path of this.group.querySelectorAll("path")) {
        path.setAttribute("d", shape);
      }
    }

    const x = this.pointer.x - bounds.left;
    const y = this.pointer.y - bounds.top;

    this.group.removeAttribute("display");
    this.group.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
  }
}
