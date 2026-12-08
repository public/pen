export const CONTROL_GROUPS = [
  {
    title: "Nib",
    open: true,
    controls: [
      { key: "pen", label: "Pen", type: "choice", options: [["fountain-pen", "Fountain pen"], ["rollerball", "Liquid rollerball"], ["gel", "Gel pen"]], hint: "Fountain pen lines change with pressure, angle and speed. A rollerball draws an even line with thin ink. Gel ink is thick and mostly stays where it is put" },
      { key: "nibWidth", label: "Width", min: 0.15, max: 3, step: 0.05, unit: "mm", hint: "How wide a line the pen draws at medium pressure" },
      { key: "stub", label: "Stub", min: 0, max: 1, step: 0.01, hint: "Fountain pen only. Flattens a round nib into a broad edge, so lines are wide in one direction and thin in the other" },
      { key: "nibAngle", label: "Edge angle", min: -90, max: 90, step: 1, unit: "°", hint: "Fountain pen only. Which way a flattened nib is turned, and so which strokes come out thin. Needs some stub" },
      { key: "flex", label: "Flex", min: 0, max: 1.5, step: 0.01, hint: "Fountain pen only. How far the tines spread under pressure, so pressing harder draws a wider line" },
      { key: "flow", label: "Ink flow", min: 0, max: 1, step: 0.01, hint: "At zero the pen is dry and only dents the paper" },
      { key: "feedSpeed", label: "Feed speed", min: 0.5, max: 10, step: 0.1, hint: "A slow feed leaves pale ink where the pen is fast and dark ink where it slows" },
      { key: "pressureFlow", label: "Ink from pressure", min: 0, max: 1.5, step: 0.01, hint: "How much more ink flows when the pen is pressed" },
      { key: "skipping", label: "Skipping", min: 0, max: 1, step: 0.01, hint: "Misses hollows in rough paper when light or fast" },
    ],
  },
  {
    title: "Ink",
    open: true,
    controls: [
      { key: "inkColor", label: "Colour", type: "color", hint: "The colour a normal line dries to. Thin ink is paler and pooled ink is darker" },
      { key: "strength", label: "Strength", min: 0.2, max: 2.5, step: 0.01, hint: "How much dye is in the ink. Low is watery and pale, high is dark and hides its shading" },
      { key: "opacity", label: "Opacity", min: 0, max: 1, step: 0.01, hint: "Gel pen only. How well the ink hides what is under it, so it also shows on dark paper" },
      { key: "deepening", label: "Colour change", min: 0, max: 2, step: 0.01, hint: "Thin ink stays vivid and thick ink turns deeper. 0 is a single dye, 1 is like most real inks" },
      { key: "thickColor", label: "Thick ink leans to", type: "color", hint: "Needs some colour change. Grey for no lean. Many blues lean to red" },
      { key: "dryingTime", label: "Drying time", min: 1, max: 40, step: 0.5, unit: "s", hint: "How long wet ink takes to dry. Slow ink stays shiny for longer and has more time to spread" },
      { key: "recedingAngle", label: "Draws back", min: 0, max: 12, step: 0.5, unit: "°", hint: "Drying ink lets go where it is thinnest and gathers further along, which leaves pale patches with sharp borders" },
      { key: "edgeDarkening", label: "Extra dark edges", min: 0, max: 1, step: 0.01, hint: "At 0 ink still dries with a thin dark rim, strongest on paper that soaks up little" },
      { key: "dyeSplit", label: "Dye separation", min: 0, max: 1, step: 0.01, hint: "Lets one dye travel further than another as ink spreads" },
      { key: "sheen", label: "Sheen", min: 0, max: 1, step: 0.01, hint: "A metallic shine where a lot of ink has dried on the surface. Raise the ink flow to see more of it" },
      { key: "sheenColor", label: "Sheen colour", type: "color", hint: "The colour of that metallic shine. Needs some sheen" },
      { key: "shimmer", label: "Shimmer", min: 0, max: 1, step: 0.01, hint: "Tiny gold flakes in the ink that glint as the light moves. Zoom in to see them best" },
    ],
  },
  {
    title: "Highlighter",
    open: true,
    controls: [
      { key: "highlight", label: "Use highlighter", type: "toggle", hint: "Goes over some words with a highlighter once the writing is done. Also makes your own lines highlighter lines" },
      { key: "highlightColor", label: "Colour", type: "color", hint: "The colour of the highlighter ink" },
      { key: "highlightWidth", label: "Tip width", min: 1, max: 10, step: 0.1, unit: "mm", hint: "How wide a stripe the highlighter draws. Switching to a web page lowers it to 3 mm if it is wider" },
      { key: "fluorescence", label: "Fluorescence", min: 0, max: 1, step: 0.01, hint: "Turns absorbed blue and ultraviolet light into a glow" },
      { key: "smearing", label: "Smearing", min: 0, max: 1, step: 0.01, hint: "How easily the wet tip lifts dried fountain pen and rollerball ink" },
    ],
  },
  {
    title: "Paper",
    open: true,
    controls: [
      { key: "surface", label: "Draw on", type: "choice", options: [["paper", "Paper"], ["web", "A web page"]], hint: "Paper, or a web page with the ink drawn over its text. A web page keeps its own colour" },
      { key: "paperColor", label: "Colour", type: "color", hint: "The colour of the sheet. Has no effect on a web page" },
      {
        key: "ruling",
        label: "Ruling",
        type: "choice",
        options: [["none", "Plain"], ["lines", "Lines"], ["dots", "Dots"], ["grid", "Grid"]],
        hint: "Lines, dots or a grid printed on the sheet",
      },
      { key: "paperWeight", label: "Weight", min: 40, max: 300, step: 1, unit: "g/m²", hint: "Heavier paper is thicker: grooves can go deeper and less light comes through. Copy paper is 80" },
      { key: "absorbency", label: "Absorbency", min: 0, max: 1, step: 0.01, hint: "How fast ink soaks in. Low keeps it on the surface, where it pools and shines. High soaks it up quickly and looks flatter" },
      { key: "feathering", label: "Feathering", min: 0, max: 1, step: 0.01, hint: "How far ink spreads sideways through the paper. High gives wide, blurry lines, as on cheap paper" },
      { key: "wicking", label: "Ragged edges", min: 0, max: 0.15, step: 0.005, unit: "mm", hint: "How far ink runs out along the fibres at its edge. About 0.04 on smooth paper and 0.11 on copy paper" },
      { key: "whiskers", label: "Whiskers", min: 0, max: 0.8, step: 0.01, unit: "mm", hint: "How far ink creeps along single fibres. About 0.2 on cheap office paper and 0.5 on absorbent washi" },
      { key: "tooth", label: "Roughness", min: 0, max: 1, step: 0.01, hint: "How bumpy the paper is. Rough paper looks grainier in low light and makes the pen skip more" },
      { key: "toothSize", label: "Grain size", min: 0.12, max: 1.2, step: 0.01, unit: "mm", hint: "How large the bumps are. Small is like office paper, large like art paper. Needs some roughness" },
      { key: "pressing", label: "Pressed smooth", min: 0, max: 1, step: 0.01, hint: "Rollers flatten the smallest bumps most. 0 is copy paper, 1 is Rhodia" },
      { key: "mottle", label: "Uneven tone", min: 0, max: 3, step: 0.05, unit: "%", hint: "Soft patches from pulp lying unevenly. About 0.5 on fine notebook paper and 1.1 on copy paper" },
      { key: "fibreLength", label: "Fibre length", min: 0.4, max: 8, step: 0.05, unit: "mm", hint: "About 0.8 for eucalyptus, 2 for pine and 3 to 20 for the bark fibres in washi" },
      { key: "fibreWidth", label: "Fibre width", min: 15, max: 45, step: 1, unit: "µm", hint: "How thick each paper fibre is. Zoom in to see them" },
      { key: "fibreAlignment", label: "Fibres lined up", min: 0, max: 1, step: 0.01, hint: "Paper machines lay more fibres along the way they run" },
      { key: "fibres", label: "Visible fibres", min: 0, max: 1, step: 0.01, hint: "How clearly single fibres stand out on the surface. Ink also soaks in less evenly" },
      { key: "strands", label: "Long strands", min: 0, max: 1.5, step: 0.05, unit: "per cm²", hint: "Pale loose strands, as in washi. Ink runs along them" },
      { key: "gloss", label: "Gloss", min: 0, max: 1, step: 0.01, hint: "From uncoated to coated paper. Raise the light to see the reflection" },
      { key: "softness", label: "Softness", min: 0, max: 1, step: 0.01, hint: "How easily the pen presses a groove into the sheet" },
      { key: "laid", label: "Laid lines", min: 0, max: 1, step: 0.01, hint: "Fine parallel ridges, as in traditional laid paper. Clearest in low light or with light behind the paper" },
      { key: "scatter", label: "Light spread", min: 0, max: 0.5, step: 0.005, unit: "mm", hint: "How far light travels inside the sheet on average. Softens ink edges, grain and grooves" },
    ],
  },
  {
    title: "Hand",
    open: true,
    controls: [
      { key: "letters", label: "Letters", type: "choice", options: [["own", "Built in"], ["sam", "Learned 1"], ["6djta", "Learned 2"], ["26h2y", "Learned 3"], ["p8m7r", "Learned 4"], ["v9xbz", "Learned 5"], ["j323n", "Learned 6"]], hint: "Built-in letters are put together one by one. Learned hands copy how real people write whole words, and use built-in letters for accents and symbols" },
      { key: "pace", label: "Pace", min: 0.3, max: 3, step: 0.01, unit: "×", hint: "How fast the hand moves. Faster strokes leave less ink if the feed is slow" },
      { key: "fluency", label: "Fluency", min: 0, max: 0.65, step: 0.01, hint: "How much each stroke overlaps the next. Low stops between strokes, high flows through them" },
      { key: "cornerCutting", label: "Corner rounding", min: 0, max: 40, step: 1, unit: "ms", hint: "How much quick turns are rounded off. At 0 corners stay sharp" },
      { key: "variation", label: "Variation", min: 0, max: 2.5, step: 0.01, hint: "How much letters differ in size, tilt, position and timing. At 0 the writing is as even as a font" },
      { key: "looseness", label: "Looseness", min: 0, max: 1.5, step: 0.01, hint: "Follows a curve exactly at zero. Higher aims at it by eye, so bends flatten and circles do not quite close" },
      { key: "tremor", label: "Tremor", min: 0, max: 0.3, step: 0.005, unit: "mm", hint: "A small shake in the hand. High looks nervous or cold" },
      { key: "pressure", label: "Pressure", min: 0.1, max: 0.95, step: 0.01, hint: "How hard the pen presses. More leaves deeper grooves and more ink, and a wider line if the nib flexes" },
      { key: "pressureVariation", label: "Pressure changes", min: 0, max: 1, step: 0.01, hint: "How much the pressure rises and falls while drawing. At 0 it stays even" },
      { key: "downstrokes", label: "Press on downstrokes", min: 0, max: 1.5, step: 0.01, hint: "Presses lighter at the tops of letters and heavier at the bottoms. Some hands do this, others press evenly. Needs some pressure changes" },
      { key: "hesitation", label: "Hesitation", min: 0, max: 3, step: 0.01, hint: "How long the pen rests as it lands and lifts, and between words. Resting leaves small pools of ink" },
      { key: "slant", label: "Slant", min: -20, max: 35, step: 1, unit: "°", hint: "How far letters lean. Above 0 leans right, below 0 leans left" },
      { key: "letterSize", label: "Letter size", min: 1.5, max: 14, step: 0.1, unit: "mm", hint: "The height of small letters such as x. Long text is shrunk to fit the sheet" },
      { key: "lineSpacing", label: "Line spacing", min: 2.2, max: 5, step: 0.05, hint: "The distance between lines of writing, as a multiple of the letter size" },
      { key: "joined", label: "Joined up", type: "toggle", hint: "Built-in letters only. Joins the letters of a word. Off lifts the pen between letters" },
    ],
  },
  {
    title: "Hand, when drawing",
    open: true,
    controls: [
      { key: "drawingLooseness", label: "Looseness", min: 0, max: 1.5, step: 0.01, hint: "Follows a curve exactly at zero. Higher aims at it by eye, so bends flatten and circles do not quite close" },
      { key: "drawingFluency", label: "Fluency", min: 0, max: 0.65, step: 0.01, hint: "How much each stroke overlaps the next. Higher keeps a steadier speed" },
      { key: "drawingLift", label: "Lift while moving", min: 0, max: 1, step: 0.01, hint: "At 0 the pen slows to a stop before it lifts. Higher lifts it while it is still moving" },
      { key: "drawingBuildUp", label: "Press in gradually", min: 0, max: 1, step: 0.01, hint: "Lines start light and get firmer. At 0 the pen presses fully as soon as it lands" },
      { key: "drawingDownstrokes", label: "Press on downstrokes", min: 0, max: 1.5, step: 0.01, hint: "Presses harder going down than going up, as in copperplate. Needs some pressure changes" },
    ],
  },
  {
    title: "Light",
    open: false,
    controls: [
      { key: "lightAzimuth", label: "Direction", min: 0, max: 360, step: 1, unit: "°", hint: "Where the light comes from: 0 is the right, 90 the top, 180 the left and 270 the bottom" },
      { key: "lightElevation", label: "Height", min: 12, max: 88, step: 1, unit: "°", hint: "How high the light is. Low light shows grooves and paper grain, 88 is almost straight above" },
      { key: "lightSize", label: "Light size", min: 0.03, max: 1, step: 0.01, hint: "A small light gives sharp shadows and highlights, a large one gives soft ones" },
      { key: "room", label: "Reflected room", type: "choice", options: [["plain", "Plain"], ["window", "Window"], ["lamp", "Round lamp"], ["studio", "Studio photo"]], hint: "What wet ink and glossy paper reflect" },
      { key: "brightness", label: "Brightness", min: 0, max: 1.6, step: 0.01, hint: "How strong the main light is" },
      { key: "warmth", label: "Warmth", min: 0, max: 1, step: 0.01, hint: "From white light at 0 to yellowish light, like a lamp" },
      { key: "fill", label: "Room light", min: 0.05, max: 1.4, step: 0.01, hint: "Soft light from all around. More of it fills in shadows and flattens the paper's texture" },
      { key: "backlight", label: "Light behind paper", min: 0, max: 1, step: 0.01, hint: "Light shining through the sheet from behind, as when you hold it up to a window" },
    ],
  },
];

