const GAP_PX = 8;

let tooltip = null;
let shownFor = null;

function hide() {
  if (shownFor) {
    tooltip.hidePopover();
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

function show(button, text) {
  const element = getTooltip();

  if (shownFor === button) {
    return;
  }

  hide();
  element.textContent = text;
  element.showPopover();
  shownFor = button;

  const icon = button.getBoundingClientRect();
  const { width, height } = element.getBoundingClientRect();
  const left = icon.left + icon.width / 2 - width / 2;
  const below = icon.bottom + GAP_PX;
  const fitsBelow = below + height + GAP_PX <= window.innerHeight;

  element.style.left = `${Math.max(GAP_PX, Math.min(left, window.innerWidth - width - GAP_PX))}px`;
  element.style.top = `${fitsBelow ? below : icon.top - GAP_PX - height}px`;
}

/** A (?) that explains a setting when pointed at, tapped or reached with the keyboard. */
export function createSettingHelp(label, text) {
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

  button.addEventListener("pointerenter", () => show(button, text));
  button.addEventListener("pointerleave", hideOwn);
  button.addEventListener("focus", () => show(button, text));
  button.addEventListener("blur", hideOwn);
  button.addEventListener("click", () => show(button, text));

  return button;
}
