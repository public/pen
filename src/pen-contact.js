/** Presses the pen along a short straight piece of line, as overlapping touches of the nib. */
export function putPenDown(simulation, footprint, from, to, seconds, pressure) {
  const spacing = Math.max(0.02, Math.min(footprint.across, footprint.along) * 0.3);
  const pieces = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / spacing));

  for (let piece = 0; piece < pieces; piece += 1) {
    const t = (piece + 0.5) / pieces;

    simulation.addStamp(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, footprint, (seconds * footprint.dwell) / pieces, pressure);
  }
}
