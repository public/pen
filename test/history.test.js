import test from "node:test";
import assert from "node:assert/strict";

import { HistoryStack } from "../src/playground/history.js";

test("history remembers states, undoes, redoes and drops a stale redo branch", () => {
  const history = new HistoryStack({ limit: 5, maxBytes: 10000, weigh: () => 10 });

  history.remember("initial", { id: 0 });
  history.remember("second", { id: 1 });
  assert.equal(history.canUndo, true);

  const undone = history.undo({ id: 2 });
  assert.deepEqual(undone, { id: 1 });
  assert.equal(history.canRedo, true);

  const redone = history.redo({ id: 1 });
  assert.deepEqual(redone, { id: 2 });

  history.undo({ id: 2 });
  history.remember("new branch", { id: 3 });
  assert.equal(history.canRedo, false);
});

test("history trims by snapshot count and memory budget", () => {
  const history = new HistoryStack({ limit: 2, maxBytes: 10000, weigh: (state) => state.size });

  history.remember("a", { size: 10 });
  history.remember("b", { size: 10 });
  history.remember("c", { size: 10 });
  assert.equal(history.undoEntries.length, 2);

  const small = new HistoryStack({ limit: 10, maxBytes: 15, weigh: (state) => state.size });
  small.remember("a", { size: 10 });
  small.remember("b", { size: 10 });
  assert.equal(small.undoEntries.length, 1);
});

test("history releases discarded GPU snapshots", () => {
  const disposed = [];
  const history = new HistoryStack({
    limit: 2,
    maxBytes: 0,
    weigh: () => 0,
    dispose: (state) => disposed.push(state.id),
  });

  history.remember("a", { id: 0 });
  history.remember("b", { id: 1 });
  history.remember("c", { id: 2 });
  assert.deepEqual(disposed, [0]);

  history.undo({ id: 3 });
  history.remember("new branch", { id: 4 });
  assert.deepEqual(disposed, [0, 3]);

  history.clear();
  assert.deepEqual(disposed, [0, 3, 1, 4]);
});

test("replacing a GPU history entry with a packed one updates the RAM total", () => {
  const history = new HistoryStack({ limit: 5, maxBytes: 100, weigh: (state) => state.size });
  history.remember("gpu", { size: 0 });
  const entry = history.undoEntries[0];

  history.replaceState(entry, { size: 40 });
  assert.equal(entry.bytes, 40);
  assert.equal(history.bytes, 40);
  assert.equal(history.undoEntries.length, 1);
});

test("swap undo and redo exchange live state without copying entries", () => {
  const history = new HistoryStack({ limit: 5, maxBytes: 100, weigh: (state) => state.size });
  history.remember("a", { id: 0, size: 10 });
  history.remember("b", { id: 1, size: 10 });
  let live = { id: 2, size: 10 };

  const swap = (entry) => {
    const stored = entry.state;
    entry.state = live;
    live = stored;
  };

  history.swapUndo(swap);
  assert.equal(live.id, 1);
  assert.deepEqual(history.redoEntries.map((entry) => entry.state.id), [2]);
  assert.deepEqual(history.undoEntries.map((entry) => entry.state.id), [0]);

  history.swapUndo(swap);
  assert.equal(live.id, 0);
  assert.deepEqual(history.redoEntries.map((entry) => entry.state.id), [2, 1]);

  history.swapRedo(swap);
  assert.equal(live.id, 1);
  assert.deepEqual(history.undoEntries.map((entry) => entry.state.id), [0]);
  assert.deepEqual(history.redoEntries.map((entry) => entry.state.id), [2]);
  assert.equal(history.bytes, 20);
});
