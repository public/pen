/** Click a paper(…) or a light(…) in a sketch to change what it says, there or in a window with all its settings. */
import { findPaperName, PAPER_SIZES } from "../plotter/plot.js";
import { PAPER_PRESETS } from "../presets/paper-presets.js";
import { CONTROL_GROUPS } from "./control-groups.js";
import { createSettingRow } from "./control-panel.js";
import { loadCustomPapers } from "./custom-papers.js";
import { drawPaperPresetPreview } from "./paper-preset-preview.js";
import { findCallAt, readLookOptions, rewriteLook } from "./pen-calls.js";
import { showTooltipAt } from "./pen-tooltip.js";
import { dressLook, dressPen, LIGHT_KEYS, PAPER_KEYS } from "./plot-pens.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { describeComputed } from "./setup-editor.js";

const MAIN_LIGHT = ["lightAzimuth", "lightElevation", "brightness", "warmth"];
/** A slider that is dragged changes the code only when it rests, or undoing it would take many steps. */
const WRITING_PAUSE_MS = 200;

const PARTS = {
  paper: { title: "Paper", keys: PAPER_KEYS, controls: CONTROL_GROUPS.find(({ paper }) => paper).controls.filter(({ key }) => PAPER_KEYS.includes(key)) },
  light: { title: "Light", keys: LIGHT_KEYS, controls: CONTROL_GROUPS.find(({ light }) => light).controls },
};

function createPaperPicture(values) {
  const picture = document.createElement("i");

  picture.className = "tool-sample";
  picture.style.backgroundColor = values.paperColor;
  picture.style.backgroundImage = `url("${drawPaperPresetPreview(values).dataUrl}")`;

  return picture;
}

/** What has to be said to get this paper. `said` are the settings that the code gives already. */
export function likePaper(values, said = []) {
  const wanted = { ...DEFAULT_SETTINGS, ...values };
  const needed = PAPER_KEYS.filter((key) => wanted[key] !== DEFAULT_SETTINGS[key] || said.includes(key));

  // The usual paper has to say something too, or it would be the paper of the page.
  return Object.fromEntries((needed.length > 0 ? needed : ["paperColor"]).map((key) => [key, wanted[key]]));
}

/** `readRun` gives the last run: its size, what it `said` about paper and light, and its `dressed` pens. */
function connectLook(editor, word, { element, setup, readRun, show }) {
  const part = PARTS[word];
  let start = -1;

  function hide() {
    if (element.matches(":popover-open")) {
      element.hidePopover();
    }
  }

  function write(wanted) {
    const edit = rewriteLook(editor.value, word, start, wanted);

    if (edit) {
      editor.replace(edit.start, edit.end, edit.text);
    }
  }

  function openAll() {
    const call = findCallAt(editor.value, word, start);

    hide();

    if (!call) {
      return;
    }

    const { said, dressed } = readRun();
    const given = part.keys.filter((key) => key in said);
    const isPageLook = given.length === 0 ? `Until you change something here, the sketch has the ${word} of the page.` : "";

    setup.open({
      title: part.title,
      note: [isPageLook, describeComputed(readLookOptions(call.text).options)].filter(Boolean).join(" "),
      kinds: null,
      groups: [{ title: "", controls: part.controls }],
      hasSetting: () => true,
      dress: (changes) => ({ pen: dressed[0] ?? dressPen({ pen: "fountain-pen" }), look: dressLook({ ...said, ...changes }, { [word]: true }) }),
      listPresets: () => (word === "paper" ? [...PAPER_PRESETS, ...loadCustomPapers()] : []).map(({ name, values }) => ({
        name,
        picture: createPaperPicture({ ...DEFAULT_SETTINGS, ...values }),
        use: () => likePaper(values, given),
      })),
      onDone(values) {
        write({ values });
        editor.field.focus();
      },
    });
  }

  element.querySelector("[data-all]").addEventListener("click", openAll);
  editor.field.addEventListener("click", ({ clientX, clientY }) => {
    const { selectionStart, selectionEnd } = editor.field;
    const call = selectionStart === selectionEnd ? findCallAt(editor.value, word, selectionStart) : null;

    if (call) {
      start = call.start;
      show();
      showTooltipAt(element, clientX, clientY);
    }
  });
  editor.field.addEventListener("keydown", ({ key }) => key !== "Escape" && hide());

  return {
    hide,
    write,
    refresh() {
      if (element.matches(":popover-open")) {
        show();
      }
    },
  };
}

export function connectPaperTooltip(editor, { element, setup, readRun }) {
  const [size, turn, width, height] = ["size", "turn", "width", "height"].map((name) => element.querySelector(`[data-${name}]`));
  const tooltip = connectLook(editor, "paper", { element, setup, readRun, show });

  size.append(...Object.keys(PAPER_SIZES).map((name) => new Option(name, name)), new Option("Your own size", ""));

  function show() {
    const paper = readRun();
    const name = findPaperName(paper);

    size.value = name ?? "";
    turn.value = paper.width < paper.height ? "portrait" : "";
    turn.closest("label").hidden = !name;

    for (const [field, value] of [[width, paper.width], [height, paper.height]]) {
      if (document.activeElement !== field) {
        field.value = Number(value.toFixed(1));
      }
    }
  }

  function writeSize() {
    if (size.value) {
      tooltip.write({ size: { name: size.value, isUpright: turn.value === "portrait" } });
    } else {
      width.focus();
    }
  }

  function writeOwnSize() {
    if (width.value && height.value && width.checkValidity() && height.checkValidity()) {
      tooltip.write({ size: { width: Number(width.value), height: Number(height.value) } });
    }
  }

  size.addEventListener("change", writeSize);
  turn.addEventListener("change", writeSize);
  width.addEventListener("change", writeOwnSize);
  height.addEventListener("change", writeOwnSize);

  return tooltip;
}

export function connectLightTooltip(editor, { element, setup, readRun }) {
  const settings = {};
  const rows = PARTS.light.controls.filter(({ key }) => MAIN_LIGHT.includes(key)).map((control) => createSettingRow(control, settings, change, "sketch-light-"));
  const tooltip = connectLook(editor, "light", { element, setup, readRun, show });
  let waiting = {};
  let timer = 0;

  element.querySelector("[data-rows]").append(...rows.map(({ row }) => row));

  function show() {
    const { said, look, dressed } = readRun();

    // What is being dragged is newer than the last run.
    Object.assign(settings, DEFAULT_SETTINGS, dressed[0], look, dressLook(said, { light: true }), waiting);
    rows.forEach(({ refresh }) => refresh());
  }

  function change(key, value) {
    settings[key] = value;
    waiting[key] = value;
    rows.forEach(({ refresh }) => refresh());
    clearTimeout(timer);
    timer = setTimeout(write, WRITING_PAUSE_MS);
  }

  function write() {
    const values = waiting;

    clearTimeout(timer);
    waiting = {};

    if (Object.keys(values).length > 0) {
      tooltip.write({ values });
    }
  }

  // Before another call or another sketch is opened.
  element.addEventListener("beforetoggle", ({ newState }) => newState === "closed" && write());

  return tooltip;
}
