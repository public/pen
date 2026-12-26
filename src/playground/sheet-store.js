/**
 * Where the sheet of each open page is kept while it is drawn on, apart from the drawings you keep yourself. The strokes
 * are stored in pieces, so that another line adds only its own.
 */
const DATABASE = "pen-open-sheets";
const SHEETS = "sheets";
const PARTS = "parts";

function finish(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function finishAll(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

/** Every part of a sheet, or every one of a kind. */
function partsOf(id, kind) {
  return kind === undefined ? IDBKeyRange.bound([id], [id, []]) : IDBKeyRange.bound([id, kind], [id, kind, []]);
}

export class SheetStore {
  /** It stays open, so that a page about to close can still store something: opening it would take too long then. */
  static async open() {
    const request = indexedDB.open(DATABASE, 1);

    request.onupgradeneeded = () => {
      request.result.createObjectStore(SHEETS, { keyPath: "id" });
      request.result.createObjectStore(PARTS);
    };

    return new SheetStore(await finish(request));
  }

  constructor(database) {
    this.database = database;
  }

  list() {
    return finish(this.database.transaction(SHEETS).objectStore(SHEETS).getAll());
  }

  /**
   * `basis` and `events` are left out where they have not changed. Events with `at` 0 replace all that were stored, and
   * others go after them.
   */
  save(sheet, { basis, events } = {}) {
    const transaction = this.database.transaction([SHEETS, PARTS], "readwrite");
    const parts = transaction.objectStore(PARTS);
    const stored = finishAll(transaction);

    transaction.objectStore(SHEETS).put(sheet);

    if (basis !== undefined) {
      parts.put(basis, [sheet.id, "basis"]);
    }

    if (events) {
      if (events.at === 0) {
        parts.delete(partsOf(sheet.id, "events"));
      }

      if (events.list.length > 0) {
        parts.put(events.list, [sheet.id, "events", events.at]);
      }
    }

    transaction.commit?.();

    return stored;
  }

  async readParts(id) {
    const parts = this.database.transaction(PARTS).objectStore(PARTS);
    const [basis, events] = await Promise.all([finish(parts.get([id, "basis"])), finish(parts.getAll(partsOf(id, "events")))]);

    return { basis: basis ?? null, events: events.flat() };
  }

  remove(id) {
    const transaction = this.database.transaction([SHEETS, PARTS], "readwrite");

    transaction.objectStore(SHEETS).delete(id);
    transaction.objectStore(PARTS).delete(partsOf(id));
    transaction.commit?.();

    return finishAll(transaction);
  }
}
