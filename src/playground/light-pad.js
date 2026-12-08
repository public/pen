const LOWEST_DEGREES = 12;
const HIGHEST_DEGREES = 88;

/**
 * A disc seen from above: the dot is where the light is. The centre is straight
 * overhead and the rim is low across the page.
 */
export function connectLightPad(element, settings, onMove) {
  const dot = element.querySelector("i");

  function refresh() {
    const azimuth = (settings.lightAzimuth * Math.PI) / 180;
    const distance = (HIGHEST_DEGREES - settings.lightElevation) / (HIGHEST_DEGREES - LOWEST_DEGREES);

    dot.style.left = `${50 + Math.cos(azimuth) * distance * 50}%`;
    dot.style.top = `${50 - Math.sin(azimuth) * distance * 50}%`;
  }

  function moveTo(event) {
    const bounds = element.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    const y = 1 - ((event.clientY - bounds.top) / bounds.height) * 2;
    const distance = Math.min(1, Math.hypot(x, y));
    const azimuth = (Math.atan2(y, x) * 180) / Math.PI;

    onMove(Math.round((azimuth + 360) % 360), Math.round(HIGHEST_DEGREES - distance * (HIGHEST_DEGREES - LOWEST_DEGREES)));
    refresh();
  }

  element.addEventListener("pointerdown", (event) => {
    element.setPointerCapture(event.pointerId);
    moveTo(event);
  });

  element.addEventListener("pointermove", (event) => {
    if (element.hasPointerCapture(event.pointerId)) {
      moveTo(event);
    }
  });

  refresh();

  return { refresh };
}
