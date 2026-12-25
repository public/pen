/**
 * The presets of a tool, fanned out around its button, so that picking one takes a short move and not a trip to the panel
 * on the other side. Hold a tool and slide to a preset, or let go and pick it with a click.
 */
import { drawPenPresetPreview } from "./pen-preset-preview.js";
import { DEFAULT_SETTINGS } from "./settings.js";

const HOLD_MS = 280;
/** A finger that moves this far before the hold is up is scrolling the tools. */
const SLOP = 9;
/** How far beside a preset still picks it, as a quick slide often stops short or goes past. */
const REACH = 26;
const GAP = 8;
const ANGLE_STEP = Math.PI / 90;

/**
 * Finds a place for each preset, on arcs around `anchor`, the nearest first. `side` is where the paper lies: "right" of the
 * tools, or "up" from them on a phone. `bounds` is the room there is. Returns the middle of each, as many as fit, arc by arc.
 */
export function layoutFan({ anchor, bounds, side, size, count, gap = GAP }) {
  const outward = side === "up" ? -Math.PI / 2 : 0;
  const half = { x: size.width / 2, y: size.height / 2 };
  const low = { x: bounds.left + half.x, y: bounds.top + half.y };
  const high = { x: bounds.right - half.x, y: bounds.bottom - half.y };
  const places = [];

  if (low.x > high.x || low.y > high.y) {
    return places;
  }

  const nearest = side === "up" ? anchor.y - high.y : low.x - anchor.x;
  const farthest = Math.hypot(bounds.right - bounds.left, bounds.bottom - bounds.top) + nearest;
  const between = (side === "up" ? size.height : size.width) + gap;

  // The first arc stands off a little, or its ends would have no room to curve back.
  for (let radius = nearest + between * 0.3, ring = 0; radius < farthest && places.length < count; radius += between, ring += 1) {
    for (let turn = 0; turn <= Math.PI / 2 && places.length < count; turn += ANGLE_STEP) {
      for (const angle of turn === 0 ? [outward] : [outward - turn, outward + turn]) {
        const x = anchor.x + Math.cos(angle) * radius;
        const y = anchor.y + Math.sin(angle) * radius;
        const fits = x >= low.x && x <= high.x && y >= low.y && y <= high.y;
        const free = places.every((place) => Math.abs(place.x - x) >= size.width + gap || Math.abs(place.y - y) >= size.height + gap);

        if (fits && free && places.length < count) {
          places.push({ x, y, ring });
        }
      }
    }
  }

  const along = side === "up" ? "x" : "y";

  return places.sort((a, b) => a.ring - b.ring || a[along] - b[along]).map(({ x, y }) => ({ x, y }));
}

/** The preset under a point, or the nearest within reach. -1 when there is none. */
export function findPlace(places, size, { x, y }, reach = REACH) {
  let best = -1;
  let closest = reach;

  for (const [index, place] of places.entries()) {
    const away = Math.hypot(Math.max(0, Math.abs(place.x - x) - size.width / 2), Math.max(0, Math.abs(place.y - y) - size.height / 2));

    if (away < closest) {
      best = index;
      closest = away;
    }
  }

  return best;
}

/**
 * `listPresets` gives those of a tool, each with whether it is the one in use. `narrow` is the media query of a phone.
 * `onPick` gets the tool and the preset.
 */
