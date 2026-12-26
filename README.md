<p align="center"><img src="assets/logo.jpg" width="240" alt="Wet Ink’s logo: “Pen” written in plum fountain-pen ink on cream paper"></p>

# Wet Ink: Real-Time Simulation of Pen, Ink and Paper in the Browser

<p align="center"><b>Alex Stapleton</b></p>

<p align="center">
  <a href="https://public.github.io/pen/"><b>Open the playground</b></a> ·
  <a href="#running-it-locally">Run it locally</a> ·
  <a href="src">Source</a>
</p>

<p align="center"><img src="figures/teaser.jpg" width="100%" alt="A pelican on a bicycle in coloured inks, a handwritten sentence, and a close-up of the word ink"></p>

**Figure 1.** Every line is drawn by a simulated hand, laid down as liquid, and left to dry. *Left:* a drawing in several inks. *Middle:* a sentence written by a learned hand. *Right:* the same sheet, five times closer. Nothing here is a texture or a photograph except the room that lights it.

## Abstract

We present an interactive model of writing with a pen, from the movement of the hand to the light leaving the page. Ink is simulated as a thin film on rough paper that runs, soaks in, dries and leaves its dye behind. Shading along a stroke, dark rims, feathering along fibres and sheen come out of that one process instead of being painted on. Inks mix by a Kubelka–Munk rule for hue with filter-like depth, which cut the mean colour error on five scanned ink mixtures from 19.7 to 7.1 (CIE76) against adding up dyes. A kinematic model of the hand drives the pen, and can draw pictures, write in six learned hands, or be replaced by your own mouse or stylus. The whole system runs in WebGL2 with no build step. At our reference resolution of 64 µm cells, a frame of writing takes 1.0 ms on a laptop.

## 1 Introduction

A pen line looks simple and is not. It is darker where the pen slowed down, darker again at its edge, ragged where fibres carried it sideways, and for a few seconds it is a mirror. Most drawing software treats these as separate effects: a textured brush, a noise map, a multiply layer. They then disagree with each other as soon as the pen, the paper or the light changes.

We simulate the causes instead. The user sets properties of a pen, an ink, a sheet and a light, and the appearance follows. The design has three constraints:

- **Real units.** Lengths are in millimetres and times in seconds, so that a setting can be compared with a measurement.
- **One model for every pen.** Fountain pens, rollerballs, gel pens, felt tips and highlighters share a simulation and differ in their parameters and in how they touch the sheet.
- **Real time, in a browser tab.** Everything must keep up with a hand that is drawing now.

Our contributions are a film model that keeps pen lines arched and their edges pinned at little cost (§3.2), a two-part rule for mixing inks (§3.4), and a hand whose errors follow statistics measured from people (§3.6).

## 2 Related work

**Wet media.** Curtis et al. [1997] simulate watercolour as a shallow layer of water over paper, with pigment carried, deposited and lifted, and composite the glazes with Kubelka–Munk theory. MoXi [Chu and Tai 2005] moves ink through absorbent paper in real time with a lattice Boltzmann method. IMPaSTo [Baxter et al. 2004] and Wetbrush [Chen et al. 2015] model thick paint. These systems target brushes and washes. A pen line is under a millimetre wide, and its look depends on what happens at its edge.

**Writing with ink.** Kim et al. [2011] analyse how liquid spreads from a moving pen over a rough, absorbing surface.

**Colour.** RealPigment [Lu et al. 2014] fits paint compositing to scanned colour charts. We also judge our mixing rule against scans, but keep it to a closed form that fits in a shader.

**Hands.** The kinematic theory of Plamondon describes a movement as overlapping strokes with lognormal speed. Berio et al. [2025] use such strokes to reproduce drawings. We use them to time the pen and to let it miss.

## 3 Method

<p align="center"><img src="figures/drying.jpg" width="100%" alt="A wavy teal line at 0, 3, 5 and 40 seconds, as seen and with the depth of its wet film"></p>

**Figure 2.** A line drying. *Top:* as rendered. *Bottom:* depth of the wet film, from dark blue (thin) to yellow (60 µm), with no overlay where the film has gone. The film starts as an arch, thins from its edge, and leaves its dye there. In this ink the thick rim dries to a red sheen. The "Draws back" effect (§3.2) is switched off here; see §5.

### 3.1 State

The sheet is a regular grid. Each cell stores