/** A setting's value as shown to people. */
export function formatValue(control, value) {
  const decimals = control.step >= 1 ? 0 : control.step >= 0.1 ? 1 : control.step >= 0.01 ? 2 : 3;
  const number = value.toFixed(decimals);

  return control.unit ? `${number}${control.unit === "°" || control.unit === "×" ? "" : " "}${control.unit}` : number;
}

export const DEFAULT_SETTINGS = {
  pen: "fountain-pen",
  nibWidth: 0.6,
  stub: 0,
  nibAngle: 40,
  flex: 0.5,
  flow: 0.2,
  feedSpeed: 8,
  pressureFlow: 1,
  layering: 0.15,
  skipping: 0.2,

  inkColor: "#1d429c",
  strength: 0.95,
  opacity: 0,
  deepening: 0,
  thickColor: "#957971",
  dryingTime: 7,
  viscosity: 3.8,
  surfaceTension: 63,
  // In mm² per second, as for small molecules in water. Much faster, and dye spreads back from the rim as quickly as it arrives.
  dyeDiffusion: 0.0004,
  recedingAngle: 10,
  stain: 0.4,
  edgeDarkening: 0,
  dyeSplit: 0.3,
  sheen: 0.25,
  sheenColor: "#c8324e",
  shimmer: 0,

  highlight: false,
  highlightColor: "#f3f768",
  highlightWidth: 5,
  fluorescence: 0.8,
  smearing: 0.5,

  surface: "paper",
  paperColor: "#f5f0e3",
  ruling: "none",
  absorbency: 0.17,
  feathering: 0.07,
  whiskers: 0,
  wicking: 0.08,
  tooth: 0.5,
  toothSize: 0.12,
  paperWeight: 80,
  pressing: 0.5,
  mottle: 0.8,
  fibreLength: 1,
  strands: 0,
  fibreWidth: 24,
  fibreAlignment: 0.3,
  fibres: 0.3,
  laid: 0,
  gloss: 0,
  softness: 0.35,
  // A simulated office sheet sends light back out 0.039 mm away on average.
  scatter: 0.04,

  pace: 1,
  fluency: 0.42,
  cornerCutting: 9,
  variation: 0.8,
  looseness: 0,
  // Quick marks stray as far as 0.8. Pictures are drawn with more care, or their lines would not meet.
  drawingLooseness: 0.35,
  // People go round a circle at nearly constant speed, which takes more overlap than writing.
  drawingFluency: 0.6,
  // People spend 15 to 18% of the time on the last 15% of a drawn line. So does this, or close to it.
  drawingLift: 0.7,
  // In recorded drawings, pressure builds through each line and does not follow downstrokes as it does in writing.
  drawingBuildUp: 1,
  drawingDownstrokes: 0,
  tremor: 0.012,
  pressure: 0.5,
  pressureVariation: 0.55,
  downstrokes: 0.8,
  hesitation: 0.8,
  letters: "sam",
  slant: 9,
  letterSize: 5,
  lineSpacing: 3.3,
  joined: true,

  lightAzimuth: 112,
  lightElevation: 46,
  lightSize: 0.15,
  room: "studio",
  brightness: 0.95,
  warmth: 0.45,
  fill: 0.75,
  backlight: 0,

  content: "text",
  text: "The ink is still wet where the pen slowed down.",
  sketch: "sprig",
  // Your own nib and hand, kept while an example uses its own.
  ownPen: {},
  speed: 1,
  loop: true,

  zoom: 1,
  follow: false,

  quality: "auto",
};

