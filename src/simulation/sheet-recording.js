const TOUCH_NUMBERS = 8;
/** Recordings from before nibs had corners of their own. */
const OLDER_TOUCH_NUMBERS = 7;
/** Few enough that the page stays quick while a sheet is made again. */
const STEPS_AT_ONCE = 12;
/** Recorded steps that become one at most: 0.25 s at 60 frames a second. */
const MOST_JOINED = 15;
/** The simulation has room for 8192 touches in one step. */
const MOST_JOINED_TOUCHES = 6000;

/**
 * Ink steps for `seconds`, always an even number. They are equally long up to 1/60 s, so that the ink does not depend on how
 * often the screen draws. In more time they get longer, or a slow computer would only fall further behind.
 */
export function countSteps({ steps }, seconds) {
  const frames = seconds * 60;

  return 2 * Math.max(1, Math.round((steps * Math.min(frames, 4, Math.max(1, frames / 1.5))) / 2));
}

/** Everything that has happened to a sheet since it was clean, so that the same ink can be made again on a finer grid. */
export class SheetRecording {
  constructor() {
    this.paper = null;
    this.clear();
  }

  /** The paper stays when the ink goes. */
  clear() {
    this.firstPaper = this.paper;
    this.events = [];
    this.touches = [];
    this.ink = null;
    this.inkText = "";
    /** Events before this one are also in undo or a saved sheet, so they must not change. */
    this.shared = 0;
    /** False for a drawing that was saved without its recording. */
    this.complete = true;
  }

  changePaper(settings) {
    this.paper = { ...settings };

    if (this.events.length === 0) {
      this.firstPaper = this.paper;
    }

    this.events.push({ kind: "paper", settings: this.paper });
  }

  addTouch(x, y, { across, along, angle, corners = 0 }, seconds, pressure) {
    this.touches.push(x, y, across, along, angle, seconds, pressure, corners);
  }

  endTouches() {
    if (this.touches.length > 0) {
      this.events.push({ kind: "touches", numbers: Float64Array.from(this.touches), each: TOUCH_NUMBERS });
      this.touches = [];
    }
  }

  keepInk(settings, physics, delivery) {
    this.endTouches();
    this.events.push({ kind: "keep", settings: { ...settings }, physics, delivery });
  }

  /** The water brush, which wets the sheet at once. */
  addWater(stroke) {
    this.events.push({ kind: "water", stroke: { ...stroke } });
  }

  addBlow(stroke) {
    this.events.push({ kind: "blow", stroke: { ...stroke } });
  }

  /** The ink seldom changes between steps, so they share one description of it. */
  step(seconds, physics, delivery) {
    this.endTouches();

    const text = JSON.stringify([physics, delivery]);

    if (text !== this.inkText) {
      this.ink = { physics, delivery };
      this.inkText = text;
    }

    this.events.push({ kind: "step", seconds, ink: this.ink });
  }

  /** Time with nothing wet on the sheet. */
  wait(seconds, physics, delivery) {
    const last = this.events.at(-1);

    if (last?.kind === "wait" && this.events.length > this.shared && this.touches.length === 0) {
      last.seconds += seconds;
      return;
    }

    this.step(seconds, physics, delivery);
    this.events.at(-1).kind = "wait";
  }

  take() {
    const { firstPaper, events, complete } = this;

    return { firstPaper, events, complete };
  }

  /** Remembers this moment, to go back to with `resume`. It shares the events with the recording, so it costs next to nothing. */
  mark() {
    this.shared = this.events.length;

    return { ...this.take(), count: this.events.length };
  }

  /** Carries on with a recording from a saved drawing or a mark, or with none if it was saved without. */
  resume(recording) {
    const { paper } = this;

    this.clear();

    if (!recording) {
      this.complete = false;
      return;
    }

    const { firstPaper, events, complete, count = events.length } = recording;

    // What came after a mark still belongs to the marks made later.
    Object.assign(this, { firstPaper, complete, events: count < events.length ? events.slice(0, count) : events, shared: count });

    const lastPaper = this.events.findLast(({ kind }) => kind === "paper")?.settings ?? firstPaper;

    // The sheet has the paper that is in use now, whatever was under the ink then.
    if (paper && JSON.stringify(paper) !== JSON.stringify(lastPaper)) {
      this.changePaper(paper);
    }
  }
}

