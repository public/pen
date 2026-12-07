// Draws one slow straight stroke and reads its tone every 0.2 mm, to see how far the start drew back and how sharp the border is.
// Usage in the page, at 127.0.0.1: (await import("/visual-tests/measure-retreat.js")).measureRetreat({ recedingAngle: 15 })

import { drawStraight, readAlong, run, setUp } from "./measure-strokes.js";

export function measureRetreat(changes = {}, { length = 4, speed = 25 } = {}) {
  const settings = setUp({ nibWidth: 0.5, feedSpeed: 2.6, flow: 0.25, tooth: 0.2, absorbency: 0.05, feathering: 0, ...changes });

  drawStraight(settings, {}, { x: 0, y: length / 2 }, { x: 0, y: -length / 2 }, speed);
  run(settings, {}, 30);

  return readAlong(length, 0.2);
}
