/** Undo/redo stack for sheet states, bounded by snapshot count and memory use. */

export function measureInk(ink) {
  if (!ink?.layers) {
    return 0;
  }

  let bytes = 0;

  for (const target of Object.values(ink.layers)) {
    for (const { blocks, values, chunks } of target) {
      bytes += blocks.byteLength + (values?.byteLength ?? 0);

      if (chunks) {
        for (const chunk of chunks) {
          bytes += chunk.byteLength;
        }
      }
    }
  }

  return bytes;
}

export function measureState(state) {
  if (state?.gpu) {
    return 0;
  }

  return measureInk(state?.ink) + (state?.drawnLines ? JSON.stringify(state.drawnLines).length * 2 : 0);
}

export class HistoryStack {
  constructor({ limit = 12, maxBytes = 256 * 1024 * 1024, weigh = measureState, dispose = null } = {}) {
    this.limit = Math.max(1, limit | 0);
    this.maxBytes = Math.max(0, maxBytes);
    this.weigh = weigh;
    this.dispose = dispose;
    this.undoEntries = [];
    this.redoEntries = [];
    this.bytes = 0;
  }

  clear() {
    for (const entry of [...this.undoEntries, ...this.redoEntries]) {
      this.dispose?.(entry.state);
    }
    this.undoEntries = [];
    this.redoEntries = [];
    this.bytes = 0;
  }

  /** Keep the state before a new action. Any redo branch is discarded. */
  remember(label, state) {
    const entry = { label, state, bytes: this.weigh(state) };

    this.undoEntries.push(entry);
    this.bytes += entry.bytes;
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

    this.bytes -= previous.bytes;
    const entry = { label: previous.label, state: current, bytes: this.weigh(current) };

    this.redoEntries.push(entry);
    this.bytes += entry.bytes;
    this.trim();

    return previous.state;
  }

  redo(current) {
    const next = this.redoEntries.pop();

    if (!next) {
      return null;
    }

    this.bytes -= next.bytes;
    const entry = { label: next.label, state: current, bytes: this.weigh(current) };

    this.undoEntries.push(entry);
    this.bytes += entry.bytes;
    this.trim();

    return next.state;
  }

  /** Undo by exchanging the live resources with the previous entry, so no snapshot copy is needed. */
  swapUndo(swap) {
    const entry = this.undoEntries.pop();

    if (!entry) {
      return false;
    }

    this.bytes -= entry.bytes;
    swap(entry);
    entry.bytes = this.weigh(entry.state);
    this.bytes += entry.bytes;
    this.redoEntries.push(entry);
    this.trim();
    return true;
  }

  /** Redo by exchanging the live resources with the next redo entry. */
  swapRedo(swap) {
    const entry = this.redoEntries.pop();

    if (!entry) {
      return false;
    }

    this.bytes -= entry.bytes;
    swap(entry);
    entry.bytes = this.weigh(entry.state);
    this.bytes += entry.bytes;
    this.undoEntries.push(entry);
    this.trim();
    return true;
  }

  remove(entry) {
    for (const list of [this.undoEntries, this.redoEntries]) {
      const index = list.indexOf(entry);

      if (index >= 0) {
        this.bytes -= entry.bytes;
        list.splice(index, 1);
        this.dispose?.(entry.state);
        return true;
      }
    }

    return false;
  }

  replaceState(entry, state) {
    const oldBytes = entry.bytes;
    entry.state = state;
    entry.bytes = this.weigh(state);
    this.bytes += entry.bytes - oldBytes;
  }

  trim() {
    while (this.undoEntries.length > this.limit) {
      const removed = this.undoEntries.shift();
      this.bytes -= removed.bytes;
      this.dispose?.(removed.state);
    }

    while (this.undoEntries.length > 1 && this.maxBytes > 0 && this.bytes > this.maxBytes) {
      const removed = this.undoEntries.shift();
      this.bytes -= removed.bytes;
      this.dispose?.(removed.state);
    }

    while (this.redoEntries.length > this.limit) {
      const removed = this.redoEntries.shift();
      this.bytes -= removed.bytes;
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
