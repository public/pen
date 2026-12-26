# Sketches

A sketch is a short program that draws, as people write for pen plotters. Press **Sketch** at the top of the page, and change the code: the preview follows as you type. **Plot here** (`Ctrl+Enter`) draws it in real ink right there, on a sheet of its own, and the page stays as it is. **Plot on the page** draws it on the page while you watch, and **Put on the page** gives the finished drawing at once. Then it is a drawing like any other: draw on it by hand, undo, save or export it. If there is a drawing already, a plot can also go on top of it.

Sketches are plain JavaScript with some words added. Sizes are in mm, from the top left of the paper, with y going down.

```js
paper("A6");

const gap = slider("Gap", 3, 1.5, 8);

pen("felt-tip", { color: "teal", width: 0.5 });

for (let y = 12; y < height - 10; y += gap) {
  line(x => [x, y + noise(x / 20, y / 40) * 9], 10, width - 10);
}
```

Click a `paper(…)`, `light(…)` or `seed(…)` in the code to change it there. Click a `pen(…)` to see a line drawn with it, try the other kinds of pen, or choose its colour. **All settings…** there opens every setting of the pen, with a sample in real ink, and writes what you change into the code. In the preview, the wheel or two fingers zoom, and dragging moves it.

What you write is kept in this browser. Changing one of the examples makes a copy, so the example stays as it was. **Export code** saves a sketch as a `.js` file, and **Import code** opens one that you wrote elsewhere. A version is kept each time you plot, or when you press **Keep version**, up to the last 30. Opening an older one keeps the present one first.

## Paper and pens

| Word | What it does |
|---|---|
| `paper("A5")`, `paper("A5", "portrait")`, `paper(120, 84)` | Chooses the paper, before anything is drawn. A3 to A7, Letter, Legal and Postcard lie on their side unless you say `"portrait"`. Without it the paper is A6. Lines end at its edge. |
| `width`, `height` | The size of the paper |
| `light({ direction: 112, height: 46 })` | The light on the sheet, for the whole drawing |
| `pen(kind, options)` | Takes up a pen: `"fountain"`, `"rollerball"`, `"gel"`, `"felt-tip"`, `"highlighter"`, `"embossing"`, `"pencil"`, `"coloured-pencil"` or `"crayon"`. `"water"`, `"smudge"`, `"blow"` and `"eraser"` work what is already there. |
| `speed(60)` | How fast the pen moves, in mm per second. A slow pen leaves more ink. Without it, the slider beside the preview sets the speed. |
| `pressure(0.5)` | How hard it presses, from 0.05 to 1 |
| `hand({ looseness: 0.6 })` | Draws the lines after it as by hand, and `hand(false)` goes back to the plotter. See below. |
| `wait(1.5)` | Rests with the pen down for so many seconds, where the last line ended or where `moveTo` went. The ink spreads into a blot. |

A pen can have a `color` (any CSS colour), a `width` in mm, and `flow`, `flex`, `stub`, `angle`, `sheen`, `sheenColor`, `shimmer`, `strength`, `opacity` and `glow`. A felt tip or a highlighter can have a `thickness`, a share of its width: 1 is a round tip and 0.2 a flat edge, which `angle` turns. Any pen can have `corners`, from -1 for an ellipse to 1 for a square. For finer control there are `feedSpeed`, `pressureFlow`, `skipping`, `impression`, `smearing`, `deepening`, `thickColor`, `dryingTime`, `recedingAngle`, `edgeDarkening` and `dyeSplit`. They all mean the same as in the settings of the page. `speed` and `pressure` count from the next line on.

A `"pencil"` has a `lead`, which is `"4H"`, `"2H"`, `"HB"`, `"B"`, `"2B"`, `"4B"` or `"6B"`, and a `width` and an `impression`. It has no colour. How dark it draws comes from the lead, from `pressure`, and from going over it again. An `"eraser"` lifts graphite and leaves ink alone. It takes the high places of the paper first, and reaches the hollows with more `pressure`:

```js
pen("pencil", { lead: "4B", width: 0.6 });
pressure(0.7);
for (let x = 20; x < 80; x += 0.5) line(x, 20, x - 8, 60);

pen("eraser", { radius: 2 });
pressure(1);
for (let pass = 0; pass < 4; pass += 1) line(10, 40, 85, 40);
```

A `"coloured-pencil"` has a `color`, a `width` and an `impression`. Colours drawn over each other mix.

A `"crayon"` has a `color`, a `width` and a `wax`: `"artist"` hides the colours under it, and the clearer `"school"` mixes with them. Ink runs off both:

```js
pen("crayon", { wax: "school", color: "gold", width: 3 });
for (let y = 20; y < 50; y += 2) line(20, y, 60, y);

pen("crayon", { wax: "school", color: "royalblue", width: 3 });
for (let x = 40; x < 80; x += 2) line(x, 15, x, 55);
```

`water`, `smudge`, `blow` and `eraser` have a `radius` in mm, from 1 to 20, and a `strength`, from 0.1 to 2. They change only what is on the paper before them, and ink most while it is wet:

```js
pen("fountain", { color: "navy", width: 1 });
for (let y = 20; y < 80; y += 6) line(20, y, 120, y);

pen("smudge", { radius: 6 });
line(45, 15, 45, 95);

pen("blow", { radius: 5, strength: 1.5 });
line(95, 15, 95, 95);
```

Breath goes the way the line does, and with `wait` it goes on that way at the end. These tools show where they go in the preview, and what they do in ink. Browsers that draw without a graphics card leave them out.

A paper can say what it is like, after its size or alone: `paper("A5", { color: "#1d2a44", ruling: "grid" })`. It can have a `color`, a `ruling` (`"none"`, `"lines"`, `"dots"` or `"grid"`), `weight`, `seeThrough`, `absorbency`, `feathering`, `wicking`, `whiskers`, `roughness`, `grain`, `pressing`, `mottle`, `fibreLength`, `fibreWidth`, `fibreAlignment`, `fibres`, `strands`, `gloss`, `softness`, `laid` and `scatter`. A light can have a `direction` and a `height` in degrees, `size`, `room` (`"plain"`, `"window"`, `"lamp"` or `"studio"`), `brightness`, `warmth`, `fill` and `backlight`. Whatever is left out is as on Pen's usual sheet. A sketch that says nothing about its paper or its light has those of the page. On a new sheet the page takes them over from the sketch. On top of a drawing its own paper and light stay.

`pen` also gives you the pen, and drawing with that takes it up again:

```js
const blue = pen("fountain", { color: "navy" });
const red = pen("gel", { color: "crimson" });

blue.circle(40, 40, 20);
red.circle(60, 40, 20);
```

A large paper is drawn smaller, with finer pens, so that it fits the sheet on the page.

## Drawing by hand

A plotter is exact. After `hand()` the same lines are drawn by the hand that writes on the page: it slows down in bends, aims by eye, shakes a little and presses harder on the way down.

```js
hand({ looseness: 0.6, tremor: 0.02 });
rect(20, 20, 40, 30);

hand(false);
rect(70, 20, 40, 30);
```

| Option | What it changes | Without it |
|---|---|---|
| `looseness` | How far lines stray. At 0 they are exact, and from about 0.8, up to 1.5, they look quick: bends flatten and circles do not quite close. | 0.35 |
| `tremor` | A small shake, in mm, up to 0.3 | 0.012 |
| `pace` | How fast the hand moves, from 0.3 to 3 | 1 |
| `fluency` | How much each stroke runs on into the next, up to 0.65 | 0.6 |
| `rounding` | How much quick corners are rounded off, in thousandths of a second, up to 40 | 9 |
| `variation` | How uneven the timing is, up to 2.5 | 0.8 |
| `hesitation` | How long the pen rests as it lands and lifts, up to 3 | 0.8 |
| `pressureChanges` | How much the pressure rises and falls, up to 1 | 0.55 |
| `downstrokes` | How much harder it presses on the way down, up to 1.5 | 0.8 |
| `lift` | At 1 the pen lifts while it still moves, so that lines trail off | 0 |
| `buildUp` | At 1 lines start light and get firmer | 0 |

These are the settings of the hand on the page. `pressure` is still how hard it presses on the whole. Give a fountain pen some `flex` to see the pressure in the width of the line. The hand has its own `pace`, so `speed` does not change it. The `seed` decides how it strays, and `random` and `noise` give the same as without a hand. A `dot` stays where it is. A line that should meet an earlier one is aimed at where that one really went, as you would do.

The preview shows the lines as the hand draws them, and SVG and G-code have them too. A machine follows their shape at its own speed. A hand can draw for up to 10 minutes in one sketch.

## Drawing

