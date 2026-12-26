/**
 * Stores the sheet by itself after each change, and brings it back when the page is opened again after a reload, a crash
 * or a reset of the graphics card. What is stored is what happened to the sheet, and the ink is made again from that:
 * copying the ink itself would stop the pen.
 */
const TAB_KEY = "pen-open-sheet";
/** A page that is being reloaded takes a moment to let go of its sheet. */
const LET_GO_MS = 1000;
/** A sheet that did not come back this many times may be what stops the page, so it goes to the drawings instead. */
const MOST_ATTEMPTS = 2;
/** How often a drawing that plays by itself is stored. */
const PLAYING_SECONDS = 5;

const flatPoints = new WeakMap();

/** Points as one row of numbers, which the browser stores many times faster than as many small objects. */
export function flattenPoints(points) {
  let flat = flatPoints.get(points);

  if (!flat) {
    flat = new Float64Array(points.length * 2);
    points.forEach(({ x, y }, index) => flat.set([x, y], index * 2));
    flatPoints.set(points, flat);
  }

  return flat;
}

export function spreadPoints(flat) {
  return Array.from({ length: flat.length / 2 }, (_, index) => ({ x: flat[index * 2], y: flat[index * 2 + 1] }));
}

/** Whether what a link asks for is what is on the stored sheet. A link that asks for nothing takes any. */
export function isAskedFor(asked, { sheetContent }) {
  if (asked.content === "freehand") {
    return true;
  }

  const key = asked.content === "text" ? "text" : "sketch";

  return asked.content === sheetContent.content && asked[key] === sheetContent[key];
}

/**
 * Sorts the stored sheets for a page that opens. `returns` goes on the sheet, `keeps` have changes that were never kept and
 * go to the drawings, and `drops` are kept there already. `open` has the ids of pages that are still open.
 */
export function sortSheets(sheets, { own, open, asked }) {
  const left = sheets.filter(({ id }) => id === own || !open.has(id)).sort((one, other) => other.savedAt - one.savedAt);
  const returns = [...left.filter(({ id }) => id === own), ...left.filter(({ id, file }) => id !== own && file.changed)]
    .slice(0, 1)
    .find(({ state, attempts }) => isAskedFor(asked, state) && attempts < MOST_ATTEMPTS) ?? null;
  const others = left.filter((sheet) => sheet !== returns);

  return { returns, keeps: others.filter(({ file }) => file.changed), drops: others.filter(({ file }) => !file.changed) };
}

/** A drawing as the Drawings screen keeps them, from a stored sheet and its parts. */
export function drawingFromSheet({ state, recording }, { basis, events }) {
  return {
    ...state,
    drawnLines: state.drawnLines.map(({ points, tool }) => ({ points: spreadPoints(points), tool })),
    basis,
    recording: recording && { ...recording, events },
    performance: null,
    ink: null,
  };
}

/** Holds the name of this page's sheet for as long as the page is open, so that no other page takes the sheet. */
async function claimSheet(locks, tab) {
  const hold = (id, options) => new Promise((resolve) => {
    locks.request(`${TAB_KEY}:${id}`, options, () => {
      resolve(true);

      return new Promise(() => {});
    }).catch(() => resolve(false));
  });
  const previous = tab.getItem(TAB_KEY);

  if (previous && await hold(previous, { signal: AbortSignal.timeout(LET_GO_MS) })) {
    return previous;
  }

  // A copied tab comes with the name of the one it was copied from.
  const id = crypto.randomUUID();

  await hold(id, {});
  tab.setItem(TAB_KEY, id);

  return id;
}

async function findOpenSheets(locks) {
  const { held } = await locks.query();

  return new Set(held.map(({ name }) => name).filter((name) => name.startsWith(`${TAB_KEY}:`)).map((name) => name.slice(TAB_KEY.length + 1)));
}

export class SheetRecovery {
  /**
   * `file` is the DrawingFile on the sheet. `keep(drawing, name)` puts a drawing among the kept ones, `openKept(id)` puts one
   * of those on the sheet, and `onKept` says that drawings that could not come back are there.
   */
  constructor(playground, { file, store, keep, openKept, onKept = () => {} }) {
    Object.assign(this, { playground, file, store, keep, openKept, onKept });
    this.id = null;
    /** Nothing is stored before the last sheet is back, as that would replace it. */
    this.isReady = false;
    this.failed = false;
    this.forgetStored();
  }

  get isWorking() {
    return this.isReady && !this.failed;
  }

  forgetStored() {
    this.seen = null;
    this.stored = { basis: undefined, events: null, count: 0 };
  }

