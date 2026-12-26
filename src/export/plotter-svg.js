/**
 * Writes a plot as an SVG for a pen plotter such as the AxiDraw, which follows the lines that it finds. Each stroke is one line along its
 * middle, at its real size, and each pen has a layer of its own as Inkscape makes them.
 */

/** A plotter may skip a line without any length, so a dot is this long, in mm. */
const DOT = 0.05;

const round = (value) => Number(value.toFixed(3)) + 0;
const escapeXml = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function describePath({ xs, ys }) {
  if (xs.length === 1) {
    return `M${round(xs[0])},${round(ys[0])}h${DOT}`;
  }

  return Array.from(xs, (x, index) => `${index === 0 ? "M" : "L"}${round(x)},${round(ys[index])}`).join("");
}

export function writePlotterSvg({ width, height, pens, lines }, { name = "Pen drawing" } = {}) {
  const size = `${round(width)}`;
  const layers = [];

  pens.forEach(({ pen, inkColor = "#000000", nibWidth = 0.5 }, index) => {
    const own = lines.filter((line) => line.pen === index);

    if (own.length === 0) {
      return;
    }

    const count = layers.length + 1;
    // The AxiDraw reads the number, and at a ! it waits first, so that you can change the pen.
    const label = `${count > 1 ? "!" : ""}${count} ${pen} ${inkColor} ${round(nibWidth)} mm`;

    layers.push(`  <g id="layer${count}" inkscape:groupmode="layer" inkscape:label="${escapeXml(label)}" fill="none" stroke="${escapeXml(inkColor)}" stroke-width="${round(nibWidth)}" stroke-linecap="round" stroke-linejoin="round">
${own.map((line) => `    <path d="${describePath(line)}"/>`).join("\n")}
  </g>`);
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${size}mm" height="${round(height)}mm" viewBox="0 0 ${size} ${round(height)}">
  <title>${escapeXml(name)}</title>
${layers.join("\n")}
</svg>
`;
}
