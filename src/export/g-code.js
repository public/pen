/**
 * Writes a plot as G-code, for a pen plotter or another machine that moves a pen. A plot measures from the top left of the paper
 * with y downwards, and G-code from the bottom left with y upwards. Everything is in mm.
 */
import { USUAL_SPEED } from "../plotter/plotter-motion.js";

/** What lifts and lowers the pen differs for each machine, so these are only where to start. */
export const MACHINES = [
  { id: "grbl-servo", label: "GRBL, pen on a servo", penUp: "M5", penDown: "M3 S1000", rest: (seconds) => `G4 P${round(seconds)}` },
  { id: "grbl-z", label: "GRBL, pen on the Z axis", penUp: "G0 Z5", penDown: "G1 Z0 F1000", rest: (seconds) => `G4 P${round(seconds)}` },
  // Marlin counts a rest in thousandths of a second.
  { id: "marlin-z", label: "Marlin, pen on the Z axis", penUp: "G0 Z5 F1000", penDown: "G1 Z0 F1000", rest: (seconds) => `G4 P${Math.round(seconds * 1000)}` },
];

export const USUAL_TRAVEL_SPEED = 100;
/** The pen needs a moment to come down or go up. */
export const USUAL_SETTLING = 0.2;

function round(value) {
  // Without the -0 that rounding can leave.
  return Number(value.toFixed(3)) + 0;
}

/** Text that cannot end the comment it is in. */
function comment(text) {
  return `; ${String(text).replace(/[^\p{L}\p{N}.,:#_-]+/gu, " ").trim()}`;
}

function listCommands(text) {
  return String(text ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

/** Speeds are in mm per second, and `speed` is for lines that have none of their own. The machine waits for you at each new pen. */
export function writeGCode({ width, height, pens, lines }, { name = "Pen drawing", machine = MACHINES[0].id, penUp, penDown, speed = USUAL_SPEED, travelSpeed = USUAL_TRAVEL_SPEED, settling = USUAL_SETTLING, start = "", end = "" } = {}) {
  const usual = MACHINES.find(({ id }) => id === machine) ?? MACHINES[0];
  const lift = [...listCommands(penUp ?? usual.penUp), ...(settling > 0 ? [usual.rest(settling)] : [])];
  const lower = [...listCommands(penDown ?? usual.penDown), ...(settling > 0 ? [usual.rest(settling)] : [])];
  const travelFeed = round(travelSpeed * 60);
  const place = (x, y) => `X${round(x)} Y${round(height - y)}`;
  const code = [comment(name), comment(`Paper: ${round(width)} x ${round(height)} mm`), "G21 ; mm", "G90 ; places are from the origin", ...listCommands(start), ...lift];
  let penNow = null;

  for (const { xs, ys, pen, speed: ownSpeed, rests = [] } of lines) {
    if (pen !== penNow) {
      const { pen: kind, inkColor, nibWidth } = pens[pen];

      if (penNow !== null) {
        code.push(`G0 X0 Y0 F${travelFeed}`);
      }

      code.push(comment(`Pen ${pen + 1}: ${[kind, inkColor, nibWidth && `${nibWidth} mm`].filter(Boolean).join(", ")}`));

      if (penNow !== null) {
        code.push("M0 ; change the pen, then go on");
      }

      penNow = pen;
    }

    const feed = round((ownSpeed ?? speed) * 60);
    const restAt = (index) => rests.filter((rest) => rest.index === index && rest.seconds > 0).map(({ seconds }) => usual.rest(seconds));
    let last = place(xs[0], ys[0]);
    let hasFeed = false;

    code.push(`G0 ${last} F${travelFeed}`, ...lower, ...restAt(0));

    for (let index = 1; index < xs.length; index += 1) {
      const next = place(xs[index], ys[index]);

      if (next !== last) {
        code.push(hasFeed ? `G1 ${next}` : `G1 ${next} F${feed}`);
        last = next;
        hasFeed = true;
      }

      code.push(...restAt(index));
    }

    code.push(...lift);
  }

  code.push(`G0 X0 Y0 F${travelFeed}`, ...listCommands(end));

  return `${code.join("\n")}\n`;
}
