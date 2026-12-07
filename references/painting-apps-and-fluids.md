# What painting apps and fluid demos can teach us

7 December 2026. I changed no code and ran no renders. Our code is described as it was that day, including `wicking` ("Ragged edges") from commit `7bb7d76`. I name functions, not lines, because `src/` is moving.

**How sure is each claim?**
- **Documented**: a source says it, and I read that source. The link is next to the claim or in the source's section.
- **Derived**: worked out from a formula or from our code.
- **Inferred**: a source shows it for another material or paper, and I expect it to carry over.
- **Guessed**: no evidence yet.

## Summary

1. **Do not add a velocity field for pen ink.** Motion in a film 20 µm deep dies in about 0.1 ms, so there is nothing to carry from one frame to the next. Our arched film (`SHAPE_FRAGMENT`) already solves the part that matters. A velocity field is worth it only for deep watercolour washes.
2. **Ink on a dark web page needs an opacity for each ink, not a better blend.** Clear dye on black really is almost invisible. Curtis 1997 sets a paint by its colour over white and over black. That is a good control, and gel pens need it too.
3. **Cloudy drying patches may need a wet state with memory.** Chu's thesis uses separate dry, damp and wet states, with a fixed border between wet and damp, for watercolour backruns. We turn film depth straight into shine, which makes soft edges.
4. **Split the sheet into tiles before making it longer.** At Ultra our simulation textures take about 1 GB for one A6 sheet (derived). Most of it is dry.
5. **The best ideas for paper are small rules, not a new solver.** Our new Ragged edges setting already handles the outline. MoXi's ragged *spreading* comes from a hard threshold, with fibres that let ink through. Both fit in our `STEP_FRAGMENT`. Lattice Boltzmann is not needed for writing paper.
6. **No source shows the dark pools and tone steps of real handwriting** (`pen-33`). These ideas may help a little. Measuring the scans is still the right next step there.

## Ranked ideas

Ranked by value for ink on a web page, then by effort. "Method" says whether the source documents the technique. "Gain" says how sure we are that it helps *us*.

