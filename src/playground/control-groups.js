export const CONTROL_GROUPS = [
  {
    title: "Renderer",
    controls: [
      {
        key: "renderer",
        label: "Draw with",
        type: "choice",
        options: [["auto", "Automatic"], ["webgpu", "WebGPU"], ["webgl", "WebGL"], ["svg", "SVG"]],
        hint: "Automatic takes the first your browser has of WebGPU, WebGL and SVG. WebGPU and WebGL both simulate the ink; WebGPU is newer. SVG draws the same strokes with filters and a canvas, which is quicker and works without a GPU",
      },
    ],
  },
  {
    title: "Nib",
    pen: true,
    controls: [
      { key: "pen", label: "Pen", type: "choice", options: [["fountain-pen", "Fountain pen"], ["rollerball", "Liquid rollerball"], ["gel", "Gel pen"], ["felt-tip", "Felt tip"], ["highlighter", "Highlighter"], ["embossing-tool", "Embossing tool"]], hint: "Fountain pen lines change with pressure, angle and speed. A rollerball draws an even line with thin ink. Gel ink is thick and mostly stays where it is put. A felt tip gives a little when pressed, and leaves darker dots where it rests. A highlighter is a broad felt tip that draws an even band. An embossing tool has no ink: it presses a deep groove and drags wet ink along" },
      { key: "nibWidth", label: "Width", min: 0.15, max: 3, bandMax: 10, step: 0.05, unit: "mm", hint: "How wide a line the pen draws at medium pressure. A flat felt tip, like most highlighters have, is the same width whatever the pressure" },
      { key: "stub", label: "Stub", min: 0, max: 1, step: 0.01, hint: "Fountain pen only. Flattens a round nib into a broad edge, so lines are wide in one direction and thin in the other" },
      { key: "nibAngle", label: "Edge angle", min: -90, max: 90, step: 1, unit: "°", hint: "0° stands the edge upright; -90° and 90° lay it flat, and angles between turn it. Needs some stub on a fountain pen, or a felt tip thinner than it is wide" },
      { key: "tipThickness", label: "Tip thickness", min: 0.1, max: 1, step: 0.01, hint: "Felt tips and highlighters only. How thick the tip is next to its width. 1 is a round tip that widens when pressed. Thinner ones are firmer, with squarer corners. Most highlighters are about 0.2" },
      { key: "corners", label: "Corners", min: -1, max: 1, step: 0.01, hint: "0 leaves them to the shape of the tip: round tips have none, and flat ones are nearly square. -1 rounds any tip to an ellipse, and 1 squares it. A round tip is a squircle at 0.2" },
      { key: "flex", label: "Flex", min: 0, max: 1.5, step: 0.01, hint: "Fountain pen only. How far the tines spread under pressure, so pressing harder draws a wider line" },
      { key: "flow", label: "Ink flow", min: 0, max: 1, step: 0.01, hint: "At zero the pen is dry and only dents the paper" },
      { key: "feedSpeed", label: "Feed speed", min: 0.5, max: 10, step: 0.1, hint: "A slow feed leaves pale ink where the pen is fast and dark ink where it slows" },
      { key: "pressureFlow", label: "Ink from pressure", min: 0, max: 1.5, step: 0.01, hint: "How much more ink flows when the pen is pressed" },
      { key: "impression", label: "Dent depth", min: 0, max: 3, step: 0.05, unit: "×", hint: "Fountain pen and embossing tool only. How deeply the point presses into the paper. Low light shows it best" },
      { key: "smearing", label: "Felt smear", min: 0, max: 1, step: 0.01, hint: "How easily a wet felt tip lifts dried ink and carries it along. Felt tips and highlighters only, and highlighters most" },
      { key: "skipping", label: "Skipping", min: 0, max: 1, step: 0.01, hint: "Misses hollows in rough paper when light or fast" },
    ],
  },
  {
    title: "Ink",
    pen: true,
    controls: [
      { key: "inkColor", label: "Colour", type: "color", hint: "The colour a normal line dries to. Thin ink is paler and pooled ink is darker." },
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
      { key: "fluorescence", label: "Fluorescence", min: 0, max: 1, step: 0.01, hint: "Turns absorbed light into a glow, bright enough to shine on dark paper. Highlighter inks use it" },
    ],
  },
  {
    title: "Paper",
    paper: true,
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
      { key: "seeThrough", label: "See-through", min: 0, max: 1, step: 0.01, hint: "How easily light comes through, whatever the paper's colour. 0 is ordinary paper, 1 is like tracing paper. Needs some light behind the paper" },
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
    title: "Pointer",
    hand: true,
    controls: [
      { key: "pressureGain", label: "Pressure gain", min: 0, max: 2, step: 0.01, hint: "Scales the pressure reaching the pen. 1 leaves it unchanged" },
      { key: "pressureSoftness", label: "Pressure softness", min: -0.9, max: 0.9, step: 0.01, hint: "Above 0 lifts light pressure; below 0 makes light pressure count for more" },
      { key: "pressureMin", label: "Pressure minimum", min: 0, max: 0.9, step: 0.01, hint: "Keeps light pressure from falling all the way to zero, with a smooth knee" },
      { key: "pressureMax", label: "Pressure maximum", min: 0.05, max: 1, step: 0.01, hint: "Caps the pressure reaching the pen" },
      { key: "pressureInvert", label: "Invert pressure", type: "toggle", hint: "Pressing harder gives less pressure; useful with some stylus drivers" },
      { key: "pressureSmoothing", label: "Pressure smoothing", min: 0, max: 0.2, step: 0.005, unit: "s", hint: "How slowly pressure follows changes. 0 responds at once" },
      { key: "speedPressure", label: "Speed changes pressure", min: -1, max: 1, step: 0.05, hint: "Above 0 quick strokes press harder; below 0 make them lighter" },
      { key: "strokeTurn", label: "Turn with stroke", min: 0, max: 1, step: 0.01, hint: "Rotates stub and felt tips to follow the direction of movement. The edge angle then behaves as an offset from the stroke direction" },
      { key: "orientationSmoothing", label: "Tilt smoothing", min: 0, max: 0.99, step: 0.01, hint: "Smooths stylus twist and tilt orientation, keeping the shortest turn" },
    ],
  },
  {
    title: "Hand",
    hand: true,
    controls: [
      { key: "pressure", label: "Pressure", min: 0.1, max: 0.95, step: 0.01, hint: "How hard the pen presses. More leaves deeper grooves and more ink, and a wider line if the nib flexes" },
      { key: "pressureVariation", label: "Pressure changes", min: 0, max: 1, step: 0.01, hint: "How much the pressure rises and falls while drawing. At 0 it stays even" },
      { key: "downstrokes", label: "Press on downstrokes", min: 0, max: 1.5, step: 0.01, hint: "Presses lighter at the tops of letters and heavier at the bottoms. Some hands do this, others press evenly. Needs some pressure changes" },
    ],
  },
  {
    title: "Text",
    controls: [
      { key: "letters", label: "Letters", type: "choice", options: [["own", "Built in"], ["sam", "Learned 1"], ["6djta", "Learned 2"], ["26h2y", "Learned 3"], ["p8m7r", "Learned 4"], ["v9xbz", "Learned 5"], ["j323n", "Learned 6"]], hint: "Built-in letters are put together one by one. Learned hands copy how real people write whole words, with built-in accents and symbols. They come from PenGPT, a small handwriting model by Sam Greydanus: github.com/greydanus/pengpt" },
      { key: "pace", label: "Pace", min: 0.3, max: 3, step: 0.01, unit: "×", hint: "How fast the hand moves. Faster strokes leave less ink if the feed is slow" },
      { key: "fluency", label: "Fluency", min: 0, max: 0.65, step: 0.01, hint: "How much each stroke overlaps the next. Low stops between strokes, high flows through them" },
      { key: "cornerCutting", label: "Corner rounding", min: 0, max: 40, step: 1, unit: "ms", hint: "How much quick turns are rounded off. At 0 corners stay sharp" },
      { key: "variation", label: "Variation", min: 0, max: 2.5, step: 0.01, hint: "How much letters differ in size, tilt, position and timing. At 0 the writing is as even as a font" },
      { key: "looseness", label: "Looseness", min: 0, max: 1.5, step: 0.01, hint: "Follows a curve exactly at zero. Higher aims at it by eye, so bends flatten and circles do not quite close" },
      { key: "tremor", label: "Tremor", min: 0, max: 0.3, step: 0.005, unit: "mm", hint: "A small shake in the hand. High looks nervous or cold" },
      { key: "hesitation", label: "Hesitation", min: 0, max: 3, step: 0.01, hint: "How long the pen rests as it lands and lifts, and between words. Resting leaves small pools of ink" },
      { key: "slant", label: "Slant", min: -20, max: 35, step: 1, unit: "°", hint: "How far letters lean. Above 0 leans right, below 0 leans left" },
      { key: "letterSize", label: "Letter size", min: 1.5, max: 14, step: 0.1, unit: "mm", hint: "The height of small letters such as x. Long text is shrunk to fit the sheet" },
      { key: "lineSpacing", label: "Line spacing", min: 2.2, max: 5, step: 0.05, hint: "The distance between lines of writing, as a multiple of the letter size" },
      { key: "joined", label: "Joined up", type: "toggle", hint: "Built-in letters only. Joins the letters of a word. Off lifts the pen between letters" },
    ],
  },
  {
    title: "Hand, in examples",
    id: "example-hand-settings",
    controls: [
      { key: "drawingLooseness", label: "Looseness", min: 0, max: 1.5, step: 0.01, hint: "Follows a curve exactly at zero. Higher aims at it by eye, so bends flatten and circles do not quite close" },
      { key: "drawingFluency", label: "Fluency", min: 0, max: 0.65, step: 0.01, hint: "How much each stroke overlaps the next. Higher keeps a steadier speed" },
      { key: "drawingLift", label: "Lift while moving", min: 0, max: 1, step: 0.01, hint: "At 0 the pen slows to a stop before it lifts. Higher lifts it while it is still moving" },
      { key: "drawingBuildUp", label: "Press in gradually", min: 0, max: 1, step: 0.01, hint: "Lines start light and get firmer. At 0 the pen presses fully as soon as it lands" },
      { key: "drawingDownstrokes", label: "Press on downstrokes", min: 0, max: 1.5, step: 0.01, hint: "Presses harder going down than going up, as in copperplate. Needs some pressure changes" },
    ],
  },
  {
    title: "Calligraphy",
    hand: true,
    controls: [
      { key: "calligraphySmoothing", label: "Smoothing", min: 0, max: 10, step: 0.5, unit: "%", hint: "Needs Calligraphy on. How far the ink may move from the line to make a smoother one, as a share of its size" },
      { key: "calligraphySwell", label: "Swell", min: 0, max: 1.5, step: 0.05, hint: "Needs Calligraphy on and a flexible nib. Presses on the way down and lets go before a turn. At 0 the pressure stays even" },
      { key: "calligraphyTurning", label: "Turn the pen", min: 0, max: 1.5, step: 0.05, hint: "Needs Calligraphy on and some stub. Holds a broad nib steeper on diagonals and turns it to finish the ends. At 0 the angle never changes" },
      { key: "calligraphyTrailing", label: "Stay behind", min: 0.2, max: 2, step: 0.05, unit: "×", hint: "Your own lines only, with Calligraphy on. How far the ink follows behind the mouse, as a share of the size of what you draw. Further behind is smoother" },
    ],
  },
  {
    title: "Wet tools",
    pen: true,
    controls: [
      { key: "wetRadius", label: "Radius", min: 1, max: 20, step: 0.5, unit: "mm", hint: "How wide the wet tool reaches" },
      { key: "wetStrength", label: "Strength", min: 0.1, max: 2, step: 0.05, hint: "How strongly water is added, wet ink is smudged, or air is blown" },
    ],
  },
  {
    title: "Light",
    light: true,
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
  const numeric = Number(value);
  const number = (Number.isFinite(numeric) ? numeric : 0).toFixed(decimals);

  return control.unit ? `${number}${control.unit === "°" || control.unit === "×" ? "" : " "}${control.unit}` : number;
}
