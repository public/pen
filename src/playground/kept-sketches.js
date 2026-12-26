/** The sketches you wrote, kept in this browser. The ones that come with Pen are never changed: editing one makes a copy. */
const STORAGE_KEY = "pen-playground-sketches";
const LONGEST_NAME = 80;
const MOST_VERSIONS = 30;

function readSketches(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter((sketch) => typeof sketch?.id === "string" && typeof sketch.name === "string" && typeof sketch.code === "string")
    .map(({ id, name, code, versions }) => ({
      id, name, code,
      versions: (Array.isArray(versions) ? versions : []).filter((version) => Number.isFinite(version?.at) && typeof version.code === "string").map(({ at, code: then }) => ({ at, code: then })),
    }));
}

export class KeptSketches {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.sketches = [];
    this.last = null;

    try {
      const kept = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "{}");

      this.sketches = readSketches(kept?.sketches);
      this.last = typeof kept?.last === "string" ? kept.last : null;
    } catch {
      // Without storage they last for this visit.
    }
  }

  /** Throws if there is no room, as what you wrote would be lost. */
  save() {
    this.storage?.setItem(STORAGE_KEY, JSON.stringify({ sketches: this.sketches, last: this.last }));
  }

  find(id) {
    return this.sketches.find((sketch) => sketch.id === id);
  }

  /** A sketch under a name and an id that are still free. */
  create(name, code, versions = []) {
    const names = new Set(this.sketches.map((sketch) => sketch.name));
    let free = name;

    for (let count = 2; names.has(free); count += 1) {
      free = `${name} ${count}`;
    }

    const used = this.sketches.map(({ id }) => Number(/^own-(\d+)$/.exec(id)?.[1] ?? 0));

    return { id: `own-${Math.max(0, ...used) + 1}`, name: free, code, versions };
  }

  add(name, code) {
    const sketch = this.create(name, code);

    this.sketches.push(sketch);
    this.last = sketch.id;
    this.save();
    return sketch;
  }

  /** Adds sketches from a file, except those that are here with the same code and versions. Gives back how many. Adds all, or throws. */
  bringIn(raw) {
    const before = this.sketches;
    const describe = ({ code, versions }) => JSON.stringify([code, versions]);
    const known = new Set(before.map(describe));

    this.sketches = [...before];

    for (const sketch of readSketches(raw)) {
      if (!known.has(describe(sketch))) {
        known.add(describe(sketch));
        this.sketches.push(this.create(sketch.name.slice(0, LONGEST_NAME), sketch.code, sketch.versions.slice(-MOST_VERSIONS)));
      }
    }

    const added = this.sketches.length - before.length;

    if (added > 0) {
      try {
        this.save();
      } catch (error) {
        this.sketches = before;
        throw error;
      }
    }

    return added;
  }

  change(id, values) {
    const sketch = this.find(id);

    if (values.code !== undefined) {
      sketch.code = values.code;
    }

    if (values.name?.trim()) {
      sketch.name = values.name.trim().slice(0, LONGEST_NAME);
    }

    this.save();
  }

  /** Remembers the code as it is now, unless that is the last thing it remembered. The oldest make way. */
  keepVersion(id, at = Date.now()) {
    const sketch = this.find(id);

    if (!sketch || sketch.versions.at(-1)?.code === sketch.code) {
      return false;
    }

    const before = sketch.versions;

    sketch.versions = [...before, { at, code: sketch.code }].slice(-MOST_VERSIONS);

    try {
      this.save();
    } catch (error) {
      sketch.versions = before;
      throw error;
    }

    return true;
  }

  remove(id) {
    this.sketches = this.sketches.filter((sketch) => sketch.id !== id);
    this.last = null;
    this.save();
  }

  open(id) {
    this.last = id;

    try {
      this.save();
    } catch {
      // Only which one was open is lost.
    }
  }
}