| # | Idea | Source | Helps | What changes in our code | Effort | How to check | Method / gain |
|---|---|---|---|---|---|---|---|
| 1 | Opacity per ink, picked as two colours: over white and over black | Curtis §5.1 | `pen-11`, `pen-18` (gel) | A scattering amount per ink in `settings.js`. `shadePaper` returns reflected colour and transmission. Web mode gets a normal see-through layer for the part that scatters. Clear dye stays as it is | 2–3 days | Same gel ink on white, grey and black card: photo against render. Clear inks must not change on white | Documented / derived |
| 2 | Wet, damp and dry states with memory, so a wet patch keeps a clear border while it shrinks | Chu thesis §3.12 | `pen-5` | A cell turns wet above one film depth and damp only below a lower one. Shine in `shadePaper` uses that state in place of one wide `smoothstep` on depth. `coverage` already remembers where film is, but shine ignores it, and it ends only when the film is gone. Raise or lower both limits with paper height | 1 day for a test with today's grain | Blind test of frames during drying, at reading size and close up. Compare with the video named in `pen-5` | The three states, with a pinned wet–damp border, are documented for watercolour backruns. The two limits are my version / guessed for pen ink |
| 3 | Tiles: simulate only wet tiles, keep dry ones in a small display format | WetBrush, IMPaSTo, Adobe's Fresco article | `pen-13`, cost at high detail | Replace the one rectangle from `findWetArea` with a list of tiles. Bake a dry tile into the optics textures. Reload its dye if it gets wet again | 4–6 days | Pictures identical to today. Measure memory and frame time on a long page | Documented / derived |
| 4 | Show Wet, Pause and Dry Now | Rebelle manual | Our own debugging of `pen-5` and `pen-33` | A tint for `water.r` and `water.g` in the renderer. Pause skips `advance`. Dry Now runs the drying steps without drawing | Half a day | Not a looks change | Documented / not a looks change |
| 5 | Fibres that let ink through, behind a hard threshold | MoXi §5.3.3 | Patchy feathering on absorbent paper; what `wicking` leaves of `pen-19` | In the paper part of `STEP_FRAGMENT`, block flow into a *dry* cell until its neighbour is wet enough. Lower that limit along line segments drawn in `PAPER_FRAGMENT` | 1 day | `visual-tests/ink_edges.py`: wobble and spikes on copy paper. Then a blind test against `wicking` alone | Documented / inferred |
| 6 | Dried dye can lift again, by an amount set per ink | Curtis §4.5 | `pen-18` (highlighter smearing, watercolour), crossings | In `STEP_FRAGMENT`, move some `fixed` dye back to `suspended` while a film covers it. Add "Staining" to each ink | 1–2 days | Highlighter over dry ink, and crossed strokes, against photos. Total dye must stay the same | Documented / guessed for crossings |
| 7 | Solve the arch at half detail, keep dye and edges fine | Dobryakov: flow at 128, dye at 1024 | Cost at High and Ultra | `SHAPE_FRAGMENT` runs on a smaller texture. `STEP_FRAGMENT` still moves ink on the fine grid | 1–2 days | `compare-quality.js` and a stroke profile: dye within 2%. Stop if line edges change | Documented for smoke / guessed |
| 8 | A feed with a fast and a slow response to speed | MyPaint's two speed inputs | `pen-42` | `fountain-pen.js` keeps a small ink store at the nib. It empties quickly and refills slowly | 1 day | Dye against speed: real ink varies about 1.5x, ours 3.2x. Finish fitting `feedSpeed` first | Documented as a brush input / guessed as physics |
| 9 | Bind dye by the share of water lost, not by the clock | MoXi §5.4 | Feathered edges that depend less on drying time | Replace the fixed rates in `binding` with water lost this step over water present, plus a small base rate | Half a day | Change `dryingTime` by 2x: the feathered edge should move less. Then compare copy-paper scans | Documented / inferred, small on smooth paper |
| 10 | Extra drying at the edge of damp *paper* | MoXi §5.3.4 | Dark borders on absorbent paper | The film has `edgeDrying`; the paper layer has nothing like it. Add a small loss where flow is blocked | Half a day, after idea 5 | Tone by distance from the edge, copy-paper scans only | Documented / guessed |
| 11 | A chart of every ink over every other ink | RealPigment | Tests `pen-18`, `pen-34` | None. It is a test card: write it, scan it, render it | Half a day | It is the check | Documented for markers and paints / inferred |
| 12 | A separate solver for washes | Curtis, Stam | Watercolour only | A new film mode with velocity and depth, used only by wet brushes | 1–2 weeks | Photos of washes, drips and backruns | Documented / derived |

**Start with 4, then 2.** Both are cheap, and 2 can be judged in a blind test. Idea 1 matters most for the end goal, but needs a decision first: should a *dye* ink stay invisible on black, as in real life, or not?

## Does a velocity field fit our film?

**For pen ink: no.** All numbers here are derived. They use the measured ink in [writing-ink-and-light-in-paper.md](writing-ink-and-light-in-paper.md) (3.8 mPa·s).

| | Pen line | Watercolour wash |
|---|---|---|
| Depth | 20 µm | 0.5 mm, guessed |
| Time for motion to die (depth² ÷ viscosity) | about 0.1 ms | about 0.25 s |
| Against a 17 ms frame | Gone at once | Lasts many frames |
| What sets the flow | Pressure and shape, right now | Also how it was moving before |

Pressure projection also solves the wrong problem:
- It forces as much liquid into each cell as out of it, at a fixed depth. Stam keeps the swirling part of the flow and throws away the part that runs towards or away from a point.
- A drying line needs the part he throws away. Ink runs to the edge because the edge loses water. That flow makes the dark rim.
- The usual way of moving dye in these demos ("look back along the flow and copy") does not conserve dye, and it blurs edges. IMPaSTo chose equal-and-opposite flows instead, as we do.

**Where it would help:** washes, drips, tilting the sheet, blowing, and thick paint pushed by a brush. Even there it must include depth, as in Curtis's shallow-water layer. Copying the flat smoke solver is not enough. Gel and ballpoint need it even less than fountain pen ink.