| Symbol | Meaning |
|---|---|
| $`f`$ | depth of the liquid film on the paper |
| $`s`$ | how saturated the paper is |
| $`c`$ | share of the cell that the film covers |
| $`\mathbf{d}_f, \mathbf{d}_s, \mathbf{d}_d`$ | dye afloat in the film, loose in the wet paper, and settled for good |

together with the amount of ink per unit of dye, the share of it that fluoresces, and the depth of any groove the pen pressed. Dye is stored as three hue components (§3.4). Every flow is computed once for the two cells that share a border, with opposite signs, so dye moves but is neither made nor lost.

### 3.2 The film

Surface tension pulls a pen line into an arch. Solving for that curvature directly is stiff at this scale. We instead keep, for each film, the shape $`h`$ it would settle to inside its current outline:

```math
\nabla^2 h - \frac{h}{r^2} = -1, \qquad h = 0 \text{ outside the film,}
```

where $`r`$ is a rounding distance. This is an arch across a narrow line and flat in the middle of a wide pool. One relaxation step per time step is enough, since outlines change slowly. Liquid then runs from where the film stands high above that shape to where it stands low:

```math
\frac{\partial f}{\partial t} = \nabla \cdot \left( \kappa(f)\, h\, \nabla \frac{f}{h} \right) - a - e
```

with soaking $`a`$ and evaporation $`e`$. Conductance $`\kappa`$ rises with the cube of the depth in deep pools.

- **Dark rims.** Air carries water away fastest along the outline. The film keeps its arch by refilling the edge from the middle, and that flow brings dye with it. The rim needs no term of its own.
- **Pinned edges.** Cells at the border compare depth, not volume, so the outline stays where the pen left it until the film bulges enough to spill.
- **Filled corners.** Liquid bridges narrow gaps between wet strokes. The reach, 0.29 mm, was matched to the gaps left between strokes in scans of real ink.
- **Drawing back.** Where the pen pressed lightest the film is thinnest. It can let go there and retreat into the wetter ink beside it, leaving a pale stretch.

### 3.3 Soaking and settling

The film soaks in at a rate set by the paper, and slows as the paper fills. Inside the sheet, liquid spreads by

```math
\frac{\partial s}{\partial t} = \nabla \cdot \left( D\, g\, \nabla s \right) + 0.9\, a - e_s
```

where $`g`$ is how open the fibres are. Liquid crosses into a cell only once it is damp enough to overcome a local resistance, so the front stops along a ragged line (Figure 3). Paper that is nearly full passes ink on much faster, as its widest gaps fill last and carry the most. A line never fills it, but a pen that rests does, and leaves a blot that gets paler outwards as its dye catches on the fibres. Those rates are set by eye. Dye follows the liquid. In some inks its components travel at different speeds, which separates them into coloured fringes. Dye settles when the film above it has gone or the paper around it dries.

<p align="center"><img src="figures/papers.jpg" width="100%" alt="The same dark blue loop on five papers"></p>

**Figure 3.** One ink and one movement on five papers. Only the paper's settings change.

### 3.4 Mixing inks

Adding up absorbances treats inks as stacked filters, and misses the colour of real mixtures (§4). Full Kubelka–Munk mixing treats them as thick paint. We split the question. The *hue* of a mixture follows Kubelka–Munk. One dose of an ink with linear reflectance $`R`$ has

```math
K = \frac{(1 - R)^2}{2R}
```

in each channel, and these values add up in proportion to dose. The *depth* then builds up as filters do. With $`n`$ doses in a cell and mean hue $`\bar{K}`$,

```math
\bar{R} = \frac{1}{1 + \bar{K} + \sqrt{\bar{K}^2 + 2\bar{K}}}, \qquad T = \bar{R}^{\,n}.
```

A single ink at one dose therefore keeps exactly its own colour. We work in Rec. 2020 primaries, because a vivid turquoise has no red at all in sRGB and nothing mixed with it could have any either.

Highlighter dye also fluoresces: it absorbs mostly blue and returns its own colour, so it can be brighter than the paper. Its felt tip lifts some of the ink it crosses and drops it further along (Figure 4).

<p align="center"><img src="figures/mixing.jpg" width="100%" alt="Inks crossing yellow ink, highlighters crossing yellow highlighter, and yellow highlighter over two kinds of writing"></p>

**Figure 4.** *Left:* blue, red and green ink over dry yellow ink. *Middle:* pink, blue and orange highlighter over yellow. The tip picks up yellow and carries it on. *Right:* highlighter over fountain pen ink, above, and gel, below.

