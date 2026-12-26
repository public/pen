/** The drawing on the sheet as a plot, so that a machine can draw what was drawn by hand. */
import { simplify } from "../export/pen-svg.js";
import { checkPlot } from "../plotter/plot.js";
import { widthKeyOf } from "../simulation/pens.js";
import { sheetStrokes } from "./svg-export.js";

/** How far a line may be from where the pen went, in mm. Finer than plotters are. */
const TOLERANCE = 0.02;

/** The sheet has y upwards from its middle, and a plot y downwards from the top left. */
export function plotFromPage(playground) {
  const { width, height } = playground.page;
  const pens = [];
  const penKeys = [];
  const lines = sheetStrokes(playground).map(({ medium, toolSettings, ink, samples }) => {
    const nibWidth = toolSettings[widthKeyOf(medium)];
    const key = `${medium.id} ${ink} ${nibWidth}`;

    if (!penKeys.includes(key)) {
      penKeys.push(key);
      pens.push({ pen: medium.id, inkColor: ink, nibWidth });
    }

    const points = simplify(Array.from(samples.x, (x, index) => ({ x: x + width / 2, y: height / 2 - samples.y[index] })), TOLERANCE);

    return { xs: points.map(({ x }) => x), ys: points.map(({ y }) => y), pen: penKeys.indexOf(key) };
  });

  return checkPlot({ width, height, pens, lines });
}
