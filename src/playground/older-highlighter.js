/**
 * The highlighter used to be a switch, `highlight`, on top of another pen. It went over the words of a text, and it made your own lines
 * highlighter lines. Now it is a pen like the others, and `highlightWords` goes over the words. This keeps what was made before as it was.
 */
import { HIGHLIGHTER_HAND, PEN_PRESETS } from "../presets/pen-presets.js";
import { HIGHLIGHTER_TIP, nameNib } from "../simulation/felt-nib.js";
import { keepPen } from "./kept-pen.js";

function findWritingPen(name) {
  return PEN_PRESETS.find((preset) => preset.name === name).values;
}

/** What these names in a link stood for: a pen that wrote, with a highlighter to go over it. */
export const OLDER_HIGHLIGHTER_PENS = {
  "highlighter-yellow": { values: { ...findWritingPen("Rollerball, black"), soaking: 1, dryingTime: 3.5 } },
  "highlighter-pink": { values: { ...findWritingPen("Rollerball, blue"), soaking: 1, dryingTime: 3.5, highlightColor: "#ff9ccb" } },
};

export function updateOlderSettings({ highlight, ...settings }) {
  if (!highlight) {
    return settings;
  }

  if (settings.content !== "freehand") {
    return { ...settings, highlightWords: true };
  }

  return { ...settings, ...HIGHLIGHTER_HAND, ...HIGHLIGHTER_TIP, pen: "highlighter" };
}

export function updateOlderDrawing(drawing) {
  return nameNibs(updateOlderSwitch(drawing));
}

/** Every pen of a drawing from before nibs had these settings for their shape. */
function nameNibs(drawing) {
  const named = new Map();

  // Lines from the same pen go on sharing one tool.
  function nameTool(tool) {
    if (!named.has(tool)) {
      named.set(tool, nameNib(tool));
    }

    return named.get(tool);
  }

  function nameTools(performance) {
    const tools = performance?.tools?.map((entry) => ({ ...entry, tool: nameTool(entry.tool) }));

    return tools?.some(({ tool }, index) => tool !== performance.tools[index].tool) ? { ...performance, tools } : performance;
  }

  return {
    ...drawing,
    settings: nameNib(drawing.settings),
    tool: nameTool(drawing.tool),
    lastTool: nameTool(drawing.lastTool),
    drawnLines: drawing.drawnLines?.map((line) => ({ ...line, tool: nameTool(line.tool) })),
    basis: nameTools(drawing.basis),
    performance: nameTools(drawing.performance),
  };
}

function updateOlderSwitch(drawing) {
  const { drawnLines, lastTool, highlightedLast } = drawing;

  if (drawing.settings.highlight === undefined) {
    return drawing;
  }

  const settings = updateOlderSettings(drawing.settings);
  const changedTools = new Map();

  // Lines from the same pen share one tool, because a new one means that the pen was swapped.
  function updateTool(tool, highlighted) {
    const pen = highlighted ? "highlighter" : (tool ?? drawing.settings).pen;

    if ((tool ?? settings).pen === pen) {
      return tool;
    }

    const changed = changedTools.get(tool) ?? { ...(tool ?? keepPen(drawing.settings)), pen };

    changedTools.set(tool, changed);

    return changed;
  }

  return {
    ...drawing,
    settings,
    drawnLines: drawnLines.map(({ highlighter, ...line }) => ({ ...line, tool: updateTool(line.tool, highlighter) })),
    lastTool: highlightedLast ? lastTool : updateTool(lastTool, false),
  };
}