**Does Stam's stable relaxation matter by itself?** We already use the idea: `SHAPE_FRAGMENT` relaxes towards the arched film and starts from the last answer. For the film it would change little today, because our limits are far away. Paper spread is closer: at Ultra, the notepad look reaches its limit along the strongest fibres.

| At default settings, 60 frames a second | Low | Medium | High | Ultra | Limit |
|---|---|---|---|---|---|
| Film levelling per step | 0.018 | 0.020 | 0.030 | 0.040 | 0.24 |
| `feathering` where paper spread hits its limit of 0.2, between fibres | 0.91 | 0.86 | 0.70 | 0.61 | Cheap notepad uses 0.5 |
| The same, along the strongest fibres of fibrous paper | 0.69 | 0.65 | 0.53 | 0.46 | Cheap notepad uses 0.5 |

- The film limits do not explain differences between quality levels at today's defaults. Something else still might. Run `compare-quality.js` on the current film before ruling anything out.
- It could pay off for strong `feathering`, for `deepFlow`, or to take fewer steps at Ultra.
- An unfinished relaxation loses or creates ink. Use it to find the pressure, then move ink with equal-and-opposite flows.

## Would lattice Boltzmann be better in the paper?

This method stores small packets of liquid moving in nine directions. MoXi uses it for ink in very absorbent Xuan paper.

| | Our capped flows | Lattice Boltzmann |
|---|---|---|
| Looks | Soft fronts today. Can take MoXi's threshold and fibre rules | Branches round obstacles, because liquid keeps its direction |
| Stability | Safe inside the limits | Chu's thesis §3.14 reports it blowing up when pushed fast. He clamps it |
| Cost | One channel for water, four neighbours | Nine numbers per cell: three more textures, each needing a spare, and more passes |
| Fit for sized writing paper | Slow, thick flow driven by pressure: the right equation | Keeps momentum that such slow flow does not have |

**Answer (inferred):** no for writing paper. Take the rules, not the solver. Think again for Xuan paper or ink-wash painting.

MoXi's authors say plain diffusion gives only blurry pictures. That is a fair warning for our paper layer. Idea 5 is the cheap test of whether a threshold is enough.

## Our paper and film rules against Curtis and MoXi

| Rule | Curtis | MoXi | Ours | Gap |
|---|---|---|---|---|
| Edge of the *film* stays put | Wet mask; no flow outside it | No film flow: the surface is only a store | Pin depth from paper height, fibre `grip`, optional drawing back | None. Ours does more |
| Front in the *paper* stays put | Water passes on only above a minimum dampness | Dry cells are fully blocked until a neighbour is wet enough | Soft gate on `resistance`, over a range of 0.15 | **Hard threshold** (idea 5) |
| Fibres steer the front | Paper height only | Texture of light line segments lowers the threshold | `resistance` is smooth 0.2 mm noise, lower on fibres. `wicking` shapes the outline while the nib is down | **Ragged spreading after the nib leaves** (idea 5) |
| Dye already there slows later ink | No | Yes: fixed ink raises both blocking and threshold | No | Try it with idea 5 |
| Dark edge | Extra loss near the edge | Extra loss at blocked cells | Film: yes. Paper: no | Idea 10 |
| Dye settles | Both ways, by density, staining and paper height | By share of water lost | One way, by time | Ideas 6 and 9 |
| Grain in the colour | More pigment settles in hollows | Thesis: faster fixing in hollows when flow is slow | `hollow` darkens at drawing time only | Part of idea 6, for pigment inks |
| Wet paper takes less new ink | No | Yes | Absorption falls as paper fills up; the film refill also stops when full | Mostly covered |
| Smooth edge from a coarse grid | No | Cuts along a curve, then adds roughness | Cut at 0.5 in `shadePaper`, with fibre roughness | None in method; real fibre texture waits for `pen-9` |

