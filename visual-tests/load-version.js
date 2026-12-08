/**
 * Loads source files by name from any version of the playground. Until 8 December 2026 they all lay in src, with the presets,
 * the sliders and the ink's properties in settings.js.
 */
const PLACES = {
  "ball-pens": ["simulation/ball-pens"],
  "drawn-lines": ["hand/drawn-lines"],
  examples: ["hand/examples"],
  "fountain-pen": ["simulation/fountain-pen"],
  highlighter: ["simulation/highlighter"],
  "ink-simulation": ["simulation/ink-simulation"],
  "pen-motion": ["hand/pen-motion"],
  "pen-path": ["hand/pen-path"],
  "scene-renderer": ["renderer/scene-renderer"],
  settings: ["playground/settings", "presets/quality-levels", "presets/matched-looks", "simulation/ink-properties"],
};

const layouts = new Map();

/** Whether a version has its source in folders. Nothing else is imported by this file, so it fails only when it is missing. */
function hasFolders(source) {
  if (!layouts.has(source.href)) {
    layouts.set(source.href, import(new URL("presets/default-parameters.js", source)).then(() => true, () => false));
  }

  return layouts.get(source.href);
}

/** `source` is the address of a version's src folder, with a slash at the end. Gives everything the named files export. */
export async function loadFrom(source, ...names) {
  const folders = await hasFolders(source);
  const paths = names.flatMap((name) => (folders ? PLACES[name] : [name]));
  const modules = await Promise.all(paths.map((path) => import(new URL(`${path}.js`, source))));

  return Object.assign({}, ...modules);
}

/** The same, from the version whose page is open. */
export function loadFromPage(...names) {
  return loadFrom(new URL("src/", document.baseURI), ...names);
}
