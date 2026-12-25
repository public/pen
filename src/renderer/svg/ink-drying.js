import { clamp, fillIn, sampleStep } from "./lite-svg.js";
import { GrowingSweep } from "./swept-nib.js";

/* The timing of light ink's wet stage, shared by the page's canvas renderer and the worker compositor:
   how long ink stays wet, how it dries after the lift, and which part of a stroke has been drawn. */

/**
 * Ink still wet, on a light surface, while a stroke is drawn in and settles: each point of the line's core is
 * deeper than it will dry by `extra` of its own density, which fades with the point's age (the time since the
 * pen passed it) over a drying time set by how fast the pen went there: the thin film a fast pen leaves
 * (faster than about 600 CSS px/s) dries within a few tenths of a second behind it, ink laid slower stays wet.
 * Ink that covers (dark surfaces) shows no change wet.
 */
export const WET = { extra: .55, levels: 10 };

/** drying time, s, of ink laid at `speed` CSS px/s */
export const dryingTime = (speed) => speed <= 600 ? 15 : 2.5 * Math.exp(-(speed - 650) / 420);

/**
 * After the pen lifts, the wet ink stays for a moment, then dries over a few tenths of a second: the share of
 * wetness left at s seconds after the lift (measured the same way), and how long frames are asked for.
 */
export const SETTLE = { holds: .27, dry: .62, seconds: 1 };
export const afterLift = (s) => {
  const u = clamp((s - SETTLE.holds) / (SETTLE.dry - SETTLE.holds));

  return 1 - u * u * (3 - 2 * u);
};

/** the part of a stroke's centreline the pen has drawn by its local time, the last point interpolated */
export function drawnSoFar(points, local) {
  const out = [];

  for (const p of points) {
    if (p.t > local) {
      const a = out.at(-1);

      if (a) {
        const u = (local - a.t) / Math.max(p.t - a.t, 1e-6);

        out.push({ x: a.x + (p.x - a.x) * u, y: a.y + (p.y - a.y) * u, t: local, ...(p.w !== undefined && { w: p.w }), ...(p.speed !== undefined && { speed: p.speed }), ...(p.rel !== undefined && { rel: p.rel }), ...(p.tip && { tip: p.tip }) });
      }

      break;
    }

    out.push(p);
  }

  return out;
}

/**
 * How wide the mask over a stroke's reveal is: the line's own width and two device pixels. Any wider, and where a
 * stroke passes near its start the finished end would show before the pen gets there.
 */
export const maskWidth = (width, dpr) => width * 1.08 + 2 / dpr;

/**
 * The mask for a nib with a shape of its own, as path data to fill: that shape and a device pixel all round, wherever it
 * has been by the stroke's local time. Null for a round pen, whose mask is a line, and before the pen lands.
 * `entry` keeps what is swept already, for the next frame.
 */
export function sweptMask(entry, mark, k, local) {
  const stroke = mark.strokes[k];

  if (!stroke.reach) {
    return null;
  }

  const kept = (entry.swept ??= [])[k] ??= {
    // A highlighter has no line of wet ink. Its points can be far apart, and straight pieces between them would cut off a curve.
    line: entry.lines[k]?.length ? entry.lines[k] : fillIn(stroke.points, sampleStep(stroke.width, 1.5)),
    sweep: new GrowingSweep({ grow: 1 / mark.dpr, least: .6 / mark.dpr }),
  };
  const drawn = drawnSoFar(kept.line, local);

  return drawn.length ? kept.sweep.reach(drawn) : null;
}
