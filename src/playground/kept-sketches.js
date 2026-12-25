/** The sketches you wrote, kept in this browser. The ones that come with Pen are never changed: editing one makes a copy. */
const STORAGE_KEY = "pen-playground-sketches";
const LONGEST_NAME = 80;

export class KeptSketches {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.sketches = [];
    this.last = null;

    try {
      const kept = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "{}");

      this.sketches = (Array.isArray(kept?.sketches) ? kept.sketches : [])
        .filter((sketch) => typeof sketch?.id === "string" && typeof sketch.name === "string" && typeof sketch.code === "string")
        .map(({ id, name, code }) => ({ id, name, code }));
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

  add(name, code) {
    const names = new Set(this.sketches.map((sketch) => sketch.name));
    let free = name;

    for (let count = 2; names.has(free); count += 1) {
      free = `${name} ${count}`;
    }

    const used = this.sketches.map(({ id }) => Number(/^own-(\d+)$/.exec(id)?.[1] ?? 0));
    const sketch = { id: `own-${Math.max(0, ...used) + 1}`, name: free, code };

    this.sketches.push(sketch);
    this.last = sketch.id;
    this.save();
    return sketch;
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