/** Each look changes only nib, ink, paper and writing style, so light and view stay as you left them. */
export const LOOKS = [
  { name: "Royal blue", values: {} },
  {
    name: "Teal, red sheen",
    values: {
      inkColor: "#00aabf", strength: 1.05, thickColor: "#4f86a9", sheen: 0.95, sheenColor: "#e0284a", dryingTime: 13, edgeDarkening: 0.15,
      nibWidth: 0.95, flow: 0.45, flex: 0.3, paperColor: "#fbfaf4", absorbency: 0.08, feathering: 0.02, wicking: 0.04, tooth: 0.5, pressing: 1, mottle: 0.75, fibres: 0.1, letterSize: 6,
    },
  },
  {
    name: "Flex nib, iron gall",
    values: {
      inkColor: "#2b2a33", strength: 0.85, thickColor: "#808080", sheen: 0, dyeSplit: 0.1, edgeDarkening: 0.3, nibWidth: 0.5, flex: 1.35, flow: 0.2,
      pressureVariation: 1, slant: 24, pace: 0.8, paperColor: "#eee3c9", tooth: 0.55, pressing: 0.2, fibres: 0.5, laid: 0.45, letterSize: 6,
    },
  },
  {
    name: "Broad stub, burgundy",
    values: {
      inkColor: "#7c1233", strength: 0.75, thickColor: "#7c748f", sheen: 0.15, sheenColor: "#a88a2c", nibWidth: 1.6, stub: 1, nibAngle: 38, flex: 0.1, flow: 0.25,
      slant: 4, pace: 0.75, letterSize: 8, edgeDarkening: 0.2, paperColor: "#faf6ec", tooth: 0.5, pressing: 1, mottle: 0.75,
    },
  },
  {
    name: "Cheap notepad",
    values: {
      inkColor: "#15307e", strength: 1, thickColor: "#ae5d73", sheen: 0, dyeSplit: 0.85, nibWidth: 0.7, flow: 0.45, paperColor: "#eceadf", ruling: "lines",
      absorbency: 0.85, feathering: 0.4, wicking: 0.06, whiskers: 0.25, fibres: 0.95, tooth: 0.5, pressing: 0, mottle: 1.1, dryingTime: 4, scatter: 0.055, edgeDarkening: 0, pace: 1.25,
    },
  },
  {
    name: "Washi, blue-black",
    values: {
      inkColor: "#1c2536", strength: 1, sheen: 0, nibWidth: 0.6, edgeDarkening: 0.05, paperColor: "#e6dfd1", paperWeight: 45, absorbency: 0.6, feathering: 0.3, wicking: 0.12, whiskers: 0.45,
      tooth: 0.65, toothSize: 0.14, pressing: 0, mottle: 2.2, fibreLength: 3, fibreWidth: 20, fibreAlignment: 0.2, fibres: 1, strands: 0.8, scatter: 0.17, letterSize: 6,
    },
  },
  {
    name: "Violet, gold shimmer",
    values: {
      inkColor: "#4b2a86", strength: 1.15, thickColor: "#8041be", sheen: 0.3, sheenColor: "#c79a3a", shimmer: 0.85, nibWidth: 1.2, stub: 0.6, flow: 0.38,
      paperColor: "#fbf8f1", absorbency: 0.12, feathering: 0.03, wicking: 0.04, tooth: 0.5, pressing: 1, mottle: 0.75, letterSize: 7, dryingTime: 10,
    },
  },
  {
    name: "Dry pen, dents only",
    values: {
      flow: 0, wicking: 0, inkColor: "#d9d4c6", nibWidth: 0.5, flex: 0.1, pressure: 0.85, softness: 0.85, skipping: 0, tooth: 0.5, pressing: 1, mottle: 0.75, letterSize: 6,
    },
  },
  {
    name: "Rollerball, black",
    values: {
      pen: "rollerball", inkColor: "#17171c", strength: 1, thickColor: "#808080", sheen: 0, dyeSplit: 0, recedingAngle: 0, dryingTime: 4, nibWidth: 0.5, flow: 0.4,
      paperColor: "#faf9f5", absorbency: 0.2, feathering: 0.03, wicking: 0.06, tooth: 0.5, pressing: 1, mottle: 0.75, fibres: 0.15,
    },
  },
  {
    name: "Rollerball, blue",
    values: {
      pen: "rollerball", inkColor: "#5f86d8", strength: 1, thickColor: "#808080", sheen: 0, dyeSplit: 0, recedingAngle: 0, dryingTime: 4, nibWidth: 0.5, flow: 0.4,
      paperColor: "#faf9f5", absorbency: 0.2, feathering: 0.03, wicking: 0.06, tooth: 0.5, pressing: 1, mottle: 0.75, fibres: 0.15,
    },
  },
  {
    name: "Gel, blue",
    values: {
      pen: "gel", inkColor: "#1b368f", opacity: 0.92, strength: 1, thickColor: "#808080", sheen: 0, dyeSplit: 0, recedingAngle: 0, dryingTime: 8, nibWidth: 0.45, flow: 0.3,
      paperColor: "#faf9f5", absorbency: 0.1, feathering: 0, wicking: 0.04, tooth: 0.5, pressing: 1, mottle: 0.75, fibres: 0.15,
    },
  },
  {
    name: "Gel, pink",
    values: {
      pen: "gel", inkColor: "#e0478f", opacity: 0.92, strength: 1, thickColor: "#808080", sheen: 0, dyeSplit: 0, recedingAngle: 0, dryingTime: 8, nibWidth: 0.45, flow: 0.3,
      paperColor: "#faf9f5", absorbency: 0.1, feathering: 0, wicking: 0.04, tooth: 0.5, pressing: 1, mottle: 0.75, fibres: 0.15,
    },
  },
  {
    name: "Gel, white on navy",
    values: {
      pen: "gel", inkColor: "#f6f5f0", opacity: 0.9, strength: 1, thickColor: "#808080", sheen: 0, dyeSplit: 0, recedingAngle: 0, dryingTime: 8, nibWidth: 0.7, flow: 0.4,
      paperColor: "#1d2a44", absorbency: 0.1, feathering: 0, wicking: 0.04, tooth: 0.5, pressing: 0.6, mottle: 0.75, fibres: 0.15,
    },
  },
  {
    name: "Highlighter, yellow",
    values: {
      highlight: true, pen: "rollerball", inkColor: "#17171c", strength: 1, thickColor: "#808080", sheen: 0, dyeSplit: 0, recedingAngle: 0, nibWidth: 0.5, flow: 0.4, dryingTime: 3.5,
      paperColor: "#faf9f5", wicking: 0.04, tooth: 0.5, pressing: 1, mottle: 0.75, fibres: 0.15,
    },
  },
  {
    name: "Highlighter, pink",
    values: {
      highlight: true, highlightColor: "#ff9ccb", pen: "rollerball", inkColor: "#5f86d8", strength: 1, thickColor: "#808080", sheen: 0, dyeSplit: 0, recedingAngle: 0, nibWidth: 0.5, flow: 0.4, dryingTime: 3.5,
      paperColor: "#faf9f5", wicking: 0.04, tooth: 0.5, pressing: 1, mottle: 0.75, fibres: 0.15, ruling: "lines",
    },
  },
];

