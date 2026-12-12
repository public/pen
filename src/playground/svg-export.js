import { describePaper, exportPenSvg, strokeFromSegments, strokesFromPerformance } from "../export/pen-svg.js";

const FILE_NAME = "wet-ink.svg";
const SVG_TYPE = { type: "image/svg+xml" };

function download(blob) {
  const link = document.createElement("a");

  link.href = URL.createObjectURL(blob);
  link.download = FILE_NAME;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

/** The strokes the sheet holds: what the planned hand wrote, then the pointer's own lines that are not planned yet. */
function sheetStrokes(playground) {
  const strokes = strokesFromPerformance(playground.performance, playground.settings);

  for (const run of playground.freehandStrokes ?? []) {
    const stroke = strokeFromSegments(run);

    if (stroke) {
      strokes.push(stroke);
    }
  }

  return strokes;
}

/** Adds the button that downloads the drawing as one SVG file, data and animation included. */
export function connectSvgExport(playground, button) {
  const label = button.textContent;

  button.addEventListener("click", () => {
    try {
      const strokes = sheetStrokes(playground);
      const paper = describePaper(playground.settings);
      const svg = exportPenSvg({ strokes, page: playground.page, paper });

      download(new Blob([svg], SVG_TYPE));
      button.textContent = "Exported";
    } catch (error) {
      console.error(error);
      button.textContent = "Not exported";
    }

    setTimeout(() => (button.textContent = label), 2000);
  });
}
