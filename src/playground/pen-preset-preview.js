import { markSvg, PX_PER_MM, rgbOf, toLin } from "../renderer/svg/lite-svg.js";
import { findPenWidth, findTip, isDarkSurface } from "../renderer/svg/pen-mark.js";
import { scaleTip } from "../renderer/svg/swept-nib.js";
import { findNibReach } from "../simulation/pen-contact.js";
import { PENS, inkColourOf, isBandPen } from "../simulation/pens.js";

/* A small drawn sample for each pen preset, using the same medium footprint and width as the sheet.
   The SVG comes from pen's light-ink renderer, so a nib's flex and stub, a rollerball's even line,
   a gel's covering ink and a highlighter's broad band all show as the pen itself would draw them. */

const WIDTH = 240;
const HEIGHT = 64;
const MARGIN = 18;
const SAMPLES = 36;
const DURATION = 0.75;
const PAPER = "#f5f0e3";
const DARK_PAPER = "#1d2540";
/** Slightly enlarged so fine nibs and flex still read in a small tile. */
const PREVIEW_SCALE = 2;

function lightness(color) {
  const [red, green, blue] = rgbOf(color).map(toLin);

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function paperFor(settings) {
  if (settings.pen === "gel" && lightness(settings.inkColor) > 0.65) {
    return DARK_PAPER;
  }

  return PAPER;
}

function previewPath() {
  const points = [];

  for (let index = 0; index <= SAMPLES; index += 1) {
    const share = index / SAMPLES;

    points.push({
      x: MARGIN + (WIDTH - MARGIN * 2) * share,
      y: HEIGHT * 0.5 + Math.sin(share * Math.PI * 2.15) * HEIGHT * 0.17,
    });
  }

  return points;
}

function smoothPath(points) {
  return points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join("");
}

function embossSvg(points, width) {
  const d = smoothPath(points);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`
    + `<path d="${d}" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="${width.toFixed(1)}" stroke-linecap="round" transform="translate(.6 1.1)"/>`
    + `<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="${(width * 0.45).toFixed(1)}" stroke-linecap="round" transform="translate(-.5 -.8)"/>`
    + "</svg>";
}

/** How much of the paper a line of each lead covers, to the eye. */
const PENCIL_COVER = { "4H": 0.46, "2H": 0.51, HB: 0.62, B: 0.69, "2B": 0.75, "4B": 0.84, "6B": 0.92 };

/** Graphite and wax only catch on the bumps of the paper, so the line is full of small gaps. */
function drySvg(points, width, { color, cover, frequency }, seed) {
  const contrast = 5;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`
    + `<filter id="grain" filterUnits="userSpaceOnUse" x="0" y="0" width="${WIDTH}" height="${HEIGHT}"><feTurbulence type="fractalNoise" baseFrequency="${frequency}" numOctaves="2" seed="${seed}"/>`
    + `<feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${contrast} 0 0 0 ${(cover - contrast / 2).toFixed(2)}"/><feComposite in="SourceGraphic" operator="in"/></filter>`
    + `<path d="${smoothPath(points)}" fill="none" stroke="${color}" stroke-width="${width.toFixed(1)}" stroke-linecap="round" filter="url(#grain)"/></svg>`;
}

/** Draws the pen's sample as an SVG data URL, with the paper colour it should sit on. */
export function drawPenPresetPreview(settings, seed = 1) {
  const medium = PENS[settings.pen];
  const surface = paperFor(settings);
  const raw = previewPath();

  if ((settings.wetTool && settings.wetTool !== "none") || medium.isWet) {
    const d = smoothPath(raw);
    const width = Math.min(HEIGHT * 0.68, settings.wetRadius * PX_PER_MM * PREVIEW_SCALE);
    const wet = medium.isWet ? settings.pen : settings.wetTool;
    const outer = wet === "eraser" ? "#d9a3a8" : wet === "water" ? "#78cbe0" : wet === "smudge" ? "#7d8795" : "#9fb7c9";
    const inner = wet === "eraser" ? "#f0c6c8" : wet === "water" ? "#9fe4f4" : wet === "smudge" ? "#aab2be" : "#d5e3ec";
    const opacity = wet === "smudge" ? ".38" : ".45";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`
      + `<path d="${d}" fill="none" stroke="${outer}" stroke-opacity="${opacity}" stroke-width="${width.toFixed(1)}" stroke-linecap="round"/>`
      + `<path d="${d}" fill="none" stroke="${inner}" stroke-opacity=".55" stroke-width="${(width * 0.45).toFixed(1)}" stroke-linecap="round"/>`
      + "</svg>";
    return { svg, surface, dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` };
  }

  if (medium.id === "embossing-tool") {
    const widths = raw.map((point, index) => {
      const before = raw[Math.max(0, index - 1)], after = raw[Math.min(raw.length - 1, index + 1)];
      const dx = after.x - before.x, dy = before.y - after.y, length = Math.hypot(dx, dy) || 1;
      const pressure = 0.55 + 0.25 * Math.sin((index / SAMPLES) * Math.PI * 2 - 0.6);

      return findPenWidth(medium, settings, pressure, { x: dx / length, y: dy / length }, 0) * PX_PER_MM * PREVIEW_SCALE;
    });
    const width = widths.reduce((sum, value) => sum + value, 0) / widths.length;
    const svg = embossSvg(raw, width);

    return { svg, surface, dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` };
  }

  if (["pencil", "coloured-pencil", "crayon"].includes(medium.id)) {
    const width = Math.min(HEIGHT * 0.55, findPenWidth(medium, settings, 0.5, { x: 1, y: 0 }, 0) * PX_PER_MM * PREVIEW_SCALE);
    const look = medium.id === "pencil" ? { color: "#36363b", cover: PENCIL_COVER[settings.lead] ?? PENCIL_COVER.HB, frequency: 0.5 }
      : medium.id === "coloured-pencil" ? { color: settings.inkColor, cover: 0.74, frequency: 0.5 }
      : { color: settings.inkColor, cover: settings.wax === "school" ? 0.62 : 0.78, frequency: 0.3 };
    const svg = drySvg(raw, width, look, seed);

    return { svg, surface, dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` };
  }

  const band = isBandPen(medium);
  const colour = inkColourOf(medium, settings);
  const lengths = [0];

  for (let index = 1; index < raw.length; index += 1) {
    lengths.push(lengths[index - 1] + Math.hypot(raw[index].x - raw[index - 1].x, raw[index].y - raw[index - 1].y));
  }

  const total = lengths[lengths.length - 1] || 1;
  const points = raw.map((point, index) => {
    const share = index / SAMPLES;
    const time = DURATION * (share - 0.035 * Math.sin(share * Math.PI * 2));
    const pressure = band ? 0.5 : 0.5 + 0.34 * Math.sin(share * Math.PI * 2 - 0.6);
    const before = raw[Math.max(0, index - 1)], after = raw[Math.min(raw.length - 1, index + 1)];
    const dx = after.x - before.x, dy = before.y - after.y, length = Math.hypot(dx, dy) || 1;
    const direction = { x: dx / length, y: dy / length };
    const width = findPenWidth(medium, settings, pressure, direction, 0) * PX_PER_MM * PREVIEW_SCALE;
    const tip = findTip(medium, settings, pressure);

    return { x: point.x, y: point.y, t: time, v: (lengths[index] / total) * (total / DURATION), p: pressure, w: width, ...(tip && { tip: scaleTip(tip, PX_PER_MM * PREVIEW_SCALE) }) };
  });

  const widths = points.map((point) => point.w);
  const width = Math.max(...widths);
  const min = Math.min(...widths);
  const reach = Math.max(0, ...points.map(({ tip }) => (tip ? findNibReach(tip) : 0)));
  const mark = {
    kind: band ? "band" : "stroke",
    colour,
    surface,
    strokes: [{ points, start: 0, duration: DURATION, width, min, reach }],
    duration: DURATION,
    width: WIDTH,
    height: HEIGHT,
    dpr: 1,
    theme: isDarkSurface(surface) ? "dark" : "light",
    seed: seed >>> 0 || 1,
  };
  const svg = markSvg(mark);

  return { svg, surface, dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` };
}
