/** The Drawings screen: the drawings kept in this browser, a file with all you made, and the examples that come with the page. */
import { EXAMPLE_GROUPS } from "../hand/examples.js";
import { openDialog } from "./dialogs.js";
import { describeAmounts, findNewDrawings, readEverything, writeEverything } from "./everything-file.js";
import { findDownload } from "./saving.js";
import { drawingFromPenSvg, isPenSvg } from "./svg-import.js";

const DATABASE = "pen-playground";
const DRAWINGS = "drawings";
const PREVIEW_WIDTH = 480;
export const UNTITLED = "Untitled";

function finish(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function openDatabase() {
  const request = indexedDB.open(DATABASE, 1);

  request.onupgradeneeded = () => request.result.createObjectStore(DRAWINGS, { keyPath: "id", autoIncrement: true });

  return finish(request);
}

/** Runs one change or search, and waits until it is safely stored. */
async function useDrawings(mode, act) {
  const database = await openDatabase();

  try {
    const transaction = database.transaction(DRAWINGS, mode);
    const stored = new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
    });
    const [answer] = await Promise.all([finish(act(transaction.objectStore(DRAWINGS))), stored]);

    return answer;
  } finally {
    database.close();
  }
}

function squeeze(values) {
  return new Response(new Blob([values]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
}

async function unsqueeze(blob) {
  return new Float32Array(await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

async function changeValues(ink, change) {
  const layers = {};

  for (const [name, textures] of Object.entries(ink.layers)) {
    layers[name] = [];

    for (const { blocks, values } of textures) {
      layers[name].push({ blocks, values: await change(values) });
    }
  }

  return { ...ink, layers };
}

export function drawPreview(canvas) {
  const preview = document.createElement("canvas");

  preview.width = PREVIEW_WIDTH;
  preview.height = Math.round((PREVIEW_WIDTH * canvas.height) / canvas.width);

  const context = preview.getContext("2d");

  context.imageSmoothingQuality = "high";

  try {
    context.drawImage(canvas, 0, 0, preview.width, preview.height);
  } catch {
    // A canvas the SVG compositor worker owns may not be readable from here; the drawing is kept without one.
    return Promise.resolve(null);
  }

  return new Promise((resolve) => preview.toBlob(resolve, "image/webp", 0.85));
}

/** Stores all of them, or none. */
function addDrawings(records) {
  return useDrawings("readwrite", (drawings) => records.map((record) => drawings.add(record)).at(-1));
}

/** Keeps a drawing under its own `id` if it has one, or else as a new one. Gives back the id. */
export async function keepDrawing(drawing, preview, { id, name } = {}) {
  // A drawing kept by the SVG renderer has no simulated ink, only the performance it can be drawn from again.
  const ink = drawing.ink ? await changeValues(drawing.ink, squeeze) : null;
  const record = { savedAt: new Date(), name, preview, drawing: { ...drawing, ink } };

  if (id !== undefined) {
    record.id = id;
  }

  return useDrawings("readwrite", (drawings) => drawings.put(record));
}

export async function openDrawing(playground, id) {
  const { drawing } = await useDrawings("readonly", (drawings) => drawings.get(id));

  await playground.openDrawing({ ...drawing, ink: drawing.ink ? await changeValues(drawing.ink, unsqueeze) : null });
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);

  element.className = className;

  if (text) {
    element.textContent = text;
  }

  return element;
}

function createButton(text, className, onClick) {
  const button = createElement("button", className, text);

  button.type = "button";
  button.addEventListener("click", onClick);

  return button;
}

function createCard({ name, detail, picture, onOpen, onReplay }) {
  const card = createElement("li", "drawing-card");
  const open = createButton("", "drawing-open", onOpen);
  const title = createElement("strong", "", name);
  const actions = createElement("div", "drawing-actions");

  open.append(picture ?? createElement("span", "drawing-blank"), title);
  open.setAttribute("aria-label", `Open ${name}`);

  if (detail) {
    open.append(createElement("span", "note", detail));
  }

  actions.append(createButton("Open", "", onOpen), createButton("Replay", "ma-quiet", onReplay));
  card.append(open, actions);

  return { card, actions };
}

function createDeleteButton(name, onDelete) {
  const button = createButton("Delete", "ma-quiet", () => {
    if (button.dataset.sure) {
      onDelete();
      return;
    }

    button.dataset.sure = "true";
    button.textContent = "Delete for good?";
  });

  button.setAttribute("aria-label", `Delete ${name}`);
  button.addEventListener("blur", () => {
    delete button.dataset.sure;
    button.textContent = "Delete";
  });

  return button;
}

function createPicture(source) {
  const picture = document.createElement("img");

  picture.alt = "";
  picture.src = source;

  return picture;
}

/**
 * The drawing on the sheet as a file: what it is called, where it is kept, and whether it has changed since.
 * Before another takes its place it is kept by itself, so that nothing drawn is lost.
 */
export class DrawingFile {
  constructor(playground, { save, onChange = () => {} }) {
    this.playground = playground;
    this.save = save;
    this.onChange = onChange;
    this.start();
  }

  start({ id, name = UNTITLED } = {}) {
    this.id = id;
    this.name = name;
    this.keptEdits = this.playground.edits;
    this.keepingFailed = false;
    this.onChange(this);
  }

  get isChanged() {
    return this.playground.edits !== this.keptEdits;
  }

  rename(name) {
    const chosen = name.trim() || UNTITLED;

    if (chosen !== this.name) {
      this.name = chosen;
      this.keptEdits = -1;
      this.onChange(this);
    }
  }

  async keep(quality = this.playground.qualityName, onProgress = undefined) {
    // Read first, so that a line drawn while it is stored still counts as a change.
    const { edits } = this.playground;

    this.id = await this.save(quality, onProgress, { id: this.id, name: this.name });
    this.keptEdits = edits;
    this.keepingFailed = false;
    this.onChange(this);
  }

  /** The second time it goes on without, as a browser that cannot store drawings would otherwise never open another. */
  async makeWay() {
    if (!this.isChanged || this.playground.blank || this.keepingFailed) {
      return;
    }

    // This takes a moment, in which the old drawing is still there.
    this.onChange({ name: "Saving…" });

    try {
      await this.keep();
    } catch (error) {
      this.keepingFailed = true;
      this.onChange(this);
      throw new Error(`the drawing on the sheet could not be kept (${error.message}). Choose again to go on without it`);
    }
  }
}

function countEach(stuff) {
  return Object.fromEntries(Object.entries(stuff).map(([kind, list]) => [kind, list.length]));
}

/** `others` lists the sketches, pens and papers you made, and brings in those of a file. */
export function connectDrawings(playground, { file, openButton, panel, backup, onOpen, onProblem, openForeignFile, openCode, others }) {
  const list = panel.querySelector("[data-yours]");
  const examples = panel.querySelector("[data-examples]");
  const note = panel.querySelector('[role="status"]');
  const openFileButton = panel.querySelector("#open-svg");
  const openFileInput = panel.querySelector("#open-svg-file");
  const backupInput = backup.querySelector('[type="file"]');
  const backupNote = backup.querySelector('[role="status"]');
  let working = false;

  function tellNote(text) {
    note.textContent = text;
  }

  /** The dialog can be closed while it is busy. Then the screen behind it says how it went. */
  function tellBackup(text) {
    (backup.open ? backupNote : note).textContent = text;
  }

  async function attempt(act, tell = tellNote) {
    if (working) {
      return;
    }

    working = true;

    try {
      await act();
    } catch (error) {
      console.error(error);

      const problem = `That did not work: ${error.message}.`;

      tell(problem);

      if (!panel.open) {
        onProblem(problem);
      }
    } finally {
      working = false;
    }
  }

  /** Keeps what is on the sheet, puts something else there, and goes back to it. */
  function replaceSheet(act) {
    return attempt(async () => {
      note.textContent = "Opening…";
      await file.makeWay();
      file.start(await act());
      note.textContent = "";
      panel.close();
      onOpen();
    });
  }

  function openKept({ id, name = UNTITLED }, { replays = false } = {}) {
    return replaceSheet(async () => {
      await openDrawing(playground, id);
      playground.forgetHistory();
      playground.keepAsDrawing();

      if (replays) {
        playground.replayLines();
      }

      return { id, name };
    });
  }

  function openExample({ id, label }, replays) {
    return replaceSheet(async () => {
      await playground.openExample(id, { replays });

      return { name: label };
    });
  }

  async function refresh() {
    const drawings = await useDrawings("readonly", (stored) => stored.getAll());

    drawings.sort((one, other) => other.savedAt - one.savedAt);
    list.replaceChildren(...drawings.map((drawing) => {
      const { id, name = UNTITLED, savedAt, preview } = drawing;
      const picture = preview ? createPicture(URL.createObjectURL(preview)) : null;
      const { card, actions } = createCard({
        name,
        detail: savedAt.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
        picture,
        onOpen: () => openKept(drawing),
        onReplay: () => openKept(drawing, { replays: true }),
      });

      picture?.addEventListener("load", () => URL.revokeObjectURL(picture.src));
      actions.append(createDeleteButton(name, () => attempt(async () => {
        await useDrawings("readwrite", (stored) => stored.delete(id));

        // What is still on the sheet is a drawing of its own again.
        if (file.id === id) {
          file.id = undefined;
          file.keptEdits = -1;
        }

        await refresh();
      })));

      return card;
    }));
    note.textContent = drawings.length > 0 ? "" : "Nothing here yet. Your drawings are kept in this browser only.";
  }

  function listExamples() {
    if (examples.children.length > 0) {
      return;
    }

    for (const { examples: group } of EXAMPLE_GROUPS) {
      for (const example of group) {
        const picture = createPicture(`assets/examples/${example.id}.jpg`);

        picture.loading = "lazy";

        const { card, actions } = createCard({
          name: example.label,
          picture,
          onOpen: () => openExample(example, false),
          onReplay: () => openExample(example, true),
        });

        if (example.sketch) {
          const code = createButton("Code", "ma-quiet", () => openCode(example.id));

          code.setAttribute("aria-label", `Code of ${example.label}`);
          actions.append(code);
        }

        examples.append(card);
      }
    }
  }

  async function show() {
    note.textContent = "";
    listExamples();

    if (!panel.open) {
      panel.showModal();
      panel.scrollTop = 0;
    }

    await attempt(refresh);
  }

  /** Saving a backup or bringing one in: one at a time, with its buttons off meanwhile. */
  async function attemptBackup(act) {
    const buttons = backup.querySelectorAll("[data-export], [data-import]");

    buttons.forEach((button) => { button.disabled = true; });
    await attempt(act, tellBackup);
    buttons.forEach((button) => { button.disabled = false; });
  }

  function saveBackup() {
    return attemptBackup(async () => {
      const download = await findDownload();

      if (!download) {
        throw new Error("this page cannot download a file");
      }

      tellBackup("Saving…");
      // What is on the sheet is yours too.
      await file.makeWay();
      await refresh();

      const stuff = { drawings: await useDrawings("readonly", (stored) => stored.getAll()), ...others.list() };
      const amounts = describeAmounts(countEach(stuff));

      if (!amounts) {
        tellBackup("There is nothing of yours to back up yet.");
        return;
      }

      const now = new Date();
      const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");

      await download(`pen-backup-${day}.pen`, await writeEverything(stuff));
      tellBackup(`Saved ${amounts}.`);
    });
  }

  function importBackup(chosen) {
    return attemptBackup(async () => {
      tellBackup("Importing…");

      const { drawings, ...rest } = await readEverything(chosen);
      const added = findNewDrawings(await useDrawings("readonly", (stored) => stored.getAll()), drawings);

      if (added.length > 0) {
        await addDrawings(added);
      }

      await refresh();

      const amounts = describeAmounts({ drawings: added.length, ...others.bringIn(rest) });

      tellBackup(amounts ? `Added ${amounts}.` : "You have all of that already.");
    });
  }

  function startNew() {
    return replaceSheet(async () => {
      playground.startNewSheet();

      return {};
    });
  }

  openButton.addEventListener("click", show);
  panel.querySelector("[data-new]").addEventListener("click", startNew);
  panel.querySelector("[data-backup]").addEventListener("click", () => {
    if (!working) {
      backupNote.textContent = "";
    }

    openDialog(backup);
  });
  backup.querySelector("[data-close]").addEventListener("click", () => backup.close());
  backup.querySelector("[data-export]").addEventListener("click", saveBackup);
  backup.querySelector("[data-import]").addEventListener("click", () => backupInput.click());
  backupInput.addEventListener("change", () => {
    const [chosen] = backupInput.files ?? [];

    backupInput.value = "";

    if (chosen) {
      importBackup(chosen);
    }
  });
  openFileButton.addEventListener("click", () => openFileInput.click());
  openFileInput.addEventListener("change", () => {
    const [chosen] = openFileInput.files ?? [];

    openFileInput.value = "";

    if (chosen) {
      openFile(chosen);
    }
  });

  async function openFile(chosen) {
    const name = chosen.name.replace(/\.\w+$/, "");
    const text = await chosen.text();

    if (!isPenSvg(text)) {
      // Some other program made it, so it goes to the plotter, which asks for pens.
      try {
        openForeignFile(name, text);
        note.textContent = "";
      } catch (error) {
        note.textContent = `Not opened: ${error.message}.`;
      }

      return;
    }

    await replaceSheet(async () => {
      const drawing = drawingFromPenSvg(text, playground.settings);

      await playground.openDrawing(drawing);
      playground.forgetHistory();
      playground.keepAsDrawing();

      return { name };
    });
  }

  return { show, startNew, replaceSheet };
}
