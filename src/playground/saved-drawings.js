/** Drawings kept in this browser, so that they survive a reload. */
import { openDialog } from "./dialogs.js";
import { drawingFromPenSvg } from "./svg-import.js";

const DATABASE = "pen-playground";
const DRAWINGS = "drawings";
const PREVIEW_WIDTH = 480;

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

export async function keepDrawing(drawing, preview) {
  // A drawing kept by the SVG renderer has no simulated ink, only the performance it can be drawn from again.
  const ink = drawing.ink ? await changeValues(drawing.ink, squeeze) : null;

  await useDrawings("readwrite", (drawings) => drawings.add({ savedAt: new Date(), preview, drawing: { ...drawing, ink } }));
}

async function openDrawing(playground, id) {
  const { drawing } = await useDrawings("readonly", (drawings) => drawings.get(id));

  await playground.openDrawing({ ...drawing, ink: drawing.ink ? await changeValues(drawing.ink, unsqueeze) : null });
}

function createCard({ id, savedAt, preview }, { onOpen, onDelete }) {
  const card = document.createElement("li");
  const openButton = document.createElement("button");
  const when = document.createElement("span");
  const actions = document.createElement("div");
  const deleteButton = document.createElement("button");

  card.className = "ma-card";
  actions.className = "ma-row-actions";
  when.className = "ma-meta-line";
  when.textContent = savedAt.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  openButton.type = "button";
  openButton.className = "saved-drawing";
  openButton.append(when);

  if (preview) {
    const picture = document.createElement("img");

    picture.src = URL.createObjectURL(preview);
    picture.alt = "";
    picture.addEventListener("load", () => URL.revokeObjectURL(picture.src));
    openButton.prepend(picture);
  }

  openButton.addEventListener("click", () => onOpen(id));
  deleteButton.type = "button";
  deleteButton.textContent = "Delete";

  deleteButton.addEventListener("click", () => {
    if (deleteButton.dataset.sure) {
      onDelete(id);
      return;
    }

    deleteButton.dataset.sure = "true";
    deleteButton.textContent = "Delete for good?";
  });
  deleteButton.addEventListener("blur", () => {
    delete deleteButton.dataset.sure;
    deleteButton.textContent = "Delete";
  });

  actions.append(deleteButton);
  card.append(openButton, actions);

  return card;
}

export function connectSavedDrawings(playground, { openButton, panel, onOpen }) {
  const list = panel.querySelector("ul");
  const note = panel.querySelector("p");
  const openFileButton = panel.querySelector("#open-svg");
  const openFileInput = panel.querySelector("#open-svg-file");

  async function refresh() {
    const drawings = await useDrawings("readonly", (stored) => stored.getAll());
    const actions = {
      onOpen: (id) => attempt(async () => {
        await openDrawing(playground, id);
        panel.close();
        onOpen();
      }),
      onDelete: (id) => attempt(async () => {
        await useDrawings("readwrite", (stored) => stored.delete(id));
        await refresh();
      }),
    };

    list.replaceChildren(...drawings.reverse().map((drawing) => createCard(drawing, actions)));
    note.textContent = drawings.length > 0 ? "Opening one replaces what is on the sheet. They are kept in this browser only." : "Nothing saved yet.";
  }

  async function attempt(act) {
    try {
      await act();
    } catch (error) {
      console.error(error);
      note.textContent = `That did not work: ${error.message}`;
    }
  }

  openButton.addEventListener("click", () => {
    list.replaceChildren();
    note.textContent = "";
    openDialog(panel);
    attempt(refresh);
  });

  openFileButton?.addEventListener("click", () => {
    openFileInput?.click();
  });

  openFileInput?.addEventListener("change", async () => {
    const file = openFileInput.files?.[0];
    openFileInput.value = "";

    if (!file) {
      return;
    }

    await attempt(async () => {
      note.textContent = "Opening…";
      await playground.openDrawing(drawingFromPenSvg(await file.text(), playground.settings));
      panel.close();
      onOpen();
    });
  });
}
