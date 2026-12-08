/** Drawings kept in this browser, so that they survive a reload. */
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

function drawPreview(canvas) {
  const preview = document.createElement("canvas");

  preview.width = PREVIEW_WIDTH;
  preview.height = Math.round((PREVIEW_WIDTH * canvas.height) / canvas.width);

  const context = preview.getContext("2d");

  context.imageSmoothingQuality = "high";
  context.drawImage(canvas, 0, 0, preview.width, preview.height);

  return new Promise((resolve) => preview.toBlob(resolve, "image/webp", 0.85));
}

async function saveDrawing(playground) {
  playground.draw();

  // Both are taken before anything waits, so that they show the same moment.
  const preparingPreview = drawPreview(playground.canvas);
  const drawing = structuredClone(playground.takeDrawing());
  const [preview, ink] = await Promise.all([preparingPreview, changeValues(drawing.ink, squeeze)]);

  await useDrawings("readwrite", (drawings) => drawings.add({ savedAt: new Date(), preview, drawing: { ...drawing, ink } }));
}

async function openDrawing(playground, id) {
  const { drawing } = await useDrawings("readonly", (drawings) => drawings.get(id));

  playground.openDrawing({ ...drawing, ink: await changeValues(drawing.ink, unsqueeze) });
}

function createCard({ id, savedAt, preview }, { onOpen, onDelete }) {
  const card = document.createElement("li");
  const openButton = document.createElement("button");
  const picture = document.createElement("img");
  const when = document.createElement("span");
  const deleteButton = document.createElement("button");

  picture.src = URL.createObjectURL(preview);
  picture.alt = "";
  picture.addEventListener("load", () => URL.revokeObjectURL(picture.src));
  when.textContent = savedAt.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  openButton.type = "button";
  openButton.className = "saved-drawing";
  openButton.append(picture, when);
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

  card.append(openButton, deleteButton);

  return card;
}

export function connectSavedDrawings(playground, { saveButton, openButton, panel, onOpen }) {
  const list = panel.querySelector("ul");
  const note = panel.querySelector("p");

  async function refresh() {
    const drawings = await useDrawings("readonly", (stored) => stored.getAll());
    const actions = {
      onOpen: (id) => attempt(async () => {
        await openDrawing(playground, id);
        panel.hidePopover();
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

  saveButton.addEventListener("click", async () => {
    saveButton.disabled = true;

    try {
      await saveDrawing(playground);
      saveButton.textContent = "Saved";
    } catch (error) {
      console.error(error);
      saveButton.textContent = "Not saved";
      saveButton.title = error.message;
    }

    saveButton.disabled = false;
    setTimeout(() => (saveButton.textContent = "Save"), 1600);
  });

  openButton.addEventListener("click", () => {
    list.replaceChildren();
    note.textContent = "";
    panel.showPopover();
    attempt(refresh);
  });
}
