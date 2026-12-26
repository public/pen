/**
 * How deeply a tip crushes the fibres under it, from its force and the area that carries it. A hard tip sinks until it touches enough paper
 * to hold it up. A soft one flattens, so all of it carries the load and the paper mostly springs back.
 */
import { findThickness } from "./ink-properties.js";

/** The deepest dent, as a share of the sheet's thickness, where the fibres are packed flat. Ballpoint grooves measured 31 to 39 microns deep in office paper. */
export const DEEPEST_DENT_SHARE = 0.35;
/**
 * N per mm², what paper of the usual softness pushes back with while it gives way. Together with the bend on a pad it leaves 44 and 82 microns
 * under a 1 mm ballpoint at 2.1 and 4.1 N, where about 45 and 90 were measured [Asicioglu et al. 2022].
 */
const HARDNESS = 20;
const USUAL_SOFTNESS = 0.35;
/** Paper starts to give little by little, with no sharp limit [Stenberg 2002]. Where that begins, in mm under a hard tip and N per mm² under a soft one, is a guess. */
const SPRINGS_BACK_MM = 0.003;
const SPRINGS_BACK_PRESSURE = 2;

/** The part past an elastic limit, which sets in gradually. */
function goPast(amount, limit) {
  const past = Math.max(amount - limit, 0);

  return (past * past) / (past + limit);
}

/** What a tip does to the fibres. `force` is in N, at full pressure. */
export function describeCrushing({ paperWeight, softness, impression = 1 }, force, { isSoft = false } = {}) {
  return { force: force * impression, isSoft, give: softness / USUAL_SOFTNESS, deepest: findThickness(paperWeight) * DEEPEST_DENT_SHARE };
}

/** How deep the middle of the tip would go, as a share of the deepest dent, if paper got no harder to press as it flattened. Sizes are half widths in mm. */
export function findSqueeze({ force, isSoft, give, deepest }, { across, along }, pressure) {
  const load = force * pressure;

  if (isSoft) {
    return (goPast(load / (Math.PI * across * along), SPRINGS_BACK_PRESSURE) / HARDNESS) * give;
  }

  // A ball of radius r, pressed in by d, touches 2πrd of paper.
  return (goPast(load / (2 * Math.PI * Math.sqrt(across * along) * HARDNESS), SPRINGS_BACK_MM) / deepest) * give;
}
