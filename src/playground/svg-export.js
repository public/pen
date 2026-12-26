import { describePaper, exportPenSvg, strokeFromSegments, strokesFromPerformance } from "../export/pen-svg.js";

/** What the Save dialog's download is called. */
export const SVG_FILE_NAME = "wet-ink.svg";

/** The strokes the sheet holds: what the planned hand wrote, then the pointer's own lines that are not planned yet. Tools without ink of their own leave no line. */
export function sheetStrokes(playground) {
  const strokes = strokesFromPerformance(playground.performance, playground.settings);

  for (const run of playground.freehandStrokes ?? []) {
    const stroke = strokeFromSegments(run);

    if (stroke) {
      strokes.push(stroke);
    }
  }

  return strokes.filter(({ medium }) => !medium.isWet);
}

/** The drawing on the sheet as one SVG file: its picture, its writing animation and the samples the pen made. Works with either renderer, since it reads the performance, not the ink. */
export function drawingSvg(playground) {
  return exportPenSvg({
    strokes: sheetStrokes(playground),
    page: playground.page,
    paper: describePaper(playground.settings),
  });
}
