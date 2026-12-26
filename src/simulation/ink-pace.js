/**
 * Ink moves on in steps of one length, however often the screen draws. A quality level says how many steps go into 1/60 s;
 * they come in pairs, as only an even number leaves the ink in the texture it started in. A fast screen therefore has
 * frames without a step, and the time of those goes to the next.
 */
export class InkPace {
  constructor() {
    /** Seconds that have passed without a step, or below 0 for a step that came a little early. */
    this.owed = 0;
  }

  /** How many seconds the ink should move on in this frame, or 0. With `now` it takes at least one pair, for touches that cannot wait. */
  take({ steps }, seconds, { now = false } = {}) {
    const pair = 2 / (60 * steps);

    this.owed += seconds;

    const pairs = Math.max(now ? 1 : 0, Math.round(this.owed / pair));

    this.owed = Math.max(-pair, this.owed - pairs * pair);

    return pairs * pair;
  }
}