By problem:
- **`pen-5`**: idea 2 is the only direct help, and its use for pen ink is a guess. Binding by water lost mainly changes dry ink.
- **`pen-19`**: MoXi adds to `wicking`; it does not replace it. `wicking` makes the outline ragged where the nib touches. MoXi makes the *later spreading* ragged. The votes file for the ragged-edges blind test shows 6 to 0 for ragged, so this is now only for paper where ink feathers.
- **`pen-33`**: nothing here proves a cause for missing dark ink. Lifting old dye could darken borders at crossings (guessed). Making wet paper refuse ink would give paler crossings, so it goes the wrong way.

## Does Kubelka–Munk help?

Kubelka–Munk gives each paint two numbers: how much light it absorbs and how much it scatters. Our dye only absorbs. With no scattering, the formula becomes paper colour times the light that gets through the ink twice (derived). That is our filter model. Ours also has light spreading in paper and reflecting inside it, which Kubelka–Munk leaves out.

| Case | Does it matter? | What to do |
|---|---|---|
| Thin clear dye on paper | No | Keep our model |
| Clear ink over clear ink | No. Absorbances add, as now | Three colour channels are the limit, not the formula. Test with idea 11 |
| Hue changing with thickness (`pen-34`) | It *could* swap red and green: pale colour depends on absorption, dense colour on absorption over scattering | Test the planned surface reflection and dye separation first. The swap shows only on the two smooth papers, which points to the surface |
| Opaque gel, white ink | **Yes** | Idea 1 |
| Highlighter | Not for the glow. Curtis lists fluorescent paint as breaking the model | Keep our emission term |
| Ink over a dark page (`pen-11`) | **Yes, if the ink scatters.** It also explains why clear dye vanishes | Idea 1 |

- This agrees with `research-ideas.md` section 4, which says not to model dye in fibres this way. The new part is only for ink that scatters.
- Chu's thesis §4.2 says the same of watercolour: pigment sits between fibres, so simple subtraction suits it better. Kubelka–Munk suits oil-like paint.

**For web mode (derived).** Ink of reflectance `R` and one-way transmission `T` over a page colour `P` looks like `R + T²P / (1 − RP)`.
- Our multiply layer gives the `T²P` part.
- Our light layer is a difference of display values, worked out against a white page. On black it is far too weak. Example: with `T² = 0.1` and `R = 0.1`, we add 0.14 where black needs 0.35.
- A normal see-through layer handles scattering ink on any page colour. Only the small `1 − RP` term is lost. The browser blends display values, not linear light, so fit the layers for that and check on grey.

## Controls worth copying

| Control | From | Range there | For us |
|---|---|---|---|
| Show Wet: blue tint, darker where wetter | Rebelle | On or off | Yes, idea 4 |
| Pause Diffusion, Fast Dry, Dry the Layer | Rebelle | Buttons | Yes. Fast Dry keeps the paper damp, which is a useful difference |
| Paper presets that set several sliders at once | Rebelle: Hot Pressed, Cold Pressed, Rough, Japanese | List | Yes: Rhodia, Tomoe River, Leuchtturm, copy paper, from our fits |
| Absorbency, Texture Influence, Edge Darkening | Rebelle | 0–10 | We have these. Keep real units where we have them |
| Re-wet | Rebelle | 1–10 | With idea 6, as "Staining" per ink |
| Granulation strength and density | Rebelle | 1–10 | Later, for watercolour and pigment ink |
| Ink colour over white and over black | Curtis | Two colour pickers | Yes, idea 1. Show both swatches side by side |
| Stabiliser with separate strength for slow and fast strokes | Krita 5.3 | Sample counts, plus a dead zone | For freehand writing: slow strokes need more smoothing. Smooth pressure too |
| Any setting driven by pressure, speed, tilt or stroke length | MyPaint, Krita | Curves | Not in the main panel. Too many knobs, and it bypasses the physics |
| Water: low gives a scratchy pen, high spreads | Rebelle ink tool | Slider | Our `flow` and `skipping` cover it |

## What they do for speed

