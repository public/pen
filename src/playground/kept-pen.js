/** What a line drawn by hand keeps when you pick up another pen, so that replaying the sheet looks the same. */
const PEN_KEYS = [
  "pen", "lead", "wax", "opacity", "nibWidth", "stub", "nibAngle", "tipThickness", "corners", "flex", "flow", "feedSpeed", "pressureFlow", "skipping", "impression", "inkColor", "strength", "soaking", "spreading",
  "deepening", "thickColor", "dryingTime", "recedingAngle", "edgeDarkening", "dyeSplit", "sheen", "sheenColor", "shimmer",
  "highlightColor", "highlightWidth", "fluorescence", "smearing", "pressure", "pressureVariation", "downstrokes",
];

export function keepPen(settings) {
  return Object.fromEntries(PEN_KEYS.map((key) => [key, settings[key]]));
}
