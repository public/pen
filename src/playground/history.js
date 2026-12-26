/** How many of the last steps say how large the next will be. */
const REMEMBERED_STEPS = 4;
/** Fewer steps than this are kept whatever they take. */
export const FEWEST_KEPT = 3;

/** Whether `later` goes on from `earlier`, so that its ink can be made by replaying what lies between. Both are marks of a recording. */
export function leadsTo(earlier, later) {
  return Boolean(earlier?.complete && later?.complete)
    && earlier.firstPaper === later.firstPaper
    && earlier.count <= later.count
    && (earlier.count === 0 || earlier.events[earlier.count - 1] === later.events[earlier.count - 1]);
}

/** Undo/redo stack for sheets. Some are GPU snapshots, and others only the recording to make them again from. */
export class HistoryStack {
  constructor({ limit = 256, dispose = null } = {}) {
    this.limit = Math.max(1, limit | 0);
    this.dispose = dispose;
    this.undoEntries = [];
    this.redoEntries = [];
    /** What the last few steps took, in bytes. */
    this.stepBytes = [];
  }

  /** Another step was kept, and took this much. */
  measureStep(bytes) {
    if (bytes > 0) {
      this.stepBytes = [...this.stepBytes, bytes].slice(-REMEMBERED_STEPS);
    }
  }

  /** Whether another step, as large as the recent ones, would push the oldest out. `used` and `budget` are in bytes. */
  isNearlyFull(used, budget) {
    // Another stroke makes room first, by dropping what could be redone.
    if (this.redoEntries.length > 0) {
      return false;
    }

    return this.undoEntries.length >= this.limit
      || (this.undoEntries.length >= FEWEST_KEPT && used + Math.max(0, ...this.stepBytes) > budget);
  }

  /**
   * The snapshot that is least missed if its step has to be replayed instead, or null. The nearest steps always keep theirs.
   * The others are thinned out the more the further away they are, so that some earlier snapshot is never far off.
   */
  findLeastMissed(hasSnapshot, canReplay) {
    const entries = [...this.undoEntries, ...this.redoEntries.toReversed()];
    const here = this.undoEntries.length;
    const kept = [...entries.keys()].filter((index) => hasSnapshot(entries[index].state));
    let found = null;
    let least = Infinity;

    for (const [place, index] of kept.entries()) {
      const distance = index < here ? here - index : index - here + 1;

      if (distance >= FEWEST_KEPT && canReplay(entries[index].state)) {
        const missed = ((kept[place + 1] ?? entries.length) - (kept[place - 1] ?? -1)) / distance;

        if (missed < least) {
          least = missed;
          found = entries[index];
        }
      }
    }

    return found;
  }

  clear() {
    for (const entry of [...this.undoEntries, ...this.redoEntries]) {
      this.dispose?.(entry.state);
    }

    this.undoEntries = [];
    this.redoEntries = [];
  }

  /** Keep the state before a new action. Any redo branch is discarded. */
  remember(label, state) {
    this.undoEntries.push({ label, state });

    for (const discarded of this.redoEntries) {
      this.dispose?.(discarded.state);
    }

    this.redoEntries = [];
    this.trim();
  }

  undo(current) {
    const previous = this.undoEntries.pop();

    if (!previous) {
      return null;
    }

    this.redoEntries.push({ label: previous.label, state: current });
    this.trim();

    return previous.state;
  }

  redo(current) {
    const next = this.redoEntries.pop();

    if (!next) {
      return null;
    }

    this.undoEntries.push({ label: next.label, state: current });
    this.trim();

    return next.state;
  }

  remove(entry) {
    for (const list of [this.undoEntries, this.redoEntries]) {
      const index = list.indexOf(entry);

      if (index >= 0) {
        list.splice(index, 1);
        this.dispose?.(entry.state);
        return true;
      }
    }

    return false;
  }

  trim() {
    while (this.undoEntries.length > this.limit) {
      const removed = this.undoEntries.shift();
      this.dispose?.(removed.state);
    }

    while (this.redoEntries.length > this.limit) {
      const removed = this.redoEntries.shift();
      this.dispose?.(removed.state);
    }
  }

  get canUndo() {
    return this.undoEntries.length > 0;
  }

  get canRedo() {
    return this.redoEntries.length > 0;
  }
}
