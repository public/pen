# What the research says we should do next

7 December 2026, for `pen-25`. Line numbers are for commit `df41538`.

**How sure is each number?**
- **Measured**: read from a source we hold, or measured by me on our files. "Read off" means by eye from a chart.
- **Derived**: calculated from a formula or from our code.
- **Guessed**: no evidence. This includes general knowledge with no source here.

I ran no renders and changed no code. Calculations are small Python copies of parts of our shaders.

## Summary

1. **Fit first.** Most of the "half as bright" gap comes from the ink colour we picked, not from the shader.
2. **Biggest mistake: the drying film.** Surface tension heaps dye in the middle of a line and a separate "coffee ring" rule pushes it back out. The two errors partly cancel, so no setting gives the flat tone of real ink. The balance also shifts with the quality level. This is probably behind the judges' top two tells.
3. **Our paper bumps are too big and soft.** Measured office paper suggests a much finer grain. Existing sliders get within 10% at reading size; closer up needs a real map.
4. **Violet where ink pooled does not come out of one dye under our formula.** On Rhodia and Tomoe River, red and green swap order as ink gets denser. A weak coloured surface reflection, or two dyes, could do that.
5. **Nothing we hold shows wet ink under a known light.** Wet-film constants stay guesses until we have such a picture. Section 6 gives starting values.

## The three moves in plateau-advice.md

| Move | Research says |
|---|---|
| 1. Judge against real photos | **Supports.** Fit the colour first, or it swamps every comparison. We have good targets for dry ink at reading size and none for wet ink |
| 2. Physically shaped wet film | **Supports the aim, gives almost no numbers.** Only the optics are covered (OpenPBR app. F). Judges' top tells are in *dry* ink, so work on how the film leaves its dye before how it shines |
| 3. Real paper map | **Supports, and changes its place.** The advice says it "changes nothing at the default view". Measured slopes at 56 to 85 µm are about twice ours, so paper texture matters there too. But existing sliders can cover most of that, so fit them first; the map is for close-ups, edges and mottling |

### Which references can be photo targets

| Reference | Scale | Light | State | Good for |
|---|---|---|---|---|
| Mountain of Ink page scans, same words on four papers | About 58 µm/px if dots are 5 mm apart. An A5 page 2,500 px wide gives 59 | Scanner, unknown processing | Dry | Tone, edges, hue and feathering at reading size. **Best we have** |
| Same sets: back of each sheet | Same | Same | Dry | Show-through. Not used yet |
| Same sets: swabs, splats, large lettering | Not known | Not known | Dry | Order and shape of pooling and sheen, not strength |
| `bruegel-nhd27-multi-light.tif` | **Known.** Its bars (0.681 and 1.180 mm) give about 640 stored px/mm, by eye, so each panel is about 20 x 13 mm. Enlarged about 16 times, so real detail is roughly 25 µm | Many directions, not stated in the file | Dry | Pressed grooves, slopes of old paper. CC BY 4.0 |
| Johnson 2013 raking-light pictures (not downloaded) | **Known**: 10 x 13.5 mm, 6.5 µm/px | **Known**: line light at 25° | No ink | Paper texture close up. Photographic paper |
| NC State height maps (not available to us) | **Known**: 5.38 µm | Not needed | No ink | Best source for move 3. Office paper |
| `lamy-broad-italic.jpg`, Goulet pictures | Not known | Flat, unknown | Dry | Shape of tone steps only |
| `bagasse-*`, `fountain-pen-macro`, `moleskine-quink`, `highlighter`, `iron-gall` | Not known | Not known, at an angle | Mostly dry | Look only |

## 1. Ideas, ranked

Ranked by the judges' tells in `photo-targets.md`, then by gain against effort. Idea 1 is first because the others cannot be judged without it. How other pens differ is **guessed** throughout: no source here covers gel, ballpoint or pencil. Starting values are in section 6.

