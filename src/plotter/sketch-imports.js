/**
 * What a sketch can import. The only package there is, is Turtletoy, which brings its turtles: https://turtletoy.net. It is loaded
 * when a sketch asks for it, and runs in the sandbox with the sketch.
 */
const TURTLETOY = new URL("../../vendor/turtletoy/turtletoy.umd.cjs", import.meta.url);
const IMPORT = /^[ \t]*import\s+(?:([\w$*{},\s]+?)\s+from\s+)?(["'])([^"'\n]+)\2[ \t]*;?/gm;

let turtletoy = null;

/** Turns imports into plain code on the same lines, as a sketch is not a module. */
export function readImports(code) {
  let usesTurtletoy = false;
  let unknown = null;

  const body = code.replace(IMPORT, (whole, names, quote, from, at) => {
    if (from !== "turtletoy") {
      unknown ??= { name: from, line: code.slice(0, at).split("\n").length + (whole.match(/^\s*/)[0].match(/\n/g)?.length ?? 0) };
      return whole;
    }

    usesTurtletoy = true;

    const lineEnds = "\n".repeat(whole.split("\n").length - 1);

    if (!names) {
      return lineEnds;
    }

    const [, all] = names.match(/^\*\s+as\s+([\w$]+)$/) ?? [];

    return `const ${all ?? names.replace(/\s+/g, " ").replace(/([\w$]+) as ([\w$]+)/g, "$1: $2")} = turtletoy;${lineEnds}`;
  });

  return { body, usesTurtletoy, unknown };
}

/** The text of the package. It is asked for again if it could not be loaded. */
export function loadTurtletoy() {
  turtletoy ??= fetch(TURTLETOY).then((response) => {
    if (!response.ok) {
      throw new Error(`the server answered ${response.status}`);
    }

    return response.text();
  }).catch((error) => {
    turtletoy = null;
    throw error;
  });

  return turtletoy;
}
