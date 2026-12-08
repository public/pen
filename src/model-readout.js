import { FILM_STATES, OVERLAY_GROUPS, SCALE_COLORS, readScale } from "./model-overlay.js";

const READ_EVERY_MS = 100;

function writeNumber(value, unit, digits) {
  return `${value.toFixed(digits)}${unit === "" || unit.startsWith("%") ? unit : ` ${unit}`}`;
}

function writeDirection({ x, y }) {
  const speed = Math.hypot(x, y);
  const arrows = ["→", "↗", "↑", "↖", "←", "↙", "↓", "↘"];
  const arrow = arrows[(Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8];

  return speed < 0.0005 ? "still" : `${arrow} ${speed.toFixed(3)} mm/s`;
}

/** What is listed for the cell under the pointer. The rows named after a view stand out while that view is shown. */
const ROWS = [
  { label: "Place", write: (cell) => `${cell.point.x.toFixed(2)}, ${cell.point.y.toFixed(2)} mm` },
  { label: "Cell", write: (cell) => `${cell.cell.x}, ${cell.cell.y}` },
  { label: "Sheet UV", view: "sheet-uv", write: (cell) => `${cell.uv.x.toFixed(3)}, ${cell.uv.y.toFixed(3)}` },
  { label: "Wet ink", view: "film", write: (cell) => writeNumber(cell.film, "µm", 1) },
  { label: "Damp inside", view: "soaked", write: (cell) => writeNumber(cell.soaked, "%", 0) },
  { label: "Film", view: "state", write: (cell) => cell.state ?? "–" },
  { label: "Dye afloat", view: "floating-dye", write: (cell) => writeNumber(cell.floatingDye, "", 2) },
  { label: "Dye loose", view: "soaked-dye", write: (cell) => writeNumber(cell.soakedDye, "", 2) },
  { label: "Dye settled", view: "fixed-dye", write: (cell) => writeNumber(cell.fixedDye, "", 2) },
  { label: "Paper bump", view: "height", write: (cell) => writeNumber(cell.height, "", 2) },
  { label: "Openness", view: "openness", write: (cell) => writeNumber(cell.openness, "", 2) },
  { label: "Passes when", view: "resistance", write: (cell) => writeNumber(cell.resistance, "% damp", 0) },
  { label: "Dent", view: "dents", write: (cell) => writeNumber(cell.dent, "%", 0) },
];

function addElement(parent, tag, text = "") {
  const element = document.createElement(tag);

  element.textContent = text;
  parent.append(element);

  return element;
}

/** Fills the picker, and shows the scale and the numbers under the pointer while the overlay is on. */
export function connectModelReadout({ select, card, canvas, overlay, onChange }) {
  const legend = card.querySelector("[data-legend]");
  const list = card.querySelector("dl");
  const hint = card.querySelector("[data-hint]");
  const strength = card.querySelector("input");
  let pointer = null;
  let askedAt = 0;

  for (const { label, views } of OVERLAY_GROUPS) {
    const group = document.createElement("optgroup");
    group.label = label;

    for (const view of views) {
      group.append(new Option(view.label, view.id));
    }

    select.append(group);
  }

  const flow = addRow("Moving");
  const rows = ROWS.map((row) => ({ ...row, ...addRow(row.label) }));

  function addRow(label) {
    const line = addElement(list, "div");

    addElement(line, "dt", label);

    return { line, value: addElement(line, "dd") };
  }

  function showLegend(view) {
    legend.replaceChildren();

    if (view.kind === "state") {
      for (const { name, color } of FILM_STATES) {
        const entry = addElement(legend, "span", name);
        const swatch = document.createElement("i");

        swatch.style.background = color;
        entry.prepend(swatch);
      }
    } else if (view.kind === "position") {
      addElement(legend, "p", "Darker to the left, bluer at the bottom");
    } else {
      const bar = addElement(legend, "b");

      bar.style.background = `linear-gradient(to right, ${SCALE_COLORS.join(", ")})`;

      for (const share of [0, 0.5, 1]) {
        const amount = Number(readScale(view, share).toPrecision(3));

        addElement(legend, "span", share === 1 ? `${amount}+ ${view.unit}` : String(amount));
      }
    }
  }

  function showNumbers(cell) {
    const view = overlay.view;

    hint.hidden = cell !== null;
    list.hidden = cell === null;

    if (!cell) {
      return;
    }

    flow.line.hidden = view.kind !== "flow";
    flow.line.classList.add("shown");

    // Numbers asked for before another view was picked are not a flow.
    if (view.kind === "flow" && cell.view === view) {
      flow.value.textContent = cell.measured ? writeDirection(cell.measured) : "–";
    }

    for (const row of rows) {
      row.line.classList.toggle("shown", row.view === view.id);
      row.value.textContent = row.write(cell);
    }
  }

  select.addEventListener("change", () => {
    overlay.choose(select.value);
    card.hidden = !overlay.view;

    if (overlay.view) {
      showLegend(overlay.view);
      showNumbers(null);
    }

    onChange();
  });

  function showStrength() {
    strength.style.setProperty("--filled", `${strength.value}%`);
  }

  strength.value = overlay.strength * 100;
  strength.addEventListener("input", () => {
    overlay.strength = strength.value / 100;
    showStrength();
    onChange();
  });
  showStrength();

  // Kept in window pixels, as the sheet can move under a pointer that stands still.
  canvas.addEventListener("pointermove", (event) => {
    pointer = { clientX: event.clientX, clientY: event.clientY };
  });
  canvas.addEventListener("pointerleave", () => {
    pointer = null;
  });

  /** Call on every frame. `findPoint` turns the pointer into a place on the sheet. */
  function update(now, simulation, findPoint) {
    if (!overlay.view) {
      return;
    }

    const cell = overlay.collect();

    if (!pointer) {
      showNumbers(null);
    } else if (cell) {
      showNumbers(cell);
    }

    if (pointer && now - askedAt > READ_EVERY_MS) {
      overlay.ask(simulation, findPoint(pointer));
      askedAt = now;
    }
  }

  return { update };
}
