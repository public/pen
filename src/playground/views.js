/** The views the playground used to have, kept so old settings and links still open sensibly. */
export const LEGACY_VIEWS = {
  page: { zoom: 1, follow: false },
  close: { zoom: 3.4, follow: true },
  macro: { zoom: 9, follow: true },
};

/** Turns an older `view` setting into the zoom and follow it stood for, and drops the old name. */
export function updateOlderView(settings) {
  if (!Object.hasOwn(settings, "view")) {
    return settings;
  }

  const { view, ...rest } = settings;
  const older = LEGACY_VIEWS[String(view).trim().toLowerCase()];

  return older ? { ...rest, ...older } : rest;
}
