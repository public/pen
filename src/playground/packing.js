/**
 * Writes what the browser can store, such as a drawing with its ink, as JSON with the binary parts beside it, and reads it
 * back. What is not plain JSON becomes a list that starts with a mark. Something met twice is written once.
 */
const MARK = "$";
const ARRAYS = { Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array };
const NUMBERS = { NaN: NaN, Infinity: Infinity, "-Infinity": -Infinity, "-0": -0 };

/** `addPart(part)` takes a Blob or bytes, and says under which number they can be found again. */
export function pack(value, addPart) {
  const met = new Map();

  function packOne(one) {
    if (one === undefined) {
      return [`${MARK}undefined`];
    }

    if (typeof one === "number" && (!Number.isFinite(one) || Object.is(one, -0))) {
      return [`${MARK}number`, Object.is(one, -0) ? "-0" : String(one)];
    }

    if (one === null || typeof one !== "object") {
      if (typeof one === "function" || typeof one === "symbol" || typeof one === "bigint") {
        throw new Error(`a ${typeof one} cannot be exported`);
      }

      return one;
    }

    if (met.has(one)) {
      return [`${MARK}again`, met.get(one)];
    }

    met.set(one, met.size);

    if (one instanceof Date) {
      return [`${MARK}date`, one.getTime()];
    }

    if (one instanceof Blob) {
      return [`${MARK}blob`, addPart(one), one.type];
    }

    if (ArrayBuffer.isView(one)) {
      const name = one.constructor.name;

      if (!ARRAYS[name]) {
        throw new Error(`a ${name} cannot be exported`);
      }

      return [`${MARK}array`, addPart(new Uint8Array(one.buffer, one.byteOffset, one.byteLength)), name];
    }

    if (Array.isArray(one)) {
      const items = one.map(packOne);

      // A list of your own may start with a mark too.
      return typeof one[0] === "string" && one[0].startsWith(MARK) ? [`${MARK}list`, ...items] : items;
    }

    if (one instanceof Map || one instanceof Set || one instanceof ArrayBuffer) {
      throw new Error(`a ${one.constructor.name} cannot be exported`);
    }

    return Object.fromEntries(Object.entries(one).map(([key, inner]) => [key, packOne(inner)]));
  }

  return packOne(value);
}

/** `readPart(number, type)` gives a part back as a Blob. */
export async function unpack(value, readPart) {
  const met = [];

  /** Counts in the same order as `pack`: a thing before what is in it. */
  function meet(one) {
    met.push(one);

    return one;
  }

  async function unpackItems(items, into) {
    for (const item of items) {
      into.push(isPlain(item) ? item : await unpackOne(item));
    }

    return into;
  }

  async function unpackOne(one) {
    if (isPlain(one)) {
      return one;
    }

    if (!Array.isArray(one)) {
      const result = meet({});

      for (const [key, inner] of Object.entries(one)) {
        // This name would change what kind of thing it is.
        if (key !== "__proto__") {
          result[key] = isPlain(inner) ? inner : await unpackOne(inner);
        }
      }

      return result;
    }

    if (typeof one[0] !== "string" || !one[0].startsWith(MARK)) {
      return unpackItems(one, meet([]));
    }

    const [mark, detail, kind] = one;

    switch (mark.slice(MARK.length)) {
      case "undefined":
        return undefined;
      case "number":
        return NUMBERS[detail];
      case "again":
        return met[detail];
      case "date":
        return meet(new Date(detail));
      case "list":
        return unpackItems(one.slice(1), meet([]));
      case "blob":
        return meet(await readPart(detail, kind));
      case "array": {
        if (!Object.hasOwn(ARRAYS, kind)) {
          break;
        }

        // Its place is taken before the wait, though nothing else is read meanwhile.
        const place = met.push(null) - 1;

        met[place] = new ARRAYS[kind](await (await readPart(detail, "")).arrayBuffer());

        return met[place];
      }
      default:
    }

    throw new Error("the file has something in it that this version of Pen does not know");
  }

  return unpackOne(value);
}

function isPlain(value) {
  return value === null || typeof value !== "object";
}