/**
 * detail: ink cells across the width of an A6 sheet. steps: ink steps per frame.
 * scatterTaps: samples of light spreading in paper. megapixels: most pixels drawn per frame.
 */
export const QUALITY_LEVELS = {
  low: { label: "Low", detail: 1024, steps: 2, scatterTaps: 4, megapixels: 1.2 },
  medium: { label: "Medium", detail: 1536, steps: 4, scatterTaps: 8, megapixels: 2.6 },
  high: { label: "High", detail: 2304, steps: 6, scatterTaps: 14, megapixels: 6 },
  ultra: { label: "Ultra", detail: 3072, steps: 8, scatterTaps: 24, megapixels: 12 },
};

const STORAGE_KEY = "pen-playground-settings";

export function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    const settings = { ...DEFAULT_SETTINGS };

    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      if (typeof saved[key] === typeof DEFAULT_SETTINGS[key]) {
        settings[key] = saved[key];
      }
    }

    // Drawings used to share these with handwriting, so keep any you had changed.
    for (const [shared, drawing] of [["looseness", "drawingLooseness"], ["fluency", "drawingFluency"]]) {
      if (saved[drawing] === undefined && settings[shared] !== DEFAULT_SETTINGS[shared]) {
        settings[drawing] = settings[shared];
      }
    }

    return settings;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be blocked; the playground works without it.
  }
}