/** Waits until the graphics card has caught up. */
async function catchUp(gl) {
  if (gl.isWebGpu) {
    gl.flushBatch?.();
    await gl.device.queue.onSubmittedWorkDone();
    return;
  }

  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);

  gl.flush();

  do {
    await new Promise((resolve) => setTimeout(resolve));
  } while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED);

  gl.deleteSync(fence);
}

function touchAgain(simulation, { numbers, each = OLDER_TOUCH_NUMBERS }) {
  for (let start = 0; start < numbers.length; start += each) {
    const [x, y, across, along, angle, seconds, pressure, corners = 0] = numbers.subarray(start, start + each);

    simulation.addStamp(x, y, { across, along, angle, corners }, seconds, pressure);
  }
}

/** Whether a tool rubs the sheet, by its delivery. What it does depends on the way it goes, which is lost once its steps are joined. */
function isRubbing({ lead, wax, smears, rubsOut } = {}) {
  return Boolean(lead || wax || smears || rubsOut);
}

/**
 * Joins steps so that about `most` are left. Every touch stays, and only lands a little earlier or later. Steps in which pencil, crayon,
 * Smudge or the eraser touches the sheet stay as they are, so there can be more.
 */
export function joinSteps(events, most) {
  const count = events.filter(({ kind }) => kind === "step").length;
  const together = Math.min(MOST_JOINED, Math.ceil(count / most));

  if (together <= 1) {
    return events;
  }

  const joined = [];
  let step = null;
  let size = 0;
  let touches = 0;

  function endStep() {
    if (step) {
      joined.push(step);
    }

    step = null;
    size = 0;
    touches = 0;
  }

  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    const next = events[index + 1];

    if (event.kind === "touches" && next?.kind === "step" && isRubbing(next.ink.delivery)) {
      endStep();
      joined.push(event, next);
      index += 1;
      continue;
    }

    if (event.kind === "step") {
      // What came since the last step was for this one.
      step = { ...event, seconds: event.seconds + (step?.seconds ?? 0) };
      size += 1;

      if (size >= together || touches > MOST_JOINED_TOUCHES) {
        endStep();
      }

      continue;
    }

    if (event.kind === "touches") {
      touches += event.numbers.length / (event.each ?? OLDER_TOUCH_NUMBERS);
    } else if (event.kind === "keep" || event.kind === "wait") {
      endStep();
    }

    joined.push(event);
  }

  endStep();

  return joined;
}

/**
 * Makes the ink of a recording again on a clean sheet. `onProgress` gets the share that is done. `mostSteps` is for when it
 * has to be quick rather than exact. With `from` the sheet already has the ink of the events before that one. `onReach` is called
 * at each count of events in `stops`, in order.
 */
export async function replaySheet(simulation, { firstPaper, events: recorded }, quality, onProgress, { mostSteps = Infinity, from = 0, stops = [], onReach = null } = {}) {
  const { gl } = simulation;
  const events = joinSteps(recorded, mostSteps);
  const ahead = [...stops];
  let paper = from > 0 ? events.slice(0, from).findLast(({ kind }) => kind === "paper")?.settings ?? firstPaper : firstPaper;
  let steps = 0;

  function layPaper() {
    if (paper) {
      simulation.makePaper(paper);
      paper = null;
    }
  }

  layPaper();

  function reach(count) {
    while (ahead[0] === count) {
      onReach(ahead.shift());
    }
  }

  for (let index = from; index < events.length; index += 1) {
    const event = events[index];

    reach(index);

    if (event.kind === "paper") {
      // Made only once ink meets it, as a slider leaves a long row of these.
      paper = event.settings;
      continue;
    }

    layPaper();

    if (event.kind === "touches") {
      touchAgain(simulation, event);
    } else if (event.kind === "water") {
      simulation.applyWetStroke(event.stroke);
    } else if (event.kind === "blow") {
      simulation.setBlow(event.stroke);
    } else if (event.kind === "keep") {
      simulation.keepInk(event.settings, event.physics, event.delivery);
    } else {
      simulation.advance(event.seconds, countSteps(quality, event.seconds), event.ink.physics, event.ink.delivery);
      steps += 1;
    }

    if (steps >= STEPS_AT_ONCE) {
      steps = 0;
      await catchUp(gl);
      onProgress((index - from) / (events.length - from));
    }
  }

  layPaper();
  reach(events.length);
}