### 3.5 Pen, paper and light

**Pen.** A nib touches the sheet in a superellipse, round for a ball and nearly square for a broad edge. Pressure spreads a flexible nib and opens its slit. During $`\tau`$ seconds of contact the film grows towards a full depth $`F`$:

```math
\Delta f = (F - f)\left(1 - e^{-k\tau}\right)
```

so slow strokes are darker than fast ones. Pigment in gel ink stays on the surface and covers what is below it.

<p align="center"><img src="figures/pens.jpg" width="100%" alt="The same loops in eight pens"></p>

**Figure 5.** Eight pens repeating one movement.

**Paper.** The surface is a pile of tens of thousands of bent ribbons, drawn once into a repeating tile with 8 µm texels. The height of its bumps, in bands from 32 µm to 4 mm, is fitted to the slopes that Liu and Wong [2020] measured on office paper. The same fibres steer the ink, so a line's ragged edge agrees with the grain around it.

**Light.** Ink is seen through three surfaces: rough paper, a water film, and dried dye.

- Reflections use a GGX microfacet model, lit by one lamp and a photographed room. Bumps too small for a pixel widen the highlight, in the spirit of LEAN mapping [Olano and Baker 2010].
- Light that enters the sheet leaves it a distance $`\rho`$ away, with density proportional to $`e^{-\rho/\ell}/\rho`$. It is sampled exactly by $`\rho = -\ell \ln(1-u)`$. Happel et al. [2010] measured this kind of spread in printing papers.
- How much light from behind crosses the sheet depends on its weight and how see-through it is. Its colour only tints that light.
- Thick dried dye reflects its own colour, as bronzing does in printed ink [Arney et al. 2008].

### 3.6 The hand

A path is cut at its bends into strokes. Each has a lognormal speed curve and starts before the last one ends, which rounds corners and slows the pen in tight bends. Speed and pressure feed the ink model, so shading follows the movement.

For drawings, each stroke is aimed at the next bend and misses. It also strays sideways as a sum of waves along its length $`L`$:

```math
\delta(x) = \sum_{k=1}^{8} b_k \sin\frac{k \pi x}{L}, \qquad b_k \propto k^{-1.5}.
```

We found the exponent in 991 straight edges drawn by 42 people in the DifferSketching data set [Xiao et al. 2022]. The rule fits the typical size of every wave within 9%. How much errors grow with size follows Tu et al. [2012] and AlMeraj et al. [2009].

<p align="center"><img src="figures/drawings.jpg" width="100%" alt="A nautilus shell, a hatched sphere, a teacup and an owl"></p>

**Figure 6.** Drawings made by the simulated hand.

Handwriting uses paths from PenGPT, a small model of pen strokes that runs in the tab. It does not know accents. We write the plain word, read from the model's attention which letter each point belongs to, and place the accent over that letter (Figure 7).

<p align="center"><img src="figures/hands.jpg" width="100%" alt="The words The café's crème brûlée in six hands"></p>

**Figure 7.** Six learned hands with added accents. The model sometimes misshapes or misspells a word, as a few do here.

## 4 Implementation and results

The simulation and renderer are WebGL2 fragment shaders over floating-point textures, in plain JavaScript modules. Even on a full page, only a few cells in a hundred are wet. The graphics card marks wet tiles of 16 × 16 cells and skips the others without reading anything back. The renderer redraws only the part of the picture that changed.

**Table 1.** Time for one frame, simulation and picture together, and memory for the ink and paper. Writing is timed from 6 seconds into a page, and hatching, our densest example, from 42 seconds. Median of seven runs of 60 frames, in Royal blue. Inks that stay wet for longer take up to twice as long. Apple M5 Pro, headless Chromium on Metal, whole page in view.

| Quality | Cells across an A6 sheet | Steps a frame | Picture | Writing | Hatching | Memory |
|---|---|---|---|---|---|---|
| Low | 1024 | 2 | 1386 × 866 | 0.4 ms | 0.3 ms | 0.1 GB |
| Medium | 1536 | 4 | 2040 × 1275 | 0.6 ms | 0.5 ms | 0.3 GB |
| High (reference) | 2304 | 6 | 2800 × 1750 | 1.0 ms | 0.9 ms | 0.7 GB |
| Ultra | 3072 | 8 | 2800 × 1750 | 1.4 ms | 1.3 ms | 1.3 GB |
| Finest | 4096 | 10 | 2800 × 1750 | 1.9 ms | 1.7 ms | 2.3 GB |

