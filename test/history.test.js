import test from "node:test";
import assert from "node:assert/strict";

import { HistoryStack } from "../src/playground/history.js";

test("history remembers states, undoes, redoes and drops a stale redo branch", () => {
  const history = new HistoryStack({ limit: 5 });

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

test("history trims by snapshot count", () => {
  const history = new HistoryStack({ limit: 2 });

  history.remember("a", { id: 0 });
  history.remember("b", { id: 1 });
  history.remember("c", { id: 2 });
  assert.equal(history.undoEntries.length, 2);
});

test("history releases discarded GPU snapshots", () => {
  const disposed = [];
  const history = new HistoryStack({
    limit: 2,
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

test("removing an entry releases its snapshot", () => {
  const disposed = [];
  const history = new HistoryStack({ limit: 5, dispose: (state) => disposed.push(state.id) });

  history.remember("a", { id: 0 });
  const entry = history.undoEntries[0];

  assert.equal(history.remove(entry), true);
  assert.deepEqual(disposed, [0]);
  assert.equal(history.undoEntries.length, 0);
});
