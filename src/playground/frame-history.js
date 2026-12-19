/** Rolling window of frame intervals, for the debug frame-time chart and its percentiles. */

export function percentile(sorted, share) {
  if (sorted.length === 0) {
    return 0;
  }

  const place = Math.max(0, Math.min(sorted.length - 1, (sorted.length - 1) * share));
  const lower = Math.floor(place);
  const upper = Math.ceil(place);

  return sorted[lower] + (sorted[upper] - sorted[lower]) * (place - lower);
}

export class FrameHistory {
  constructor({ duration = 30000, capacity = 16384 } = {}) {
    this.duration = duration;
    this.capacity = capacity;
    this.times = new Float64Array(capacity);
    this.values = new Float32Array(capacity);
    this.head = 0;
    this.count = 0;
  }

  push(time, milliseconds) {
    if (!Number.isFinite(time) || !Number.isFinite(milliseconds) || milliseconds <= 0) {
      return;
    }

    this.times[this.head] = time;
    this.values[this.head] = milliseconds;
    this.head = (this.head + 1) % this.capacity;
    this.count = Math.min(this.capacity, this.count + 1);
  }

  /** Samples within the rolling window, oldest first. */
  samples(now, duration = this.duration) {
    const cutoff = now - duration;
    const first = (this.head - this.count + this.capacity) % this.capacity;
    const times = [];
    const values = [];

    for (let index = 0; index < this.count; index += 1) {
      const place = (first + index) % this.capacity;
      const time = this.times[place];

      if (time < cutoff || time > now) {
        continue;
      }

      times.push(time);
      values.push(this.values[place]);
    }

    return { times, values };
  }

  stats(now, duration = this.duration) {
    return summarize(this.samples(now, duration).values);
  }
}

export function summarize(values) {
  if (values.length === 0) {
    return null;
  }

  const sorted = values.slice().sort((a, b) => a - b);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;

  return {
    count: values.length,
    mean,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    p999: percentile(sorted, 0.999),
    max: sorted[sorted.length - 1],
  };
}