**Conservation.** Over 60 simulated seconds of drying at High, the total dye in a test line changed by 3 parts in 10 million.

**Mixing.** On five scans of an ink mixture beside its two ingredients, adding up dyes missed the real colour by 19.7 on average (CIE76, depth fitted). Our rule missed by 7.1. Splitting light into 31 bands would bring that to about 5. For one stroke over another, measured at eight overlaps in two photographs, the two rules did about equally well.

**Saving.** A sheet stores its strokes as well as its ink. A drawing made at one quality can be replayed and saved at a higher one, with finer ink and not just more pixels. A picture can also be saved without its paper, as a PNG with an alpha channel. The grain, feathering and shine stay in the ink. The SVG preview offers the same ways to save: its picture is its light ink drawn at the chosen size, and a drawing kept while it is showing stores the plan rather than simulated ink, so the simulation runs it again if it is opened there.

**Looking inside.** The playground can colour the page by any quantity in the model, such as film depth, flow or settled dye, as in Figure 2.

## 5 Limitations

- **Not validated against photographs of pens.** Parts of the model are fitted to scans and published measurements, as stated above. We have not tested whether people take the result for a photograph. During development one observer chose between versions in blind pairs, which shows preference and not realism.
- **Drawing back can show a line while wet.** On smooth, even strokes the edge of the retreating film can cross the stroke as a faint line for a few seconds. It has mostly gone once the ink is dry.
- **Guessed constants.** What separates rollerball and gel ink from fountain pen ink is largely a guess, as is how easily wet ink smears.
- **Drying is hurried.** Our ink dries sooner than most real ink, to suit an interactive tool.
- **One sheet.** There is no blotting and no bleeding through to a second page.

## Links

The address of the playground always describes what it shows, so it can be copied or written by hand:

- [`#example=owl`](https://public.github.io/pen/#example=owl) opens an example.
- [`#write=Hello+there`](https://public.github.io/pen/#write=Hello+there) writes a text. Write spaces as `+`.
- [`#sketch=flow-field`](https://public.github.io/pen/#sketch=flow-field) opens the Sketch screen with an example, and `#sketch` with the sketch you had open last. The code of your own sketches is not part of the link.
- [`#draw`](https://public.github.io/pen/#draw) opens an empty sheet to draw on. What you draw is not part of the link.

Add a pen, a paper and any settings with `&`, as in [`#write=Hello&pen=teal-red-sheen&paper=smooth-notebook&slant=20`](https://public.github.io/pen/#write=Hello&pen=teal-red-sheen&paper=smooth-notebook&slant=20). Presets are named as in the panel, in lower case with hyphens. Whatever a link leaves out has its usual value, except quality, which stays as it is on each computer. **Copy link** gives the full link for what is on screen.

## Running it locally

There is nothing to install or build. Serve the folder and open it in a browser:

```bash
python3 -m http.server 4747
```

Then go to <http://localhost:4747>. Pick a tool on the left and draw with a mouse, finger or stylus. Handwriting writes your words with the simulated hand, and **Drawings** holds your own drawings and the examples. The sheet is also stored in the browser after each line, and comes back after a reload or a crash. **Sketch** draws with code, as people do for pen plotters: see [the words you can use](docs/sketches.md). SVG files from other programs can be plotted too, from the Drawings screen. Both sidebars slide away with `Ctrl+\`. WebGPU is used when the browser has it, and WebGL2 otherwise. Without either, or on a software renderer, the page falls back to the SVG preview (`Draw with`, under Renderer and quality in the menu of the drawing), which draws the same strokes with filters and a canvas instead of the simulation.

## Tests

The pure parts of the SVG preview, its mapping from millimetres, colours and times, and the choice between backends run under Node's own test runner. There is nothing to install:

```bash
node --test
```

What needs a browser, such as SVG filters and the playground itself, is checked by hand; see the notes in [`test`](test).

## Code layout

**Download SVG** in the playground's Export dialog saves the drawing as one SVG file: the filled strokes, a CSS writing animation timed by the pen's own speed, and the rounded samples in `<metadata>`. The file and its reader are described in [`docs/svg-export.md`](docs/svg-export.md).

| Folder | What it holds | Uses |
|---|---|---|
| [`src/simulation`](src/simulation) | Ink, paper and pens: what happens on the sheet | |
| [`src/renderer`](src/renderer) | Light, reflections and the picture; the SVG preview is in [`svg`](src/renderer/svg) | simulation |
| [`src/hand`](src/hand) | Movement, handwriting and the example drawings | plotter, sketches |
| [`src/plotter`](src/plotter) | The pen plotter: its motion, the SVG reader, and the [sketch language](docs/sketches.md) with its sandbox | hand |
| [`src/sketches`](src/sketches) | The sketches that come with Pen, as text | |
| [`src/presets`](src/presets) | Plain values: default parameters, pens, papers and quality levels | |
| [`src/export`](src/export) | The SVG export and its reader, [described here](docs/svg-export.md) | hand, simulation, presets |
| [`src/playground`](src/playground) | The page: controls, saving and the frame loop | all of the above |

The simulation, renderer and hand take their parameters as arguments. None of them imports a preset or anything from the playground.

## Acknowledgements

Wet Ink is under the [MIT licence](LICENSE). It installs as a package (`npm install github:public/pen`) whose exports are its SVG renderer (`wet-ink/svg`) and its simulation, renderer, presets and hand modules.

Handwriting uses the model and code of [PenGPT](https://github.com/greydanus/pengpt) (Apache-2.0, [licence](src/hand/pengpt/LICENSE)). The sketches Fracture, Hyphae, One breath and Drifting rings are after algorithms by [Anders Hoff](https://github.com/inconvergent) (MIT, [licence](src/sketches/LICENSE-inconvergent)). The room is ["Brown Photostudio 02"](https://polyhaven.com/a/brown_photostudio_02) from Poly Haven (CC0). The statistics of straight lines in §3.6 come from DifferSketching, whose data is for non-commercial research only.

## References

- AlMeraj, Z., et al. 2009. [Automatically mimicking unique hand-drawn pencil lines](https://tobias.isenberg.cc/personal/papers/Meraj_2009_AMU.pdf).
- Arney, J. S., Smith, C., and MacDonald, C. 2008. A gonio-photometric analysis of ink jet bronzing. *NIP24 and Digital Fabrication 2008*.
- Baxter, W., Wendt, J., and Lin, M. C. 2004. [IMPaSTo: A realistic, interactive model for paint](https://gamma.cs.unc.edu/IMPASTO/). *Proceedings of NPAR*, 45–56.
- Berio, D., et al. 2025. [Image-driven robot drawing with rapid lognormal movements](https://arxiv.org/abs/2507.03166). arXiv:2507.03166.
- Chen, Z., Kim, B., Ito, D., and Wang, H. 2015. [Wetbrush: GPU-based 3D painting simulation at the bristle level](https://wanghmin.github.io/publication/chen-2015-wgb/Chen-2015-WGB.pdf).
- Chu, N. S.-H., and Tai, C.-L. 2005. [MoXi: Real-time ink dispersion in absorbent paper](http://visgraph.cse.ust.hk/MoXi/moxi.pdf). *ACM Transactions on Graphics* 24, 3.
- Curtis, C. J., Anderson, S. E., Seims, J. E., Fleischer, K. W., and Salesin, D. H. 1997. Computer-generated watercolor. *Proceedings of SIGGRAPH 97*, 421–430.
- Happel, K., Walter, M., Urban, P., and Dörsam, E. 2010. [Measuring anisotropic light scatter within graphic arts papers for modeling optical dot gain](https://library.imaging.org/cic/articles/18/1/art00061). *18th Color Imaging Conference*.
- Kim, J., Moon, M.-W., Lee, K.-R., Mahadevan, L., and Kim, H.-Y. 2011. [Hydrodynamics of writing with ink](https://doi.org/10.1103/PhysRevLett.107.264501). *Physical Review Letters* 107, 264501.
- Liu, R., and Wong, C.-W. 2020. [On microstructure estimation using flatbed scanners for paper surface-based authentication](https://arxiv.org/abs/2008.13000). arXiv:2008.13000.
- Lu, J., DiVerdi, S., Chen, W. A., Barnes, C., and Finkelstein, A. 2014. RealPigment: Paint compositing by example.
- Olano, M., and Baker, D. 2010. [LEAN mapping](https://userpages.cs.umbc.edu/olano/papers/lean/).
- Tu, H., Ren, X., and Zhai, S. 2012. [A comparative evaluation of finger and pen stroke gestures](https://research.google/pubs/a-comparative-evaluation-of-finger-and-pen-stroke-gestures/).
- Xiao, C., et al. 2022. [DifferSketching: How differently do people sketch 3D objects?](https://chufengxiao.github.io/DifferSketching/)