| # | Idea | Kind | Tells addressed (judges of 5) | Effort | Bead |
|---|---|---|---|---|---|
| 1 | Fit colour, ring and spread to the scans | Parameters | Even spikes (5), halo (4), brightness | 1 day | pen-32 |
| 2 | Film that dries into flat washes with steps | Simulation | Stripe (5), no washes (5) | 3–5 days | pen-5, pen-29 |
| 3 | Paper map with measured slopes | Simulation | Paper grain (5); needed for 4 and 7 | 3–5 days | pen-9 |
| 4 | Edges and feathering follow that map | Simulation | Smooth edges (5), patchy part of spikes (5) | 2 days | pen-19 |
| 5 | Weak coloured surface reflection on every ink | Simulation | One hue (4) | 1 day | pen-26, pen-22 |
| 6 | Decide wet and sheen per cell, then average | Simulation | Reading-size sheen; zoom consistency | 1–2 days | pen-24, pen-28 |
| 7 | Wet share from paper height | Simulation | None yet: wet only | 1 day | pen-5 |
| 8 | Lost bumps become roughness | Simulation | Part of paper grain; gloss at reading size | 1 day | new |
| 9 | Sheen rises, then falls | Simulation | Part of one hue | Half a day | pen-27 |
| 10 | Groove depth per pen | Parameters | None yet | Hours | new |

### 1. Fit colour, ring and spread to the scans (parameters)
- **Change:** ink and paper presets in `settings.js`, found with `visual-tests/fit-to-scan.js`. No shader change.
- **Colour.** The picker `#5650b8` is 0.09/0.08/0.48 in linear light. The scan's median ink is 0.17/0.15/0.70. Our formula turns that picker into 0.08/0.07/0.43; the render gave 0.08/0.07/0.39. So the pick explains most of the gap.
  - Inverting lines 349–351 of `scene-renderer.js` gives about **`#7a73e0`** (derived). Try that first.
  - Later, as a small **simulation** change, `describeInkAbsorbance` should do this inversion, so the picker shows the colour that dries. Today a channel the ink absorbs weakly comes out darker than picked, which dulls vivid inks.
  - The trial in `photo-targets.md` used `#4a44d0` and still had red and green at half of real. This agrees: those channels need a lighter pick too, not only blue.
- **Halo and spikes.** Already shown to be settings: `dyeSplit` 0.85 to 0, and `feathering` 0.5 to about 0.2, on copy paper.
- **Ring.** The trials show `edgeDarkening` alone cannot give a flat line. Fit it, but expect idea 2 to be needed.
- **Paper grain.** Try `toothSize` 0.12 and `tooth` about 0.5 for copy paper (idea 3).
- **Sharpening.** The scans were sharpened, so sharpen renders the same way before fitting edges, rims or grain.
- **Check:** medians within 10% of the scan in all three channels, using `compare-with-photos.py`. Also compare tone by distance from the edge:

| Median green, pixels in from the edge (measured) | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Real, smooth white | 0.199 | 0.116 | 0.151 | 0.148 | 0.145 |
| Ours | 0.199 | 0.083 | 0.074 | 0.077 | 0.070 |
| Real, copy paper | 0.234 | 0.115 | 0.144 | 0.138 | 0.129 |
| Ours | 0.293 | 0.109 | 0.067 | 0.054 | 0.047 |

  Real ink has a dark rim about one pixel wide, then is flat. Some or all of that rim is the scan's sharpening.
- **Cost:** none.

### 2. Film that dries into flat washes with steps (simulation)
- **Problem.** Our range of tones is already right: palest over darkest is 3.2 against 3.4 on smooth paper. The *arrangement* is wrong: gradual, not flat areas with sudden steps.
- **Evidence in our code.** I copied the `STEP_FRAGMENT` film rules to one cross-section of a 0.45 mm line, at our four quality levels (derived). Values are dye at the centre and at the edge:

| | Low, 145 µm cells | Medium, 96 | High, 64 | Ultra, 48 |
|---|---|---|---|---|
| Default paper | 0.53 / 0.80 | 0.65 / 0.95 | 0.71 / 0.84 | 0.75 / 0.81 |
| Smooth paper | 0.52 / 0.80 | 0.64 / 0.94 | 0.76 / 0.76 | 0.88 / 0.71 |
| Smooth paper, ring off | 0.84 / 0.72 | 0.91 / 0.68 | 1.01 / 0.53 | 1.14 / 0.47 |

  - **Pale stripe:** with the ring on, the middle is paler than the edges at most levels.
  - **Airbrush look:** with the ring off, ink heaps in the middle. The trials in `photo-targets.md` saw the same in real renders.
  - **Grid:** on smooth paper, the middle gets 70% more dye on Ultra than on Low. A setting fitted at one level will be wrong at another.
  - Suspects are the speed cap (line 324), the ring drift (333) and the mixing cap (340). The copy has no grain or pen movement, so confirm it in the real simulation.
- **Confirmed in the real simulation** (r119, `visual-tests/compare-quality.js`, 0.45 mm line). Dye within 0.05 mm of the middle of the line:

| | Low | Medium | High | Ultra | Ultra against Low |
|---|---|---|---|---|---|
| Default paper | 0.97 | 1.14 | 1.34 | 1.45 | +49% |
| Smooth paper | 0.96 | 1.17 | 1.46 | 1.68 | +75% |
| Smooth paper, ring off | 1.68 | 1.80 | 1.99 | 2.28 | +36% |
| Absorbent paper | 1.25 | 1.30 | 1.37 | 1.42 | +14% |

  The total dye for default paper agrees within about 1%, so the ink is only arranged differently. Which of the three suspects causes it is not tested yet.
- **Change:**
  1. Make the film flow independent of cell size. Use more small steps, or an implicit step, instead of the cap.
  2. Replace the separate ring drift with one rule: liquid lost at the edge is replaced by liquid from inside, which carries its dye.
  3. When a film gets thin, let it break into pools that keep their outline and leave their dye there. That gives a flat wash with a crisp border.
  4. Let the film the nib leaves depend on speed. Line 379 refills to nearly the same depth everywhere.
- **Source:** none we hold gives rates. Ishida 2020 §2.3 names the standard thin-film ("lubrication") equations, but its own model ignores viscosity. Real examples: `parker-blue` in `papers-and-data.md`, and the Serenity Blue scans.
- **Exposes:** viscosity, surface tension, dye diffusion (ink); absorption rate (paper); film depth against speed (pen).

| | Fountain pen | Gel | Ballpoint | Pencil |
|---|---|---|---|---|
| Viscosity at rest | Low | High | Very high | Not liquid |
| Flows after writing | Yes | Hardly | No | No |
| `liquidShare` | 1 | Low | Near 0 | 0 |

- **Check:** the same line agrees within 5% at all four quality levels, and is flat within 5% from the second pixel inwards, as in the scans. Then count tone steps along strokes in scans and renders.
- **Cost:** more steps only while ink is wet. We use 3.3 to 6.5 ms a frame, so there is room. Measure it.

### 3. Paper map with measured slopes (simulation)
- **Evidence.** Liu and Wong (`nc-state-office-paper`) §VI-B and Fig. 16 measured the tilt of office paper with a confocal microscope. Mean sine of the tilt:

| Pixel size | 169 µm | 85 µm | 56 µm | 42 µm | 24 µm |
|---|---|---|---|---|---|
| Real office paper | 0.04 | **0.078** | 0.11 | 0.14 | 0.205 |
| Ours, default `tooth` 0.35 | 0.026 | 0.037 | 0.043 | not compared | not compared |
| Ours, notepad `tooth` 0.5 | 0.038 | 0.053 | 0.061 | not compared | not compared |

  - 0.078 is stated in the text; the others are read off the chart. Ours are derived, without `fineFibres`, which is off above 50 µm.
  - **Sliders first.** `toothSize` 0.12 (its minimum) with `tooth` 0.49 gives 0.044, 0.077 and 0.101: within 10% from 169 to 56 µm. Our default 0.28 mm grain is more than twice as coarse, which fits the judges' "rippled".
  - **What sliders cannot do:** hold that detail in a 64 µm grid, match slopes finer than a cell, or add flecks and mottling.
  - This is one sheet of office paper. Rhodia and Tomoe River are probably smoother.
