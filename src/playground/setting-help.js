const GAP_PX = 8;

let tooltip = null;
let shownFor = null;
let example = null;

function hide() {
  if (shownFor) {
    tooltip.hidePopover();
    example?.stop();
    example = null;
    shownFor = null;
  }
}

function getTooltip() {
  if (tooltip) {
    return tooltip;
  }

  tooltip = document.createElement("div");
  tooltip.id = "setting-help";
  tooltip.className = "help-text";
  tooltip.role = "tooltip";
  tooltip.popover = "manual";
  document.body.append(tooltip);

  document.addEventListener("scroll", hide, { capture: true, passive: true });
  window.addEventListener("resize", hide);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      hide();
    }
  });

  document.addEventListener("pointerdown", (event) => {
    if (shownFor && !shownFor.contains(event.target)) {
      hide();
    }
  });

  return tooltip;
}

function show(button, text, showExample) {
  const element = getTooltip();

  if (shownFor === button) {
    return;
  }

  hide();
  element.textContent = text;
  example = showExample?.() ?? null;

  if (example) {
    element.append(example.element);
  }

  element.showPopover();
  shownFor = button;

  const icon = button.getBoundingClientRect();
  const { width, height } = element.getBoundingClientRect();
  const panel = button.closest("[data-help-beside]")?.getBoundingClientRect();

  // Beside the panel, so that it never covers the slider it is about.
  if (panel && panel.left >= width + GAP_PX * 2) {
    element.style.left = `${panel.left - GAP_PX - width}px`;
    element.style.top = `${Math.max(GAP_PX, Math.min(icon.top - GAP_PX * 2, window.innerHeight - height - GAP_PX))}px`;
    return;
  }

  const left = icon.left + icon.width / 2 - width / 2;
  const below = icon.bottom + GAP_PX;
  const fitsBelow = below + height + GAP_PX <= window.innerHeight;

  element.style.left = `${Math.max(GAP_PX, Math.min(left, window.innerWidth - width - GAP_PX))}px`;
  element.style.top = `${fitsBelow ? below : Math.max(GAP_PX, icon.top - GAP_PX - height)}px`;
}

/**
 * A (?) that explains a setting when pointed at, tapped or reached with the keyboard.
 * showExample may return an element to put under the text, and a function that stops it.
 */
export function createSettingHelp(label, text, showExample) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "help";
  button.textContent = "?";
  button.setAttribute("aria-label", `About ${label}`);
  button.setAttribute("aria-describedby", getTooltip().id);

  function hideOwn() {
    if (shownFor === button) {
      hide();
    }
  }

  button.addEventListener("pointerenter", () => show(button, text, showExample));
  button.addEventListener("pointerleave", hideOwn);
  button.addEventListener("focus", () => show(button, text, showExample));
  button.addEventListener("blur", hideOwn);
  button.addEventListener("click", () => show(button, text, showExample));

  return button;
}