export function toLinearColor(hex) {
  const channels = [];

  for (const start of [1, 3, 5]) {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    channels.push(value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4));
  }

  return channels;
}

/** Film of a normal line, in which ink has about the colour in the picker. */
export const USUAL_DOSE = 0.5;

export function describeInkAbsorbance(settings) {
  const inkAbsorbance = [];

  for (const channel of toLinearColor(settings.inkColor)) {
    // Chosen so a normal line dries to the colour in the picker, with fast strokes lighter and pools darker.
    inkAbsorbance.push((-Math.log(Math.max(channel, 0.004)) / 0.95) * settings.strength);
  }

  return inkAbsorbance;
}

/** How colour changes with thickness. At the usual amount of dye, about what a normal line holds, the ink has the colour in the picker. */
export function describeThickInk(settings) {
  const absorbance = toLinearColor(settings.inkColor).map((channel) => -Math.log(Math.max(channel, 0.004)));
  const lean = [1, 3, 5].map((start) => parseInt(settings.thickColor.slice(start, start + 2), 16) / 255);
  const grey = (lean[0] + lean[1] + lean[2]) / 3;

  return {
    u_usualDye: Math.max(0.02, ((absorbance[0] + absorbance[1] + absorbance[2]) / 3) * 0.53),
    u_deepening: settings.deepening,
    u_thickLean: lean.map((channel) => channel - grey),
  };
}

