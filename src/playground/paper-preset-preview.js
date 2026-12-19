/** A small drawn sample for each paper preset, showing its colour, ruling and surface texture. */
import { hex, rgbOf, toLin } from "../renderer/svg/lite-svg.js";

const WIDTH = 75;
const HEIGHT = 20;
const OUTPUT_WIDTH = 240;
const OUTPUT_HEIGHT = 64;

function mix(paper, target, amount) {
  return paper.map((channel, index) => channel + (target[index] - channel) * amount);
}

function makeRandom(seed) {
  let state = seed >>> 0 || 1;

  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** The paper's own colours: a shade for fibres and print, and a paler tone for loose strands. */
function paperShades(colour) {
  const paper = rgbOf(colour);
  const light = 0.2126 * toLin(paper[0]) + 0.7152 * toLin(paper[1]) + 0.0722 * toLin(paper[2]);
  const dark = light < 0.3;
  const mark = mix(paper, dark ? [1, 1, 1] : [0, 0, 0], dark ? 0.22 : 0.2);
  const faint = mix(paper, dark ? [1, 1, 1] : [0, 0, 0], dark ? 0.12 : 0.1);
  const pale = mix(paper, [1, 1, 1], dark ? 0.35 : 0.45);
  const strong = 0.45 + Math.min(0.55, (1 - light) * 0.7);

  return { paper, mark: hex(mark), faint: hex(faint), pale: hex(pale), dark, strong };
}

export function drawPaperPresetPreview(settings, seed = 1) {
  const { mark, faint, pale, dark, strong } = paperShades(settings.paperColor);
  const rand = makeRandom(seed * 7919 + 17);
  const parts = [`<rect width="${WIDTH}" height="${HEIGHT}" fill="${settings.paperColor}"/>`];
  const ruling = settings.ruling ?? "none";

  if (ruling === "lines" || ruling === "grid") {
    for (let y = 5; y < HEIGHT; y += 7) {
      parts.push(`<path d="M0 ${y}H${WIDTH}" stroke="${mark}" stroke-opacity=".32" stroke-width="0.8"/>`);
    }
  }

  if (ruling === "dots" || ruling === "grid") {
    const gap = ruling === "grid" ? 6 : 5.5;

    for (let y = gap / 2; y < HEIGHT; y += gap) {
      for (let x = gap / 2; x < WIDTH; x += gap) {
        parts.push(`<circle cx="${x}" cy="${y}" r="0.7" fill="${mark}" fill-opacity=".4"/>`);
      }
    }
  }

  if (ruling === "grid") {
    for (let x = 5; x < WIDTH; x += 7) {
      parts.push(`<path d="M${x} 0V${HEIGHT}" stroke="${mark}" stroke-opacity=".24" stroke-width="0.8"/>`);
    }
  }

  if ((settings.laid ?? 0) > 0.05) {
    for (let y = 2; y < HEIGHT; y += 3) {
      parts.push(`<path d="M0 ${y}H${WIDTH}" stroke="${mark}" stroke-opacity="${(0.12 + settings.laid * 0.16).toFixed(2)}" stroke-width="0.7"/>`);
    }
  }

  const tooth = settings.tooth ?? 0.5;
  const fibres = settings.fibres ?? 0;
  const strands = settings.strands ?? 0;
  const fibreCount = Math.round(1 + fibres * 6 + tooth * 3 + Math.min(2, settings.fibreLength ?? 1));

  for (let index = 0; index < fibreCount; index += 1) {
    const x = rand() * WIDTH;
    const y = rand() * HEIGHT;
    const angle = (settings.fibreAlignment ?? 0) > 0.5 && rand() < settings.fibreAlignment
      ? (rand() - 0.5) * 0.35
      : rand() * Math.PI;
    const length = (1.6 + rand() * 4) * (0.7 + Math.min(4, settings.fibreLength ?? 1) * 0.18) * (1 + fibres * 0.45);
    const dx = Math.cos(angle) * length;
    const dy = Math.sin(angle) * length * (rand() < 0.5 ? 1 : -1);
    const bend = (rand() - 0.5) * length * 0.35;

    parts.push(`<path d="M${x.toFixed(1)} ${y.toFixed(1)}q${(dx * 0.5 + bend).toFixed(1)} ${(dy * 0.5 - bend).toFixed(1)} ${dx.toFixed(1)} ${dy.toFixed(1)}" fill="none" stroke="${rand() < 0.6 ? faint : pale}" stroke-opacity="${(0.24 + fibres * 0.36).toFixed(2)}" stroke-width="${(rand() < 0.25 ? 0.85 : 0.55).toFixed(2)}" stroke-linecap="round"/>`);
  }

  const strandCount = Math.round(strands * 2.2);

  for (let index = 0; index < strandCount; index += 1) {
    const x = rand() * WIDTH;
    const y = rand() * HEIGHT;
    const dx = 5 + rand() * 16;
    const dy = (rand() - 0.5) * 5;

    parts.push(`<path d="M${x.toFixed(1)} ${y.toFixed(1)}q${(dx * 0.5).toFixed(1)} ${(dy * 0.6 - 1.5).toFixed(1)} ${dx.toFixed(1)} ${dy.toFixed(1)}" fill="none" stroke="${pale}" stroke-opacity="${(0.36 + strands * 0.24).toFixed(2)}" stroke-width="0.8" stroke-linecap="round"/>`);
  }

  const speckCount = Math.round((settings.mottle ?? 0) * 1.3 + tooth * 2);

  for (let index = 0; index < speckCount; index += 1) {
    const x = rand() * WIDTH;
    const y = rand() * HEIGHT;
    const radius = 1.4 + rand() * 3.5;

    parts.push(`<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(radius * (1.6 + rand())).toFixed(1)}" ry="${(radius * 0.55).toFixed(1)}" fill="${dark ? pale : mark}" fill-opacity="${((dark ? 0.035 : 0.045) * (0.5 + strong)).toFixed(3)}"/>`);
  }

  const highlight = dark ? 0.1 : 0.3;
  const shadow = dark ? 0.28 : 0.13;
  const light = `<defs><linearGradient id="glance" x1="0" y1="0" x2="1" y2="0.55">`
    + `<stop offset="0" stop-color="#fff" stop-opacity="${highlight}"/>`
    + `<stop offset=".42" stop-color="#fff" stop-opacity="0"/>`
    + `<stop offset=".58" stop-color="#000" stop-opacity="0"/>`
    + `<stop offset="1" stop-color="#000" stop-opacity="${shadow}"/>`
    + `</linearGradient></defs><rect width="${WIDTH}" height="${HEIGHT}" fill="url(#glance)"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${OUTPUT_WIDTH}" height="${OUTPUT_HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">${parts.join("")}${light}</svg>`;

  return { svg, dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` };
}