| Trick | Who | Do we have it? |
|---|---|---|
| Coarse flow, fine colour | Dobryakov: 128 and 1024. MoXi: 512 shown at 1,536 | Partly: we sharpen edges when drawing. Idea 7 |
| Work only where something moves | david.li: one rectangle, 60 frames per splat. WetBrush: one window around the brush. IMPaSTo: the brush's rectangle | Yes, one rectangle round all wet ink. It grows to the whole page if two far corners are wet. Idea 3 |
| Tiles | IMPaSTo: 64×64, for undo and redrawing. Adobe describes a tile-based mobile engine | No. Idea 3 |
| Few solver passes, starting from the last answer | david.li: 2. Dobryakov: 20. WetBrush: 6 | Yes, one pass per step |
| Stop when dry | Krita's 2017 engine and Adobe's patents count a wet map down | Yes, by a timer. Reading the real wetness back would stop sooner |
| Pause in the background | Rebelle | Browsers already slow hidden tabs. Check that we do not catch up in one jump afterwards |
| Smaller number formats | MoXi used 16-bit and lost pigment until it rounded values | We use 32-bit. Only display data is safe to shrink without tests |

**Memory (derived):** eight state textures and two shape textures at 16 bytes per cell take 0.12 GB at Low, 0.27 at Medium, 0.60 at High and 1.07 at Ultra. Paper, contact and display textures come on top.

## Sources

Saved in `papers/fluids/` with searchable text, not in git: Curtis, MoXi and its supplement, Chu's thesis, IMPaSTo, RealPigment, WetBrush. Stam was already there.