const ROUNDING_MM = 0.2;
export const FILM_UNIT_MM = 0.055;

/**
 * When a film lets go of the paper, and how fast it then draws back in mm per second. Its edge gets flatter as it thins,
 * and it lets go once the edge is flatter than the receding angle. Viscosity in mPa·s, surface tension in mN/m.
 */
function describeRetreat({ recedingAngle, viscosity, surfaceTension, nibWidth }) {
  const angle = (recedingAngle * Math.PI) / 180;
  const edgeSlope = FILM_UNIT_MM * ROUNDING_MM * Math.tanh(nibWidth / 2 / ROUNDING_MM);

  return {
    holdPressure: angle / edgeSlope,
    // Cox and Voinov's law for a moving edge, with the usual 10 for the log of the sizes involved.
    retreat: ((surfaceTension / viscosity) * 1000 * angle ** 3) / 90,
  };
}

/** Turns the 0 to 1 sliders into rates per second and millimetres for the simulation. */
export function describeInkPhysics(settings) {
  const split = settings.dyeSplit;

  return {
    softness: settings.softness,
    // How fast liquid runs to even out the film, in mm² per second. Any faster, and fresh ink runs along the damp lines it crosses,
    // which real pen lines do not show.
    levelling: settings.levelling ?? 0.045,
    rounding: ROUNDING_MM,
    ...describeRetreat(settings),
    // Half a line's width.
    reach: settings.nibWidth / 2,
    stain: settings.stain / ROUNDING_MM ** 2,
    deepFlow: settings.deepFlow ?? 0,
    edgeDrying: settings.edgeDarkening,
    dyeDiffusion: settings.dyeDiffusion,
    filmDrying: 1 / settings.dryingTime,
    paperDrying: 0.8 / settings.dryingTime,
    absorption: 0.01 + 3.2 * settings.absorbency * settings.absorbency,
    spread: 0.6 * settings.feathering * settings.feathering,
    wicking: settings.wicking,
    fixing: 0.12,
    dyeMobility: [0.8 + 0.2 * split, 0.8 - 0.25 * split, 0.8 - 0.6 * split],
    dryingSeconds: settings.dryingTime * 2.8 + 1.5,
  };
}