- **Fibre shape, missed by our notes.** Marulier 2015 Table 2: fibres are flat ribbons 29 to 36 µm wide but only **4 to 8 µm thick** (maritime pine). Ours are rounded ridges 40 to 250 µm wide.
- **Change:** replace the grain and `fibreLayer` in `PAPER_FRAGMENT`, and `fineFibres` in `scene-renderer.js`, with one tiling map of height and fibre direction at about 8 µm. Without the NC State data, lay flat ribbons of that size at random offline, with clumps and flecks, and adjust until the slope table matches. Give it mipmaps: today `u_paper` has none, so it can shimmer when zoomed out.
- **Exposes (paper):** fibre width, length and thickness; how strongly fibres line up; flattening from pressing; filler that levels the surface; clumping. All pens share it. A pencil needs it most, because it marks only the high points.
- **Check:** the slope table within 15% at four pixel sizes. Then tone variation in bare paper, which is what judges saw: 0.031 to 0.045 in the scans against 0.011 to 0.018 in ours (measured, before matching the sharpening).
- **Cost:** a few texture reads replace many noise calls. Probably neutral; about 22 MB (the advice's estimate).

### 4. Edges and feathering follow that map (simulation)
- **Change:** in `STEP_FRAGMENT`, lines 311 and 349–352, let the pinning depth and spreading depend on fibre direction and local density. In `shadePaper`, lines 271–273, move the edge cut along fibres from the same map, not with separate noise.
- **Why patchy:** lower `feathering` removes most spikes, but what is left is still even. Copy paper has runs along a few fibres and long quiet stretches. Our resistance noise varies over 0.2 mm, so every part of the outline gets spikes.
- **Limit:** a fibre (30 µm) is thinner than a cell (64 µm) and a reading-size pixel (58 µm). At reading size, variation over 0.1 to 1 mm matters more than single fibres.
- **Source:** fibre sizes as above. No source held measures spread along and across fibres.
- **Exposes:** sizing, meaning how strongly paper resists water, and its patchiness (paper); surface tension (ink). Gel and ballpoint barely spread. Pencil does not.
- **Check:** outline roughness against the scans: spread of edge position, and the length over which it varies.
- **Cost:** one or two reads per cell.

### 5. Weak coloured surface reflection on every ink (simulation)
- **Evidence** (measured, red then green against paper):

| Paper | Pale ink | Dense ink | Order swaps? |
|---|---|---|---|
| Tomoe River | 0.230, 0.255 | 0.065, 0.043 | Yes |
| Rhodia | 0.256, 0.277 | 0.066, 0.060 | Yes, slightly |
| Leuchtturm | 0.253, 0.283 | 0.038, 0.049 | No |
| Copy paper | 0.251, 0.284 | 0.043, 0.047 | No |

  One dye under our formula keeps the same order at every density. The two papers that swap are the two where judges noticed this tell.
- **Likely cause:** roughly 2% extra red from the dye's surface, strongest on smooth paper. Rival explanations: two dyes separating, or the scanner's broad colour channels.
- **Support from another material.** NPIRI slide 16, offset print: on uncoated paper a second instrument still read about 3.4/2.0/3.3% in blue, green and red, with the same bronze shape. So more than half the sheen was spread away from the mirror angle. The slide does not name that instrument's geometry. I assume 45° light and 0° view, as in many scanners.
- **Change:** line 452. Give all dried dye a per-channel reflectance from its index n and absorption k: `((n-1)² + k²) / ((n+1)² + k²)`. Scale it by the share of surface covered with dye, and keep strong sheen as the upper end.
- **Exposes (ink):** n and k per channel, or a head-on reflectance colour; share of dye staying on the surface. Dye inks: strong colour, little surface. Pigment gel: more surface, weaker colour. Ballpoint: glossy, resin-like, near 4%. Graphite: grey, much higher.
- **Check:** plot red against green as ink gets denser for scan 6. The render must cross over at about the same place. Then test `dyeSplit` alone; if it crosses too, let judges choose.
- **Cost:** a few operations.

### 6. Decide wet and sheen per cell, then average (simulation)
- **Evidence.** Arney 2008 eq. 2 (inkjet on photo paper): mirror reflection mixes linearly by covered area, `F·ink + (1−F)·paper`. OpenPBR eq. 9–15 also blends finished surfaces, not their inputs.
- **Problem:** lines 294, 433 and 440–442 average first and apply a threshold after. A narrow sheen rim averages to below the threshold and vanishes.
- **Change:** compute `wet`, `dried` and `crust` in `OPTICS_FRAGMENT`, store them and let mipmaps average them.
- **Also test ink colour.** Lines 258 and 349–351 average transmission, then raise it to a power. For dark ink (T 0.05) covering half a pixel that gives 0.15. Mixing finished colours gives 0.50, and complete light spreading in paper gives 0.26 (derived). Which is right depends on how far light travels in paper, which we have no measurement for. The scans show no clear fattening of our edges, so **do not change this without the check below**.
- **Check, no photo needed:** render at 4x zoom, shrink it in linear light, and subtract the normal render. Keep the close-up extras switched off in both. What is left is averaging error. It also tests idea 8.
- **Exposes:** nothing new. It applies to all pens; shimmer and graphite need it too.
- **Cost:** one more small texture.

### 7. Wet share from paper height (simulation)
- **Change:** line 294. Replace `smoothstep(0.01, 0.14, …)` with the share of the map's heights below the liquid level. Fibres then break through a thinning film, and wet islands shrink into the hollows.
- **Number:** fibres are 4 to 8 µm thick, so break-through should start at a film of about that depth. Our film unit is 55 µm, so 0.07 to 0.15 units (derived). Our threshold has the right size, but is not tied to the paper.
- **Exposes:** paper height spread (paper), film depth (pen and ink). Gel stands above the fibres for longer. Ballpoint and pencil never form a film.
- **Check:** wet share against film depth must match the map's height distribution.
- **Cost:** one read. Needs idea 3.

### 8. Lost bumps become roughness (simulation)
- **Problem:** line 243 fades fine slopes out as you zoom out and adds nothing back, so the surface becomes falsely smooth.
- **Change:** store the mean of slope squared in the map's mipmaps, and add the hidden part to α² before line 90. From the Fig. 16b averages and error bars, mean squared slope is about 0.055 at 24 µm and 0.016 at 56 µm. So a reading-size pixel hides about 0.04, an α of 0.2 on its own (derived).
- **Source:** LEAN mapping, identified but not read (section 5). OpenPBR eq. 86 also adds squared roughness.
- **Exposes:** nothing new; it comes from the paper map. It matters most for thin glossy layers such as ballpoint and sheen.
- **Check:** the zoom test in idea 6, at low and high light.
- **Cost:** negligible.

### 9. Sheen rises, then falls (simulation)
- **Evidence:** Arney 2008 Fig. 8, cyan inkjet ink: red peaks at about 11% at 73% coverage, then falls to 6 or 7%. Fig. 5, black: 19% falling to 9%. Edwards Gardens swatches also go nearly black inside the bands. Only the **shape** carries over; pen-ink strength is not measured.
- **Change:** line 442. Multiply `crust` by a falling curve that keeps about half the sheen at the heaviest deposits.
- **Exposes (ink):** peak deposit and share left beyond it. Not needed for ballpoint or pencil.
- **Check:** plot strength against deposit and compare its shape with Fig. 8.
- **Cost:** none. Do it after ideas 5 and 6.

### 10. Groove depth per pen (parameters)
- **Evidence:** the Bruegel file has measured profiles of three lines pressed into paper: 31, 34 and 39 µm deep. Two were measured over 0.44 and 0.68 mm. Tool and paper differ from ours.
- **Change:** `DEEPEST_DENT_MM` is fixed at 0.07. Make it a paper softness in mm, reached by hard ballpoint pressure. A fountain pen should leave much less; gel and pencil fall between.
- **Check:** depth and width of the "dents" shot against those profiles.
- **Done, 7 December 2026 (`pen-81`):** depth was already right (37 µm pressed hard) but the dents looked like a bevel effect. Switching off each part of the shading showed the main cause: grain was faded by 60% inside a groove. In the Bruegel panels it runs straight through. Now only high points are flattened.
  - Those profiles are narrow in the middle: the width at half depth is about 0.35 to 0.46 of the whole, read off the figure by eye. Ours was 0.75 and is now 0.45.
  - Guesses: how much depth varies along a groove, and the share of high points flattened. No open paper we could read gives a pen groove's width or shape. Dellavalle and Frontini 2017 (doi 10.69525/jasqde.242) measured depth for three pens, but only the abstract was open to us.
- **Cost:** none.
- **Embossing tool (`pen-111`), 8 December 2026:** the first version reused the pen's dent at 12 times the depth, and looked like a finger in clay. Now the ball pushes, the sheet and a soft mat push back, and only bending past the elastic limit stays (`src/simulation/bent-sheet.js`). On 80 g paper, pressing 0.35 mm down leaves about 0.19 mm.
  - Sourced: office paper is 0.105 to 0.11 mm thick, and 75 g bond tears at 1.8% stretch one way and 4.7% the other ([PaperOnWeb](https://paperonweb.com/paperpro.htm)). Braille dots are about 0.5 mm high and 1.5 mm wide ([UKAAF](https://www.ukaaf.org/wp-content/uploads/2020/03/Braille-Standard-Dimensions.pdf), from a search summary).
  - Guesses: how hard a hand pushes, how stiff the mat is, the elastic limit, and how easily paper stretches past it. No source gave the depth of a line embossed by hand, and it has not been compared with a photo.

## 2. Important constants

"Should be a setting" marks hard-coded values that differ between inks, papers or pens.

### `src/scene-renderer.js`

| Line | Constant | Belongs to | Research | Status |
|---|---|---|---|---|
| 48 | Wet internal reflection 0.47 | Universal, for water | **Supports**: OpenPBR eq. 127 gives 0.472 | Derived |
| 49 | Dry internal reflection 0.25 | Ink and paper | Silent. A smooth resin would give 0.60. **Should be a setting** for ballpoint and gel | Guessed |
| 50 | Trapped path 3.5 | Universal | **Slightly low**: OpenPBR eq. 122 gives 3.8 to 4.9, depending on dye | Guessed; better value derived |
| 53 | Dry colour dye 1.33 | Should not exist | Silent. Inverting the formula (idea 1) replaces it | Guessed |
| 54–55 | Water index 1.33, reflectance 0.02 | Ink | Supports, for water. **Should be a setting** for gel and oil | Derived |
| 57, 59 | Bulge 0.2 mm, contact slope 1.0 (45°) | Ink and paper | Silent. **Should be a setting** | Guessed |
| 58 | Film unit 55 µm | Pen and ink | Silent | Guessed |
| 60 | Ripple slope 0.17 | Ink | Silent | Guessed |
| 63 | Spreading share 0.5 | Paper | Silent. **Should be a setting** | Guessed |
| 64 | Fluorescent yield 0.95 | Ink | Silent. **Should be a setting** | Guessed |
| 65 | Deepest dent 70 µm | Paper and pen | Measured grooves are 31 to 39 µm. **Should be a setting** | Guessed |
| 90 | Roughness used directly as α | Universal | Fine, but OpenPBR and glTF use α = roughness². Convert published values | – |
| 102 | Room mirrored only below roughness 0.45 to 0.25 | Universal | Silent | Guessed |
| 243 | Fine bumps fade from 15 to 50 µm pixels | Universal | **Contradicts** fading with nothing added (idea 8) | Guessed |
| 289–290 | Dye in hollows: 22, limits 0.35 to 1.8 | Ink and paper | Silent. **Should be a setting** | Guessed |
| 294 | Wet threshold 0.01 to 0.14 | Paper | Right size, wrong basis (idea 7) | Guessed |
| 327 | Damp darkening 0.5 | Paper | Direction supported (OpenPBR §5: water filling gaps darkens), size not | Guessed |
| 369 | Light spread by channel 1.35/1.0/0.75 | Paper | OpenPBR's default is 1/0.5/0.25, a generic material | Guessed |
| 442 | Sheen threshold 0.92 to 1.12 | Ink | **Contradicts** only rising (idea 9) and averaging first (idea 6). **Should be a setting** | Guessed |
| 452 | Dry reflectance 0.04 | Ink | Supports for resin, n 1.5. Dyes can reach 0.1 to 0.2 (Arney). **Should be a setting** | Derived |
| 452 | Sheen `0.02 + colour × 0.3` | Ink | **Wrong quantity**: see section 3 | Guessed |
| 453 | Paper α 0.6, 0.15 at full gloss | Paper | Plausible. No writing paper measured | Guessed |
| 456 | Dried ink α 0.35, crust 0.28 | Ink and paper | Roughly consistent with NPIRI uncoated (45/0 ÷ total about 0.6 gives α near 0.25), if the geometry is as I assume. **Should be a setting** | Guessed |
| 456 | Dried ink α 0.18 at full gloss | Ink and paper | NPIRI coated suggests 0.1 or less, same assumption | Guessed |
| 459 | Light lost to reflection, per channel | Universal | glTF warns this can tint the base the opposite colour. Right for a real dye surface; watch it with strong sheen | – |

### `src/ink-simulation.js`, `settings.js`, `fountain-pen.js`

| Place | Constant | Belongs to | Research | Status |
|---|---|---|---|---|
| sim 14 | Relief 70 µm × `tooth` | Paper | Overall range plausible: NC State quotes over 100 µm for a sheet that is not flat. Mix of sizes needs a finer `toothSize` (idea 3) | Guessed |
| sim 67 | Fibre half-width 0.035 to 0.085 of a cell | Paper | **Contradicted**: several times too wide. **Should be a setting** | Guessed |
| sim 79 | Grain layers 0.5/0.3/0.2 | Paper | Fits office paper within 10% at reading size, but only at the smallest `toothSize` | Guessed |
| settings 123 | Grain size 0.28 mm | Paper | **Contradicted** for office paper: 0.12 fits better | Guessed |
| sim 86–87 | Laid lines 1.1 mm, chain lines 25 mm | Paper | Silent. **Should be a setting** | Guessed |
| sim 92–93 | Permeability and resistance mix | Paper | Silent | Guessed |
| sim 225 | Pinned depth 1.1 | Ink and paper | Silent. **Should be a setting** | Guessed |
| sim 227 | Rim depth 0.3 | Ink | Silent; would go with idea 2 | Guessed |
| sim 229 | Rounding 35 µm | Ink | Silent. Smaller than a 64 µm cell, so the grid interferes | Guessed |
| sim 402 | Extra drying at edges 0.6 | Universal | Silent | Guessed |
| sim 406 | Dye settles below film 0.06, at 7 per second | Ink | Silent. **Should be a setting** for pigment | Guessed |
| sim 412 | Paper dries at 0.15 rate under a film | Universal | Silent | Guessed |
| settings 280 | Absorbance ÷ 0.95 | Should not exist | Replace with the inversion in idea 1 | Guessed |
| settings 292 | Surface tension 0.00018 | Ink | Silent. Includes viscosity and is capped by line 324. **Should be a setting** | Guessed |
| settings 294 | Dye mixing 0.01 mm²/s | Ink | Silent. Small molecules in water are nearer 0.0005 (general knowledge). **Should be a setting** | Guessed |
| settings 105 | Drying time 7 s | Ink, paper and air | A reviewer found smearing up to about 30 s on Rhodia for two other inks: an upper limit for shine | Guessed |
| settings 128 | Light spread 0.025 mm, notepad 0.11 | Paper | Silent | Guessed |
| pen 32–33 | Film 0.35 + 0.75 flow; feed 70 + 90 flow | Pen | Silent. Film depth hardly follows speed | Guessed |

## 3. What our notes got wrong or missed

- **"Ours is half as bright as real ink"** is mainly the colour pick (idea 1).
- **The sheen swatches are not reflectances.** "24% red" is picture brightness against paper, under unknown light. Code line 452 uses it as head-on reflectance. With our light at 46°, sheen shows at about 0.6 times its reflectance; at 74°, about 1.9 times (derived, with no room photo; with one, it depends on the photo). Compare rendered pixels with swatch pixels instead.
- **NPIRI's uncoated curves were left out.** We noted only coated paper. Uncoated is closer to ours, and its sheen is mostly spread out, so it is visible away from the mirror angle.
- **NC State was listed only as a possible map.** Its slope-by-scale chart is usable today without the data.
- **Marulier's fibre thickness** (4 to 8 µm) was missed; only the width was noted.
- **The Bruegel file has a scale and groove depths**, though `sources.md` says the scale is not stated. But it is a figure enlarged about 16 times, so its normal maps are too coarse for an 8 µm paper map. Its two maps also disagree on slope by about 2.5 times, so I did not use them.
- **The plateau advice** says the paper map changes nothing at the default view. The slope data suggests it does.
- **Arney's peak comes before full coverage** (about 73% for cyan), so a thick pool is not needed for sheen in that ink.
- **The trapped-light part is sound.** OpenPBR appendix F gives the same formula, and blind tests preferred it.

## 4. What not to pursue

| Idea | Why not |
|---|---|
| Thin-film interference, including Kneiphof's room-light version | Belcour and Barla assume a flat, even, clear film. Ours is uneven and absorbing. Arney explains bronzing without it |
| Ishida's soap-film model | Film in air, ignores viscosity, 0.06 to 9 s a frame |
| Full spectral rendering | Ink spectra are unknown, so it adds cost without accuracy |
| Measured reflection tables at run time | Dupuy and Jakob's samples have no ink and no fine detail. Useful for checking only |
| X-ray fibre scans, tearing, stretching and foam papers | Wrong scale or subject |
| Dye mixed into fibres (Kubelka–Munk) instead of a filter on top | I tested it on our scans. It fits Serenity Blue slightly better, but the filter model was steadier across 14 inks. Not proven |
| Gloss values from the photo-paper CSV as our roughness | Coated photo paper, and the file does not say how gloss or roughness was measured |
| Higher `tooth` alone to match measured slopes | Makes large bumps too strong. Reduce `toothSize` with it |
| More tuning of sheen or wet edges by eye | No target with known light |

## 5. Gaps

"Found" means identified by web search and **not read**.

| Question | What would answer it |
|---|---|
| Wet ink under known light | One phone photo from above: a wet line, a ruler, one lamp at a measured height, repeated every 5 s. Nothing else fills this |
| Line width and film against pen speed | Found: Kim and others 2011, [Hydrodynamics of writing with ink](https://dash.harvard.edu/entities/publication/9737d720-64cc-419a-9dbd-d792fe19725f). Tube pen on tiny pillars, compared with theory |
| Soaking in against evaporation | Found: [Oko and others 2011](https://library.imaging.org/jist/articles/55/1/art00002), tiny water drops. The summary says evaporation dominates on uncoated paper, and soaking in on coated. Drops are far smaller than a pen line |
| How far light spreads in paper | Found: work by Happel and others, [CIC 2010](https://library.imaging.org/cic/articles/18/1/art00061). Or photograph a sharp black edge printed on each paper |
| Real paper height map | Ask the NC State authors for the data and a licence. The paper says it is public; I found no download page |
| Writing-paper texture | Johnson 2013 pictures at PaperTextureID.org (not checked), though for photo paper. A flatbed scanner also works: NC State scanned each sheet in four directions |
| Roughness and gloss of writing paper | EPFL material database: has paper samples (`sources.md` M3). Not in the PDFs we hold |
| Filtering bumps | Found: Olano and Baker 2010, [LEAN mapping](https://userpages.cs.umbc.edu/olano/papers/lean/) |
| Reflectance of dried pen ink (n and k) | Measurement with gloss included and excluded on a swatch. No source known |
| Gel, ballpoint, pencil | No source held; section 6 has guesses. Each needs its own target pictures and viscosity, film depth and reflectance |

### Not read in full
- **OpenPBR**: references and appendices A to D.
- **Ishida**: after §3.1.
- **Marulier**: about the last 60%; searched only.
- **Johnson**: the end, including its appendix list.
- **Morais, Krasnoshlyk, Wagner, texture sorting 2018**: searched for wetting, roughness, gloss and size only.
- **Paper stretching 2017**: its text file is garbled. Not read.
- **Dupuy and Jakob supplements**: names and some plots. Kneiphof: nearly all.
- **Belcour and Barla code**: not opened. X-ray `.raw` scans: not opened.
- **Bruegel file**: header, small crops and one enlarged strip of the normal maps.
- **Mountain of Ink**: 14 pictures of one ink and 25 others viewed small, out of 19,005 files. Page scans of four papers and 14 further inks measured by script.
- **Photos folder**: viewed as one contact sheet, not at full size.
- **Videos**: not watched; notes only.

## 6. Starting values for missing parameters

**Every number here is an educated guess from general knowledge, not a source.** Use them as starting points for fitting, with wide limits. Replace each one once a measurement or photo fit exists.

### By pen and ink

| Parameter | Fountain pen | Gel | Ballpoint | Pencil |
|---|---|---|---|---|
| Viscosity after writing, mPa·s (water is 1) | 1.5 | 1,000 | 10,000 | none |
| Surface tension, mN/m | 45 | 40 | 40 | none |
| Wet film on paper, µm | 20 (10–50) | 4 (3–8) | 0.6 (0.3–1.5) | none |
| Same, in our film units of 55 µm | 0.36 | 0.07 | 0.01 | 0 |
| `liquidShare` | 1 | 0.3 | 0 | 0 |
| Dye or pigment spread in liquid, mm²/s | 0.0004 | 0.00001 | 0 | 0 |
| Visible wetness, s | 10 (5–20) | 3 | under 1 | 0 |
| Share of colour left on the surface | 0.2 | 0.7 | 0.6 | 1 |
| Head-on reflectance, dry | 0.04, plus 0.02 in the sheen colour | 0.04 | 0.045 | 0.12, grey |
| Roughness α, dry, on plain paper | 0.35 | 0.4 | 0.25 | 0.3 |
| Groove depth, µm | 3 | 10 | 30 | 15 |
| Marks only the paper's high points | Barely | Slightly | Partly | Mostly |

- Film depths come from rough writing distances per refill: volume ÷ (length × line width). Those distances are guesses too.
- Our fountain pen film is about 42 µm, at the top of its range. Try 20 µm **with the dye doubled** to keep the colour.
- Viscosity cannot simply scale `surfaceTension` today, because line 324 caps the speed. That needs idea 2.

### By paper

| Parameter | Copy paper | Rhodia | Tomoe River |
|---|---|---|---|
| `toothSize`, mm | 0.12 (derived, idea 3) | 0.12 | 0.12 |
| `tooth` | 0.5 (derived, idea 3) | 0.25 | 0.15 |
| `absorbency` | 0.6 (trial in `photo-targets.md`) | 0.12 | 0.06 |
| `feathering` | 0.2 (same trial, rounded) | 0.04 | 0.02 |
| Angle where a drop meets the paper | 60° | 75° | 75° |
| Surface roughness α | 0.6 | 0.45 | 0.4 |
| How far light spreads inside, mm | 0.06 | 0.05 | 0.03 |

**Other fixed values worth exposing:** internal reflection of dry ink 0.25 for dye in fibres, up to 0.6 for a smooth layer on top (0.6 is derived). Sheen left at the heaviest deposits: 0.5, from the shape of Arney's curves.
