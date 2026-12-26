import { gelPen, rollerball } from "./ball-pens.js";
import { colouredPencil } from "./coloured-pencil.js";
import { crayon } from "./crayon.js";
import { embossingTool } from "./embossing-tool.js";
import { eraser } from "./eraser.js";
import { feltPen } from "./felt-pen.js";
import { fountainPen } from "./fountain-pen.js";
import { highlighter } from "./highlighter.js";
import { pencil } from "./pencil.js";
import { smudge } from "./smudge.js";
import { blow, water } from "./wet-tools.js";

export const PENS = {
  [fountainPen.id]: fountainPen,
  [rollerball.id]: rollerball,
  [gelPen.id]: gelPen,
  [feltPen.id]: feltPen,
  [highlighter.id]: highlighter,
  [pencil.id]: pencil,
  [colouredPencil.id]: colouredPencil,
  [crayon.id]: crayon,
  [smudge.id]: smudge,
  [eraser.id]: eraser,
  [embossingTool.id]: embossingTool,
  [water.id]: water,
  [blow.id]: blow,
};

/** Whether this pen lays down a broad band rather than a round stroke. */
export function isBandPen(medium) {
  return medium.band === true;
}

/** The setting that holds this pen's ink colour. Most pens use the shared ink colour. */
export function inkColourKeyOf(medium) {
  return medium.colourKey ?? "inkColor";
}

export function inkColourOf(medium, settings) {
  return medium.colourOf?.(settings) ?? settings[inkColourKeyOf(medium)] ?? settings.inkColor;
}

/** Whether a pen with these settings leaves something to see, and not only a dent. */
export function leavesLine(medium, settings) {
  const { fullFilm, lead, wax } = medium.delivery(settings);

  return fullFilm > 0 || Boolean(lead ?? wax);
}

/** The setting that holds this pen's line width. A band tip uses its own width, not nib width. */
export function widthKeyOf(medium) {
  return medium.widthKey ?? "nibWidth";
}
