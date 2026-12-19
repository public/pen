/**
 * Tints the page around the sheet from the paper itself, so the two read apart without a harsh black or white frame.
 * The tint turns to the paper's opposite hue at low saturation, and the light/dark scheme only changes how deep it sits.
 */

const DARK_SCHEME = "(prefers-color-scheme: dark)";

function parseHex(hex) {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex ?? "").trim());

  if (!match) {
    return [0.96, 0.94, 0.89];
  }

  const digits = match[1].length === 3 ? match[1].replace(/./g, (d) => d + d) : match[1];

  return [0, 2, 4].map((start) => parseInt(digits.slice(start, start + 2), 16) / 255);
}

function toHsl([r, g, b]) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const light = (max + min) / 2;
  const delta = max - min;

  if (delta === 0) {
    return { h: 0, s: 0, l: light };
  }

  const sat = delta / (1 - Math.abs(2 * light - 1));
  let hue;

  if (max === r) {
    hue = ((g - b) / delta) % 6;
  } else if (max === g) {
    hue = (b - r) / delta + 2;
  } else {
    hue = (r - g) / delta + 4;
  }

  return { h: (hue * 60 + 360) % 360, s: sat, l: light };
}

function toHex({ h, s, l }) {
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const part = (n) => {
    const k = (n + h / 30) % 12;
    return l - chroma * 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  const channel = (value) => Math.round(Math.max(0, Math.min(1, value)) * 255).toString(16).padStart(2, "0");

  return `#${channel(part(0))}${channel(part(8))}${channel(part(4))}`;
}

/** Page colours derived from the sheet. `webPage` uses the white page the ink is drawn over instead. */
export function choosePagePalette(paperColor, { dark = false, webPage = false } = {}) {
  const paper = toHsl(parseHex(webPage ? "#ffffff" : paperColor));
  const neutral = paper.s < 0.05;
  const hue = neutral ? 220 : (paper.h + 180) % 360;
  const sat = neutral ? 0.09 : Math.min(0.18, 0.1 + paper.s * 0.18);

  return {
    "--ma-bg": toHex({ h: hue, s: sat, l: dark ? 0.22 : 0.885 }),
    "--ma-raised": toHex({ h: hue, s: sat, l: dark ? 0.275 : 0.84 }),
    "--ma-rule": toHex({ h: hue, s: Math.min(0.22, sat + 0.02), l: dark ? 0.35 : 0.765 }),
    "--ma-fg": toHex({ h: hue, s: dark ? 0.08 : 0.12, l: dark ? 0.94 : 0.12 }),
    "--ma-fg-2": toHex({ h: hue, s: dark ? 0.07 : 0.1, l: dark ? 0.72 : 0.38 }),
  };
}

/** Applies the paper-derived page palette to the document's ma tokens. */
export function applyPagePalette(settings, { window = globalThis.window, document = globalThis.document } = {}) {
  if (!document?.documentElement) {
    return null;
  }

  const dark = window?.matchMedia?.(DARK_SCHEME).matches ?? false;
  const palette = choosePagePalette(settings.paperColor, { dark, webPage: settings.surface === "web" });

  for (const [name, value] of Object.entries(palette)) {
    document.documentElement.style.setProperty(name, value);
  }

  return palette;
}

export function watchPagePalette(settings, window = globalThis.window) {
  const media = window?.matchMedia?.(DARK_SCHEME);

  media?.addEventListener?.("change", () => applyPagePalette(settings, { window }));
}