  /** Puts the last sheet back, unless `asked` is for something else. Says whether it did. */
  async begin(asked, { locks = navigator.locks, tab = sessionStorage, linked = false } = {}) {
    try {
      this.id = await claimSheet(locks, tab);

      const { returns, keeps, drops } = sortSheets(await this.store.list(), { own: this.id, open: await findOpenSheets(locks), asked });

      await Promise.all(drops.map(({ id }) => this.store.remove(id)));

      const isBack = returns ? await this.bringBack(returns, { linked }) : false;

      if (returns && !isBack) {
        keeps.unshift(returns);
      }

      for (const sheet of keeps) {
        // Without changes it is among the drawings already.
        if (sheet.file.changed) {
          await this.keep(drawingFromSheet(sheet, await this.store.readParts(sheet.id)), sheet.file.name);
        }

        await this.store.remove(sheet.id);
      }

      if (keeps.some(({ file }) => file.changed)) {
        this.onKept();
      }

      this.isReady = true;

      return isBack;
    } catch (error) {
      console.warn("The last sheet could not be brought back.", error);
      this.failed = true;

      return false;
    }
  }

  async bringBack(sheet, { linked }) {
    const { playground, file, store, id } = this;

    // Counted before it is tried, as the page may not live to tell.
    await store.save({ ...sheet, attempts: sheet.attempts + 1 });
    await playground.ready;

    // You were quicker.
    if (!playground.blank) {
      return false;
    }

    try {
      file.onChange({ name: "Bringing it back…" });

      if (sheet.file.id !== undefined && !sheet.file.changed) {
        await this.openKept(sheet.file.id);
      } else {
        const drawing = drawingFromSheet(sheet, await store.readParts(sheet.id));
        const { settings } = playground;

        // Settings can change after the last line. Those of this page are newer, but another page may have changed them too.
        drawing.settings = sheet.id === id || linked ? { ...drawing.settings, ...settings } : drawing.settings;
        await playground.bringBackSheet(drawing);
      }

      file.start({ id: sheet.file.id, name: sheet.file.name });

      if (sheet.file.changed) {
        file.keptEdits = -1;
      }

      if (sheet.id !== id) {
        await store.remove(sheet.id);
      }

      return true;
    } catch (error) {
      console.warn("The last sheet could not be made again.", error);
      playground.startNewSheet();
      file.start();

      return false;
    }
  }

  /** What to look at to tell whether the sheet has changed. */
  describeState() {
    const { playground, file } = this;
    const playing = playground.isPerforming && !playground.freehand ? Math.floor(playground.time / PLAYING_SECONDS) : null;

    return [playground.edits, playground.blank, playground.basis, playground.drawnLines, playground.drawnLines.length, playground.sheetContent, file.id, file.name, file.isChanged, playing, playground.paused];
  }

  /** Stores the sheet if it has changed. With `now` it does not wait for the end of a line, as the page may be about to go. */
  update({ now = false } = {}) {
    const { playground } = this;

    if (!this.isWorking || playground.busy || playground.freshSheet || (!now && playground.freehand?.down)) {
      return;
    }

    const state = this.describeState();

    if (!now && this.seen && state.every((value, index) => value === this.seen[index])) {
      return;
    }

    try {
      this.write(state).catch((error) => this.giveUp(error));
    } catch (error) {
      this.giveUp(error);
    }
  }

  giveUp(error) {
    // A full disk, or a browser that stores nothing.
    console.warn("The sheet can no longer be stored by itself.", error);
    this.failed = true;
  }

  write(state) {
    const { playground, file, store, id } = this;

    this.seen = state;

    if (playground.blank) {
      this.forgetStored();
      this.seen = state;

      return store.remove(id);
    }

    const sheet = {
      id,
      savedAt: Date.now(),
      attempts: 0,
      file: { id: file.id, name: file.name, changed: file.isChanged },
      state: playground.describeForRecovery(),
      recording: null,
    };

    sheet.state.drawnLines = sheet.state.drawnLines.map(({ points, tool }) => ({ points: flattenPoints(points), tool }));

    // It is among the drawings already, with its ink.
    if (file.id !== undefined && !file.isChanged) {
      return store.save(sheet);
    }

    const parts = {};

    if (this.stored.basis !== playground.basis) {
      parts.basis = playground.basis;
      this.stored.basis = playground.basis;
    }

    const mark = playground.markRecording();

    if (mark) {
      const { events, count, firstPaper, complete } = mark;
      const goesOn = this.stored.events === events && this.stored.count <= count;
      const from = goesOn ? this.stored.count : 0;

      sheet.recording = { firstPaper, complete };
      parts.events = { at: from, list: events.slice(from, count) };
      Object.assign(this.stored, { events, count });
    }

    return store.save(sheet, parts);
  }
}