export function createPresetFan({ narrow, listPresets, onPick }) {
  const element = document.createElement("div");
  let open = null;

  element.className = "preset-fan";
  element.popover = "manual";
  element.setAttribute("role", "menu");
  document.body.append(element);

  function findRoom(button) {
    const rail = button.parentElement.getBoundingClientRect();
    const stage = document.querySelector(".stage").getBoundingClientRect();
    const box = button.getBoundingClientRect();
    const up = narrow.matches;

    return {
      side: up ? "up" : "right",
      anchor: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
      bounds: {
        left: up ? GAP : rail.right + GAP,
        right: innerWidth - GAP,
        top: stage.top + GAP,
        bottom: (up ? rail.top : stage.bottom) - GAP,
      },
    };
  }

  function mark(index) {
    for (const [other, item] of open.items.entries()) {
      item.classList.toggle("marked", other === index);
    }
  }

  function close({ refocus = false } = {}) {
    if (!open) {
      return;
    }

    const { button } = open;

    open = null;
    button.setAttribute("aria-expanded", "false");
    element.hidePopover();
    element.replaceChildren();

    if (refocus) {
      button.focus({ preventScroll: true });
    }
  }

  function pick(index) {
    const { toolId, presets, byKeyboard } = open;

    close({ refocus: byKeyboard });
    onPick(toolId, presets[index]);
  }

  function createItem(preset, index) {
    const item = document.createElement("button");
    const sample = document.createElement("i");
    const name = document.createElement("span");
    const { surface, dataUrl } = drawPenPresetPreview({ ...DEFAULT_SETTINGS, ...preset.values }, index + 1);

    item.type = "button";
    item.title = preset.name;
    item.tabIndex = -1;
    item.setAttribute("role", "menuitemradio");
    item.setAttribute("aria-checked", String(preset.inUse));
    sample.style.backgroundColor = surface;
    sample.style.backgroundImage = `url("${dataUrl}")`;
    name.textContent = preset.short ?? preset.name;
    item.setAttribute("aria-label", preset.name);
    item.append(sample, name);
    item.addEventListener("click", () => open && pick(index));

    return item;
  }

  /** One preset is no choice, so it opens nothing. */
  function show(button, toolId, { focus = false } = {}) {
    const presets = listPresets(toolId);

    if (presets.length < 2) {
      return false;
    }

    close();

    const items = presets.map(createItem);

    element.replaceChildren(...items);
    element.setAttribute("aria-label", `${button.textContent} presets`);
    element.showPopover();

    const size = { width: items[0].offsetWidth, height: items[0].offsetHeight };
    const { anchor, bounds, side } = findRoom(button);
    const places = layoutFan({ anchor, bounds, side, size, count: items.length });

    for (const [index, item] of items.entries()) {
      const place = places[index];

      if (!place) {
        // The rest are in the panel.
        item.remove();
        continue;
      }

      item.style.left = `${place.x - size.width / 2}px`;
      item.style.top = `${place.y - size.height / 2}px`;
      item.style.setProperty("--from-x", `${(anchor.x - place.x) * 0.5}px`);
      item.style.setProperty("--from-y", `${(anchor.y - place.y) * 0.5}px`);
    }

    open = { button, toolId, presets, items: items.slice(0, places.length), places, size, byKeyboard: focus };
    button.setAttribute("aria-expanded", "true");

    if (focus) {
      (items.find((item, index) => presets[index].inUse && item.isConnected) ?? items[0]).focus();
    }

    return true;
  }

  element.addEventListener("keydown", (event) => {
    if (!open) {
      return;
    }

    const { items } = open;
    const index = items.indexOf(document.activeElement);
    const next = { ArrowDown: index + 1, ArrowRight: index + 1, ArrowUp: index - 1, ArrowLeft: index - 1, Home: 0, End: items.length - 1 }[event.key];

    if (next !== undefined) {
      event.preventDefault();
      items[(next + items.length) % items.length].focus();
    } else if (event.key === "Tab") {
      event.preventDefault();
      close({ refocus: true });
    }
  });

  window.addEventListener("keydown", (event) => {
    if (open && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close({ refocus: open.byKeyboard });
    }
  }, true);

  window.addEventListener("pointerdown", (event) => {
    // The button of the open fan closes it by itself, or its click would bring it out again.
    if (!open || element.contains(event.target) || open.button.contains(event.target)) {
      return;
    }

    close();

    // Closing the fan should not leave a dot on the paper.
    if (event.target.closest?.(".stage")) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  window.addEventListener("resize", () => close());
  window.addEventListener("blur", () => close());

  /** Makes a tool's button bring out its fan: by holding it, sliding off it, the right mouse button or an arrow key. */
  function connect(button, toolId, { onClick }) {
    let press = null;
    let timer = 0;
    let skipClick = false;

    function openByPress() {
      clearTimeout(timer);

      if (press && !press.fanned && show(button, toolId)) {
        press.fanned = true;
        skipClick = true;
      }
    }

    function endPress() {
      clearTimeout(timer);
      press = null;
    }

    button.setAttribute("aria-expanded", "false");

    button.addEventListener("pointerdown", (event) => {
      skipClick = false;

      if (event.button !== 0 || !event.isPrimary) {
        return;
      }

      if (open?.button === button) {
        close();
        skipClick = true;
        return;
      }

      press = { id: event.pointerId, x: event.clientX, y: event.clientY, touch: event.pointerType === "touch", fanned: false };
      button.setPointerCapture(event.pointerId);
      timer = setTimeout(openByPress, HOLD_MS);
    });

    button.addEventListener("pointermove", (event) => {
      if (press?.id !== event.pointerId) {
        return;
      }

      const point = { x: event.clientX, y: event.clientY };

      if (press.fanned) {
        if (open) {
          mark(findPlace(open.places, open.size, point));
        }

        return;
      }

      if (Math.hypot(point.x - press.x, point.y - press.y) < SLOP) {
        return;
      }

      const box = button.getBoundingClientRect();

      if (press.touch) {
        endPress();
      } else if (point.x > box.right || point.x < box.left || point.y > box.bottom || point.y < box.top) {
        openByPress();
      }
    });

    button.addEventListener("pointerup", (event) => {
      if (press?.id !== event.pointerId) {
        return;
      }

      const { fanned } = press;

      endPress();

      if (fanned && open) {
        const index = findPlace(open.places, open.size, { x: event.clientX, y: event.clientY });

        // Let go anywhere else and the fan stays, to be clicked.
        if (index >= 0) {
          pick(index);
        }
      }
    });

    button.addEventListener("pointercancel", endPress);

    // Once the fan is out, a finger picks from it and no longer scrolls the tools.
    button.addEventListener("touchmove", (event) => {
      if (press?.fanned && event.cancelable) {
        event.preventDefault();
      }
    }, { passive: false });

    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();

      // A long press on a touch screen asks for this as well, and is dealt with above.
      if (!press) {
        show(button, toolId);
      }
    });

    button.addEventListener("keydown", (event) => {
      if (event.key === (narrow.matches ? "ArrowUp" : "ArrowRight") && show(button, toolId, { focus: true })) {
        event.preventDefault();
      }
    });

    button.addEventListener("click", (event) => {
      // Only a pointer's click follows a press. One from the keyboard has no detail.
      if (skipClick && event.detail !== 0) {
        skipClick = false;
        return;
      }

      onClick(event);
    });
  }

  return { connect, show };
}
