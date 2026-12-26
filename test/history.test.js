import test from "node:test";
import assert from "node:assert/strict";

import { HistoryStack, leadsTo } from "../src/playground/history.js";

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

test("undo warns once another step like the last ones would push the oldest out", () => {
  const history = new HistoryStack({ limit: 5 });

  history.remember("a", {});
  history.measureStep(10);
  assert.equal(history.isNearlyFull(95, 100), false, "the first few are always kept");
  history.remember("b", {});
  history.remember("c", {});
  assert.equal(history.isNearlyFull(80, 100), false);
  assert.equal(history.isNearlyFull(95, 100), true);
  history.undo({});
  assert.equal(history.isNearlyFull(95, 100), false, "a new stroke drops what could be redone");
  history.redo({});
  history.remember("d", {});
  assert.equal(history.isNearlyFull(0, 100), false);
  history.remember("e", {});
  assert.equal(history.isNearlyFull(0, 100), true, "there is a most number of steps too");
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

test("a step can be replayed only from an earlier one of the same sheet", () => {
  const paper = {};
  const events = [{}, {}, {}, {}];
  const mark = (count, more = {}) => ({ firstPaper: paper, events, count, complete: true, ...more });

  assert.equal(leadsTo(mark(1), mark(3)), true);
  assert.equal(leadsTo(mark(1), mark(3, { events: [...events] })), true, "an undo copies the list, but not what is in it");
  assert.equal(leadsTo(mark(3), mark(1)), false);
  assert.equal(leadsTo(mark(0), mark(3)), true, "a clean sheet leads to everything on it");
  assert.equal(leadsTo(mark(2), mark(3, { events: [{}, {}, {}, {}] })), false, "another sheet");
  assert.equal(leadsTo(mark(1), mark(3, { firstPaper: {} })), false);
  assert.equal(leadsTo(mark(1, { complete: false }), mark(3)), false);
});

test("snapshots are thinned out with distance, and the nearest steps keep theirs", () => {
  const history = new HistoryStack({ limit: 1000 });

  for (let id = 0; id < 100; id += 1) {
    history.remember("Stroke", { id, gpu: true });

    while (history.undoEntries.filter(({ state }) => state.gpu).length > 12) {
      history.findLeastMissed((state) => state.gpu, () => true).state = { id };
    }
  }

  const kept = history.undoEntries.filter(({ state }) => state.gpu).map(({ state }) => 100 - state.id);

  assert.equal(history.undoEntries.length, 100, "no step is lost");
  assert.deepEqual(kept.slice(-2), [2, 1]);
  assert.ok(kept[0] > 30, `the furthest snapshot is ${kept[0]} steps back`);

  for (const [index, distance] of kept.slice(0, -1).entries()) {
    assert.ok(distance - kept[index + 1] <= Math.max(1, distance * 0.7), `the gap at ${distance} steps back is ${distance - kept[index + 1]}`);
  }

  assert.equal(history.findLeastMissed((state) => state.gpu, () => false), null);
});