### Curtis 1997, Computer-Generated Watercolor
[Paper](https://grail.cs.washington.edu/projects/watercolor/paper_small.pdf). Read in full.
- Three layers: shallow water, pigment settling, and water creeping through paper.
- A mask fixes the wet area. Pressure is lowered near its edge, which pulls pigment outwards. They give the same reason as we do for the rim.
- Pigment settles and lifts. Each has a density, a staining power and a granulation value.
- Where damp paper passes a threshold, the wet area grows. That gives branching backruns.
- They say results change with grid size, and it was too slow to paint with live. Do not copy their constants.

### MoXi, Chu and Tai 2005, and Chu's thesis 2007
[Paper](http://visgraph.cse.ust.hk/MoXi/moxi.pdf), [supplement](http://visgraph.cse.ust.hk/MoXi/MoXi_suppli.pdf), [thesis](http://visgraph.cse.ust.hk/MoXi/ChuPhDThesis2007.pdf). Paper read in full; thesis sections 3.12, 3.14 and 4.2.
- **The most useful source for paper.** Its rules are in the comparison table above.
- Line segments alone give spikes shaped like line segments. Extra drying at the border hides that, so try ideas 10 and 5 together.
- It ran at 44 frames a second on a 2004 graphics card.
- Its target is very absorbent paper. How much carries over to sized paper is our question to test.

### IMPaSTo, Baxter 2004
[Project page](https://gamma.cs.unc.edu/IMPASTO/), with corrections to equations 8 and 9. Read: simulation, drying, results and limits.
- For thick paint. It skips the fluid equations: paint under the brush moves at half the brush's speed, plus a push away from pressure.
- Flows are equal and opposite, so paint is conserved. A minimum amount always stays behind, because a canvas that can be wiped clean looked wrong.
- Paint leaves the brush only while the brush moves. Without this it oozes. Our nib is different: a resting fountain pen really does feed ink.
- One wet layer over any number of dry ones. Dry layers are flattened to a colour and a thickness, as in idea 3.

### Stam 2003, Real-Time Fluid Dynamics for Games
Local text: `papers/fluids/stam-2003-fluids-for-games.txt`.
- Made for smoke in games. Stable at any step size, at the price of damping motion too fast.
- Its lasting lesson for us is the relaxation, covered above. It mentions US patent 6,266,071.

### david.li/paint
[Source](https://github.com/dli/paint), MIT licence. No write-up found beyond the README; I read the code.
- A bristle brush pushes colour and velocity into a grid. Then 2 pressure passes, then moving the paint.
- "Fluidity" is just how much velocity survives each step (0.6–0.9).
- No drying, soaking or paper. It is oil paint. It helps us only with speed tricks, and perhaps a later brush.

### WebGL-Fluid-Simulation, Pavel Dobryakov
[Source](https://github.com/PavelDoGreat/WebGL-Fluid-Simulation), MIT licence. I read the code.
- Stam's method plus added swirl, which makes it pretty. Pen ink has no swirl.
- Useful idea: a 128-cell flow carries 1,024-cell colour and still looks sharp.
- It updates the whole screen every frame.

### Krita
GPL: ideas only, no code copied.
- **Watercolour, twice dropped.** A [2013 post](https://krita.org/en/posts/2013/watercolor-brush-set-released/) says the first physics-based engine went because its code could not be maintained. It adds that physical colour mixing turned out not to be what artists wanted.
- A [2017 student project](https://phabricator.kde.org/T6224) built Adobe's polygon method. Its [status report](https://community.kde.org/GSoC/2017/StatusReports/GrigoryTantsevov) says undo was incomplete, and a commit says it was slow. The branch still exists, but the [engine list](https://github.com/KDE/krita/tree/master/plugins/paintops) has no watercolour engine. I found no stated reason.
- **Lesson:** plan undo early. Wet ink makes it hard, because old strokes keep changing.
- The colour smudge engine drags colour along and can keep paint thickness in a separate height map. It has no water.
- Paper textures can act as a height threshold on each brush mark. That suits pencil: only high points take colour.
- The [MyPaint engine](https://github.com/mypaint/libmypaint) offers two smoothed speeds, one fast and one slow. Idea 8 borrows that.
- [Stabiliser settings](https://docs.krita.org/en/reference_manual/tools/freehand_brush.html) are in the controls table.

### Rebelle (Escape Motions)
[Manual 8.3](https://escapemotions.com/products/rebelle/documents/Rebelle_Manual_v.8.3.pdf). Closed source. How its simulation works is **not documented**. A [SIGGRAPH listing](https://history.siggraph.org/experience/rebelle-real-watercolor-and-acrylic-painting-software-by-blaskovic-and-fapso) names its makers and gives no method.
- Best source for controls. Granulation appears as paint dries, with three textures or your own.
- Tilt and Blow move wet paint. Fun for washes, not for pen lines.
- Changing layer dries the old one. That keeps one wet layer, as IMPaSTo does.
- NanoPixel enlarges the finished picture for display and export. Its method is not published. We can redraw from the simulation, so we do not need it.
- Its pigment colours use Mixbox (both say so).

### Adobe Fresco
- **Documented:** Adobe says Byungmoon Kim's "Iris" engine runs Fresco's watercolour and oil brushes. It grew from WetBrush, which needed a desktop graphics card, into a tile-based mobile version ([article](https://research.adobe.com/news/fresco-the-future-of-painting-born-of-a-union-of-art-and-science)).
- **[WetBrush 2015](https://wanghmin.github.io/publication/chen-2015-wgb/Chen-2015-WGB.pdf):** 3D oil paint with particles at the bristles. Thick paint stops quickly, so the grid runs only in a small window round the brush. Watercolour was future work.
- **[Painting with Polygons](https://research.adobe.com/publication/a-procedural-watercolor-engine):** strokes are stacks of see-through shapes whose corners wander over wet areas. Light and sharp at any size, but not physical. Any use in Fresco is **my guess, and I found no proof**.
- **Competitor's opinion:** Nelson Chu, author of MoXi, [argues](https://www.expresii.com/blog/adobes-claim-on-frescos-live-brushes) that Fresco only spreads near the stroke.
- **Pressure and speed:** a search summary of Adobe's help pages lists pressure and velocity sliders, tapered ends and a pressure curve. I could not open those pages. They appear to change size and shape, not ink flow.

### Mixbox 2021
[Site](https://scrtwpns.com/mixbox/), [paper](https://scrtwpns.com/mixbox.pdf).
- Turns a colour into four pigments plus a remainder, mixes those, and turns it back. Blue and yellow give green.
- The paper limits it to evenly mixed *opaque* paint. Clear layers are future work. That is not our case.
- **Licence: [CC BY-NC 4.0](https://github.com/scrtwpns/mixbox), non-commercial only.** Commercial use needs a paid licence. Do not add it.

### RealPigment, Lu 2014
[Project page](https://gfx.cs.princeton.edu/pubs/Lu_2014_RPC/). Searched for the parts we need, not read in full.
- Learns how colours layer from a scanned chart of each over each, including marker pens.
- It assumes one thickness, so it cannot model shading in a line. The chart is the useful part (idea 11).

### Two colour-mixing pages
- [vanity-ibex](https://vanity-ibex.xyz/blog/kubelka_munk_colormixing/): Kubelka–Munk per colour channel with equal scattering, for thick opaque mixes. The author says he is no expert.
- [Denis Amato](https://denisamato.com/en/color-mixer/colour-mixer-science/): explains spectral.js, which rebuilds 38 colour bands from RGB. It says clear layers also need thickness and a base colour.
- Both solve mixing on a palette. We layer clear ink on paper. [spectral.js](https://github.com/rvanwijnen/spectral.js) is MIT, if mixing in a wet wash ever matters.

### Lattice Boltzmann course, SIGGRAPH 2026
[Course page](https://lwkobe.github.io/teachings/lbm-siggraph-2026/). Searched and outlined, not read in full.
- About fast, turbulent flow: smoke, foam, splashes. A word search found nothing on flow in porous material.
- It says speed is limited by memory traffic. A compact form stores about a third as much in 3D. That counts against it for a browser on a laptop.

## What not to copy

| Do not copy | Why |
|---|---|
| Pressure projection and swirl for pen ink | Wrong physics for a thin film, and it removes the flow that makes the rim |
| Look-back dye movement | Loses dye and blurs edges. Our equal-and-opposite flows are better |
| Lattice Boltzmann for writing paper | More memory and a stability risk. The looks come mostly from rules we can add |
| Mixbox | Non-commercial licence, and made for opaque paint |
| Adobe's polygon strokes | Google Patents lists [US8917282B2](https://patents.google.com/patent/US8917282B2/en) and [US8676552B2](https://patents.google.com/patent/US8676552B2/en) as active until 2032. Also not physical |
| Krita or MyPaint code | Krita is GPL. Ideas are enough |
| Edge darkening as a painted effect | We already get it from one flow. A second rule would bring back the old double error |
| Constants from Curtis or MoXi | Tied to their grid, paper and units |
| A long list of 0–10 sliders | Ours should stay real amounts that can be fitted to scans |

**One more patent to know about.** Adobe's [US8296668B1](https://patents.google.com/patent/US8296668B1/en) builds on MoXi's three layers. Its first claim is about a separate paper texture channel that controls absorption. Google lists it as expired for unpaid fees. That status, like the two above, is not legal advice.

## How this fits the current plan

- **Agrees:** fit first, judge against scans, build a paper map, no Kubelka–Munk for dye in fibres.
- **Different: `pen-11`.** Dye ink vanishing on black is correct. The task is to add opacity and choose what dye should do, not only to change the blend.
- **Different: smaller or stable steps** (`research-ideas.md`, idea 2). That advice came before the arched film. The film limits are now far away at default settings, so this is unlikely to change looks there (derived, not tested). Fibrous paper at Ultra does reach the paper limit. Check with `compare-quality.js`.
- **Added: a first test for `pen-5`.** Wet share from paper height still waits for the paper map. Idea 2 can be tried before that, with today's grain.

## Gaps

- **Not documented anywhere I found:** how Rebelle or Fresco's watercolour works inside, or how NanoPixel enlarges.
- **Not opened:** Fresco's brush help pages, which refused automated reading. The full polygon paper; I read its patents instead.
- **Read in part:** the thesis, RealPigment, WetBrush, the 2026 course.
- **Patents:** one search found no patent by MoXi's authors. That is not proof that none exists.
- **MoXi's diagonal threshold** is unclear in the extracted text: it reads "2 σ", but a root sign may be missing. Check the PDF if we ever add diagonal neighbours.
- **No numbers for writing paper.** None of these sources measures thresholds, lifting or binding for fountain pen ink on sized paper. All such values must be fitted to scans.
- **No source covers** gel or ballpoint ink as a liquid, or ink drawn over a web page.