| Word | What it draws |
|---|---|
| `moveTo(x, y)`, `lineTo(x, y)` | Lifts the pen and goes there, and draws on from where the pen is |
| `line(x1, y1, x2, y2)` | A straight line |
| `line(t => [x, y], from, to, steps)` | The curve that a function gives. `steps` is 400 unless you say otherwise. |
| `polyline(points)`, `polygon(points)` | Straight lines through points, and closed ones |
| `curve(points)`, `curve(points, true)` | A smooth line through points, and a closed one |
| `rect(x, y, width, height)`, `circle(x, y, radius)`, `ellipse(x, y, rx, ry)` | Outlines |
| `arc(x, y, radius, from, to)` | Part of a circle, between two angles in degrees |
| `dot(x, y)` | Touches the paper once |

A point is `[x, y]` or `{ x, y }`.

## Moving everything

`translate(x, y)`, `rotate(degrees)` and `scale(x, y)` move, turn and stretch everything drawn after them. `push()` remembers how things are, and `pop()` goes back to that.

## Chance, sliders and helpers

| Word | What it gives |
|---|---|
| `random()`, `random(10)`, `random(5, 10)`, `random(list)` | A number between 0 and 1, up to 10, or between 5 and 10, or something from a list |
| `gaussian()` | A number around 0, seldom beyond 2 |
| `noise(x, y)` | Smooth hills and valleys between -1 and 1, about one for each unit of x and y |
| `seed(7)` | Sets the number that all of the chance above comes from, so put it before them. The same seed always gives the same drawing. Click it in the code and press **Randomise** for another. |
| `slider(name, usual, least, most, step)` | The number on a slider, which appears beside the preview |
| `smooth(points, closed)` | The points along a smooth curve through others |
| `nearby(reach)` | Remembers points and finds near ones quickly, with `add(point)`, where a point can be `[x, y]` or `{ x, y }`, `near(x, y)` and `isFree(x, y, distance)` |
| `print(...)` | Shows something under the code |

Use `random` rather than `Math.random`, which no seed can repeat.

## Turtles

Put `import "turtletoy";` at the top, and code from [Turtletoy](https://turtletoy.net) runs as it is, in real ink:

```js
import "turtletoy";

paper(120, 120);
pen("fountain", { color: "navy", width: 0.4 });

const turtle = new Turtle();

function walk(i) {
  turtle.forward(i * 0.9);
  turtle.right(91);
  return i < 200;
}
```

It uses the [turtletoy package](https://github.com/reindernijhoff/turtletoy-package) by Reinder Nijhoff, so its `turtleDraw(…)` works too, and so do `import { turtleDraw } from "turtletoy"` and the like. Turtletoy's square, from -100 to 100, goes in the middle of the paper, as large as fits. All the words of Pen can be used beside it. `Math.random` follows the seed there, and `Canvas.setpenopacity` does nothing, as the pen decides how dark a line is. The code of other people is theirs: look at the licence of a turtle before you publish it. Nothing else can be imported.

## For a real plotter

**Export…**, below the preview, saves the lines for a machine. For an AxiDraw, choose **SVG**: it has the lines at their real size, with a layer for each pen, and the AxiDraw waits before each new layer so that you can change the pen. An AxiDraw does not read G-code. Water, smudge, blow and the eraser are left out of both, as a machine can only draw.

**G-code** is for other pen plotters, or a 3D printer or a CNC router that holds a pen. It works for sketches and for SVG files. Places are in mm from the bottom left of the paper, at its real size. Choose what kind of machine it is, and change the commands that lift and lower the pen if yours needs others. What you set is kept in this browser.

The lines come in the order of the preview, at the speed that the sketch or the slider says. Where another pen is needed, the machine goes back to the corner, and `M0` makes it wait for you. A `wait(…)` rests there too. `pressure` is left out, as few machines can press harder, and so is the pace of a `hand(…)`. Try a new machine with the pen off the paper first.

**Export** on the page makes both too, of what you drew by hand. **Open SVG or G-code**, on the Drawings screen, reads G-code from Pen or from another program. It finds out from the file whether the pen is lifted by height, by a servo or a laser that goes on and off, or only by `G0`. Each tool, and each stop for another pen, becomes a pen that you can choose. Rests and speeds in the file are left out.

## What a sketch cannot do

A sketch runs in a sandbox: it cannot see the page, your drawings or the network. It is stopped after 6 seconds. A plot can have 60,000 lines and 3 million points, and may take an hour to draw.

## SVG files

**Open SVG or G-code**, on the Drawings screen, plots a file from another program, such as Inkscape, vsketch or vpype. Pen draws the outline of every shape at its real size, or smaller if it does not fit. Each layer and each colour gets a pen that you choose. As with an AxiDraw, layers whose names start with `%` are left out. Text has to be turned into paths first, and filled areas give their outline only.

**Change the order of the lines to travel less** goes to the nearest line each time, and draws lines from either end. It keeps the order of the pens.
