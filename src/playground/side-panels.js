/**
 * The tools and the settings slide in over the paper and out again, each on its own. The paper never changes size for them,
 * so the drawing stays where it is. How they were left is remembered in this browser.
 */
const STORAGE_KEY = "pen-playground-panels";
const SHORTCUT = "Ctrl+\\";

export function loadPanels(storage = globalThis.localStorage) {
  const panels = { tools: true, settings: true, tab: "tool", handwriting: false };

  try {
    const kept = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "{}");

    for (const key of Object.keys(panels)) {
      if (typeof kept?.[key] === typeof panels[key]) {
        panels[key] = kept[key];
      }
    }
  } catch {
    // Without storage they start out open.
  }

  return panels;
}

export function savePanels(panels, storage = globalThis.localStorage) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(panels));
  } catch {
    // They still slide.
  }
}

/** What the shortcut does: hides whatever is out, or brings both back. */
export function flipBoth({ tools, settings }) {
  const show = !tools && !settings;

  return { tools: show, settings: show };
}

/**
 * `narrow` is the media query of a phone, where the tools are a strip that stays, and the settings a sheet that always starts closed.
 */
export function connectSidePanels({ panels, rail, panel, chip, railToggle, panelToggle, narrow, onMove = () => {} }) {
  let sheetOpen = false;

  function isOpen(side) {
    if (narrow.matches) {
      return side === "tools" || sheetOpen;
    }

    return panels[side];
  }

  function refresh() {
    for (const [side, element, toggle] of [["tools", rail, railToggle], ["settings", panel, panelToggle]]) {
      const open = isOpen(side);

      element.classList.toggle("away", !open);
      // What is out of sight cannot be reached with the keyboard either.
      element.inert = !open;
      toggle.setAttribute("aria-expanded", String(open));
    }

    chip.classList.toggle("away", isOpen("tools"));
    chip.inert = isOpen("tools");
    onMove();
  }

  function set(side, open) {
    if (narrow.matches) {
      if (side === "settings") {
        sheetOpen = open;
      }
    } else {
      panels[side] = open;
      savePanels(panels);
    }

    refresh();
  }

  railToggle.addEventListener("click", () => set("tools", !isOpen("tools")));
  panelToggle.addEventListener("click", () => set("settings", !isOpen("settings")));
  chip.addEventListener("click", () => {
    set("tools", true);
    rail.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  });
  railToggle.title += ` (${SHORTCUT} for both)`;
  panelToggle.title += ` (${SHORTCUT} for both)`;

  window.addEventListener("keydown", (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || (event.key !== "\\" && event.code !== "Backslash")) {
      return;
    }

    event.preventDefault();

    if (narrow.matches) {
      set("settings", !sheetOpen);
      return;
    }

    Object.assign(panels, flipBoth(panels));
    savePanels(panels);
    refresh();
  });

  narrow.addEventListener("change", refresh);
  refresh();

  return {
    isOpen,
    set,
    /** How far each side reaches over the paper, in CSS pixels. */
    measure() {
      if (narrow.matches) {
        return { left: 0, right: 0, top: 0, bottom: 0 };
      }

      return { left: isOpen("tools") ? rail.offsetWidth : 0, right: isOpen("settings") ? panel.offsetWidth : 0, top: 0, bottom: 0 };
    },
  };
}

/** Tabs of which one shows, moved between with the arrow keys as well. */
export function connectTabs(tabs, { chosen, onChoose = () => {} }) {
  function show(name) {
    for (const tab of tabs) {
      const picked = tab.dataset.tab === name;

      tab.setAttribute("aria-selected", String(picked));
      tab.tabIndex = picked ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !picked;
    }

    onChoose(name);
  }

  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener("click", () => show(tab.dataset.tab));
    tab.addEventListener("keydown", (event) => {
      const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }[event.key];

      if (next === undefined) {
        return;
      }

      event.preventDefault();

      const target = tabs[(next + tabs.length) % tabs.length];

      target.focus();
      show(target.dataset.tab);
    });
  }

  show(tabs.some((tab) => tab.dataset.tab === chosen) ? chosen : tabs[0].dataset.tab);

  return { show };
}
