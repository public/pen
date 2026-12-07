# Paper surface and fibres: data, numbers and methods

7 December 2026, for `pen-9`. No project code changed; no textures or data sets downloaded. One small numerical trial was run outside the project.

**How sure is each claim?**
- **[R]** read in the source's own text, or in our notes and code. I read the relevant passages and tables, not every paper in full.
- **[S]** from an abstract, a search summary, or an automatic summary of a page. Check before relying on it.
- **[I]** my inference or arithmetic, including the trial. Verdicts are [I].

## Summary

1. **No ready-made map found.** Nothing I could open offers measured height of writing paper, at 2 to 20 µm over several millimetres, with an open licence. The search was brief.
2. **The best data is still NC State's** (office paper, 5.38 µm, nine patches of 17 mm). The paper says it is public [R]. I again found no download page or licence.
3. **There are enough numbers to generate a map**, but no measured correlation length, and little on fibre direction in writing paper.
4. **A quick trial is encouraging, not proof.** Fibres laid down offline match office paper's slopes within 13%, after squashing the height to about 0.3. Plain blurred noise comes within 24%, so matching slopes does not show that a map looks like paper.
5. **One raking-light photo does not give height.** Use it to check a map, not to make one.

**Recommendation:** generate the map, but first test offline whether fibres look better than noise with the same slopes. Details at the end.

## Later: read from Alex's downloads (7 December, evening)

These replace the rows below that say a page or PDF could not be opened. All [R] unless marked.

- **Meshy textures: 31 pictures, none usable as a surface map.** They are single colour pictures, 2048 pixels on the long side, with light and shadow already in them. No height or normal maps, no scale. Seven are one surface in different colours (aged parchment, blue, cream watercolour, mint, pink watercolour, white textured, yellow; grey versions match at 0.97 or better). Four more are another (grey recycled, natural washi, pink recycled, sage). So the names do not describe real papers, and "washi" matches "recycled". At most, they suggest looks: flecks, long fibres, laid lines. Kept in `data/meshy-paper-textures/`.
- **SLU PDF is Aronsson's 2002 thesis**, the summary part, without its nine papers. Relevant sections read. It digitised one small sheet by slicing: 0.7 x 0.7 x 5 µm voxels, 102 slices, so about 0.5 mm deep [I]. Too small for a surface map, and no data link seen. Useful: spruce and pine fibres average about 4 mm long and 10 to 60 µm across; about 1 µm is needed to tell fibres apart; most fibres lie roughly along the direction the machine ran, set by the speed difference between wire and pulp; fibres clump, and measuring that takes decimetres of paper. `checks/laid_fibres.py` should therefore have a main direction and clumps.
- **A lead from the thesis:** Hansson and Johansson (1999) measured the surface height of 5 x 5 mm paper samples from pictures. The right size for us. Not looked for yet.
- **Fiberpose** ([try it](https://huggingface.co/spaces/vikba/fiberpose)): finds fibres in a microscope picture and gives width, direction and pore size. It runs on an ordinary computer, code GPL-3.0. Its example pictures come from papers on spun fibres and collagen, not paper. It makes no surface and does not measure height. Good for checking fibre width and direction in our generated sheet against a microscope picture of real writing paper, which we do not have yet. Not run.
- **The rock carving and electron microscope papers** are now in `papers/paper/`. Only the first pages were looked at again; the verdicts below stand.
- **21 more texture sets (ambientCG and patternpanda): no height map we can use, but two flat scans with a known scale.**
  - **Height maps:** none states a physical size or a height in µm. Where the fine grain shows, height mostly follows the colour picture: correlation is +1.00 for ambientCG's Paper001, +0.95 for Paper002 and -0.99 for Paper006. So dark specks become pits or bumps [I]. patternpanda's are blurred or hold only large waves, and printed grid and ruled lines become grooves (`paper-6`, `paper-rough-17`). Paper003 and Paper005 are creases.
  - **Cardboard002 and 004 are computer-made**, per ambientCG. 004 draws separate fibres in its height map, over corrugated ridges. They are long, smooth and evenly spread, so it is not evidence of real paper [I]. It does show the look we should avoid.
  - **Worth keeping: Paper001 and Paper002, flat sheets tagged 600 dpi, so 42 µm per pixel.** Paper002 names its scanner (Canon MG5200); Paper001 has only the dpi tag. Paper001 is white paper, 115 x 68 mm, and looks lit from one side [I]. Its brightness varies by 1.4% of the mean (raw pixel values, middle 59 mm), and stays alike further across than down (0.55 against 0.23 at 85 µm). Paper002 is brown packaging paper with flecks, 141 x 181 mm. Paper type, light angle and any retouching are not stated. Use the PNG of Paper001: the "4K" JPG is the same picture enlarged, and its dpi tag is then wrong.
  - **Use:** compare our bare paper with Paper001 at default zoom (58 µm per pixel). It is too coarse to show fibres (19 to 36 µm wide), so it cannot settle the close-up question.
  - **Terms:** ambientCG is CC0. patternpanda is CC BY 4.0, so credit Andreas Siess if used; only the seven `paper-rough` zips name that source, and the other seven are assumed to match [I]. Both scans and the contact sheets are in `data/paper-scans-600dpi/`. The rest stays in Downloads.

## Our bare paper against a real sheet, at reading size (7 December, evening)

All [I], measured with `checks/bare_paper.py`. The real sheet is ambientCG's Paper001 (42 µm per pixel). Ours was drawn at the same scale, white, lit from the top at 55°. Brightness is linear, and changes wider than 5 mm are removed. The picture is `data/paper-scans-600dpi/ours-against-paper001.png`.

| Brightness variation, % | At 58 µm per pixel | Waves 0.1–0.2 mm | 0.2–0.4 | 0.4–0.8 | 0.8–1.6 | 1.6–3.2 |
|---|---|---|---|---|---|---|
| **Real sheet** | **2.95** | 1.43 | 1.85 | 1.49 | 1.11 | 0.64 |
| Default (`tooth` 0.35, `toothSize` 0.28) | 0.75 | 0.37 | 0.38 | 0.43 | 0.26 | 0.11 |
| Fine grain from idea 3 (0.49, 0.12) | 1.02 | 0.49 | 0.76 | 0.48 | 0.19 | 0.08 |
| Roughest, fine (1.0, 0.12) | 2.02 | 0.84 | 1.57 | 1.00 | 0.39 | 0.16 |
| Roughest, middling (1.0, 0.2) | 2.00 | 0.64 | 1.33 | 1.27 | 0.59 | 0.24 |
| Roughest, default grain (1.0, 0.28) | 1.88 | 0.53 | 1.04 | 1.26 | 0.75 | 0.33 |
| No relief, only our camera noise | 0.43 | 0.34 | 0.17 | 0.09 | 0.05 | 0.02 |

- **Ours is too even.** The default varies about a quarter as much as the real sheet. With light at 45° it is 1.06%, about a third.
- **Ours has too few sizes of bump.** Real paper has fine grain and soft patches 1 to 3 mm wide together. One `toothSize` gives one or the other, so the sliders cannot match it. This is the firmer finding, because it depends less on the light.
- **So idea 3's sliders are not enough**, although they fit office paper's slopes. They make the grain finer but lose the patches.
- **Do not set `tooth` from this.** The lamp's angle and softness, any sharpening and the kind of paper are unknown, and all change the contrast. It is one sheet.
- **Not separated:** patches may be relief or uneven tone. One picture cannot tell them apart.

**Bug found (`pen-64`).** `reliefShadow` in `scene-renderer.js` returns full light as soon as the light is above 45°, though the softened shadow is not yet zero there. It leaves a line across the sheet, with a step in brightness of about 3.6%. Seen with the "Cheap notepad" paper at the default light (46° in the middle of the page, lower at the far side).

## The sources given

| Source | What it is | Scale | Height measured? | Licence | Verdict |
|---|---|---|---|---|---|
| [Meshy paper textures](https://www.meshy.ai/textures/paper) | Texture library. Some are AI-made, others come from ambientCG; each page says which [S] | Not established | No evidence of it | CC0 [S] | **Skip.** Decoration. Page refused access |
| [A23D Textured Paper](https://www.a23d.co/texture/texturedpaper-1006519) | A texture for 3D work, going by its address | Not established | Not established | Not established | **Skip** unless its page states size and how height was made. Page refused access |
| [Fiberpose](https://arxiv.org/html/2611.22953v1) | Finds fibres in microscope pictures; gives width and direction. Tried by eye on wood-pulp paper and eucalyptus pulp [R] | Pixels only [S] | No, 2D [S] | Code GPL-3.0 [S]. Training data on request [S] | **Borrow later**, to measure fibre direction in a picture of real paper |
| [SLU PDF](https://research.slu.se/files/19292820/fulltext.pdf) | Probably Aronsson's 2002 thesis on 3D fibre measurement in digitised paper, matched by title only [I] | Not read | Not read | Not read | **Undecided.** Blocked by a bot check |
| [3D surface topography extraction](https://arxiv.org/html/1504.08308v3) | Separates fine relief from overall shape, on **rock carvings** [R] | Finer than 0.1 mm [R] | Yes, of rock [R] | No data release found | **Borrow one idea:** subtract a blurred copy to remove sheet waviness. Nothing on paper |
| [NFH-SEM](https://arxiv.org/html/2508.04728v2) | 3D shape from electron microscope pictures: 37 views, five pictures each [S] | Objects of about 40 to 300 µm [S] | Reconstructed | Code and data on GitHub; data licence not stated [S] | **Skip.** Far too small an area. Poorly conducting samples can charge and spoil it [R]; paper is one [I] |

### The X-ray scans in Downloads: still no use
They match [Zenodo 1445320](https://zenodo.org/records/1445320) by file name: **single bonds between two pulp fibres**, CC BY 4.0 [S]. At 0.065 µm per voxel and about 1,000 voxels [R], each is about 65 µm across. A fibre is 800 µm long or more.

I could not read the SLU methods, but they could not change this: no method can recover a sheet that was never scanned [I].

## Other data checked

| Data | Why not |
|---|---|
| [Neumann 2021](https://www.mathematik.uni-ulm.de/stochastik/personal/schmidt/publications/calendered_paper.pdf), X-ray scans of real sheets | **Right kind:** 0.65 µm voxels, 150 volumes, 2.9 cm² in all [R]. But unbleached 100 g/m² paper without filler, and I found no download. |
| [HP Labs 2014](https://scitepress.org/Papers/2014/46909/pdf/index.html), 22 papers, 264 surfaces | About 3.2 µm per pixel, 4.8 mm field. Height worked out from several lights. No data release stated [S] |
| [Hannover microscope height maps](https://doi.org/10.15488/14845) | CC BY 4.0, measured height, "various materials". Paper not mentioned [S]; full list not opened |
| PaperTextureID.org (Johnson 2013) | The site returned an empty page. Its pictures have one light direction [R], so no height |

## Measured numbers

| Quantity | Value | Paper or pulp |
|---|---|---|
| Fibre width | 18.8 µm | Eucalyptus pulp [R, Morais 2020] |
| | 29 to 36 µm; spread 9 to 16 | Pine, laboratory sheets [R, Marulier 2015] |
| Fibre thickness | 4 to 8 µm | Same pine sheets [R] |
| Fibre length | 0.69 mm mean, 0.80 mm weighted by length | Eucalyptus [R] |
| Curl | 8.6%; 37% of fibres kinked | Eucalyptus [R] |
| Fine fragments | 16% by area | Eucalyptus [R] |
| Weight of one fibre layer | 5 to 10 g/m² | General [R, Niskanen 1997] |
| | 5.1 g/m² | Eucalyptus: 0.0956 mg/m ÷ 18.8 µm [I] |
| Fibre layers in 80 g/m² | About 16, fewer with filler | [I] |
| Sheet thickness | 90 and 110 µm, at 70.5 and 80.3 g/m² | Uncoated printing and writing paper [R, Lee 2023] |
| Air in the sheet | About 50% | Same papers, from density, ignoring filler [I] |
| | 43%; 34% after pressing between steel rolls | Neumann's 100 g/m² paper [R] |
| Pore size | From about 1 µm to 50 µm and beyond | Paper in general [R, Neumann]. No distribution for writing paper |
| Direction: long ÷ short axis of a spreading spot | 1.1 to 2.0 | Softwood pilot-machine sheets [S, [MDPI 2024](https://www.mdpi.com/2079-6439/12/7/56)] |
| Roughness Sa / Sq, whole scan | 2.3 / 2.9 µm | Copy paper, 50 mm scan, 5 µm steps, keeping 0.03 to 5 mm [S, [Nanovea](https://nanovea.com/a-better-look-at-paper/)] |
| Roughness Sa / Sq, 2 mm piece | 2.5 / 3.2 µm | Same, waviness above 0.25 mm removed [S] |
| Correlation length | **Not found** | |

**Cautions**
- **Nanovea sells the instrument.** Its note is not peer reviewed.
- **Don't use Lee's roughness as a target.** Two 80 g/m² papers gave 2.66 µm (2023) and 0.99 µm (2026) [R]. The 0.5 mm tip [R] bridges the hollows between fibres [I].
- **About 20 mm² is needed** to capture local variation in Neumann's paper [R]. A 2048-texel tile at 8 µm covers 268 mm² [I].

## Getting height without buying a microscope

| Method | What it gives | For us |
|---|---|---|
| One raking-light photo | Mostly slope along the light, mixed with paper tone [I] | A check only. This undermines the one-day test in `plateau-advice.md`, which uses its brightness as height |
| Four or more photos, light moved round a fixed camera | Slope both ways, then height by adding slopes up. Errors grow over long distances [I] | **Best if we ever get equipment.** [Azhar 2015](https://www.scitepress.org/Papers/2015/53593/53593.pdf) did it on paper with a microscope, one LED and a 4 x 3 mm view at 1280 x 960 [R], about 3 µm per pixel [I]. Light position mattered more than number [R]. No independent height check [S] |
| Flatbed scanner, sheet turned four ways | Slope both ways at 85 µm | Too coarse. Matched a confocal microscope at only 0.36 and 0.30 correlation, 0.44 and 0.40 after sharpening [R, NC State] |

Five optical methods agreed on rough grades such as office paper, but not on smooth ones [S, Mettänen and Hirn 2015]. Expect less certainty for Rhodia or Tomoe River [I].

## Generating a map

**A published recipe exists.** Niskanen 1997 (["KCL-PAKKA"](https://bioresources.cnr.ncsu.edu/wp-content/uploads/2020/03/1997.2.1273.pdf)) drops straight fibres one by one on a repeating 10 µm grid, 1 cm wide. Each lies as low as it can, but may only step up or down by a set share of its thickness between cells [R]. It tiles, but ignores clumping, and its top is like unpressed paper [R].

**My trial [I]** (`checks/laid_fibres.py`, then `checks/laid_fibres_fit.py`). An 80 g/m² sheet, 6.1 mm wide at 8 µm, with gently curved ribbons 5 µm thick. Height was then multiplied by one number, fitted to the slopes.

| | 24 µm | 42 µm | 56 µm | 85 µm | 169 µm | Height factor | Sq, 0.03–5 mm |
|---|---|---|---|---|---|---|---|
| Real office paper (idea 3) | 0.205 | 0.14 | 0.11 | 0.078 | 0.04 | | 2.9 (another copy paper) |
| Short fibres, 19 µm wide | 0.217 | 0.149 | 0.109 | 0.071 | 0.041 | 0.27 | 5.9 |
| Long fibres, 30 µm wide | 0.178 | 0.140 | 0.111 | 0.077 | 0.045 | 0.31 | 6.2 |
| Blurred noise, no fibres | 0.155 | 0.141 | 0.124 | 0.092 | 0.040 | fitted | 4.4 |

- **Unsquashed, it fails badly:** Sq of 20 to 25 µm, and slopes about three times too steep. Pressing, filler and fines must be modelled, not only fibres.
- **Squashed, its Sq is still twice copy paper's.** The two targets come from different sheets and instruments, so expect some mismatch.
- **Limits:** one random sheet each (16 and 11 layers), real slopes mostly read off a chart, pixel sizes rounded to 8 µm, bending limit and size spreads guessed.

## Recommendation for pen-9

**Generate the map. Don't wait for real data, and don't start the shader work yet.**

- **Default zoom:** the advice says a map changes nothing there. Idea 3 says slopes there are about half of real, but two existing sliders fix most of that (`toothSize` 0.12, `tooth` about 0.5). So try the sliders first. The map has to earn its place close up, at ink edges, and later for pencil.
- **Real data:** Alex could email the NC State and Neumann authors, asking for files and a licence.

**First step (about a day, offline):** turn the recipe into a script in `references/checks/`. Add pressing, filler in the hollows, short fragments and clumping. Aim for the slope table within 15% and Sq of 2.5 to 3.5 µm **together**. Save height and top-fibre direction.

**Cheapest test that could prove this wrong (hours, before any shader change):**
1. Make blurred noise with the same slopes and Sq as the fibre tile.
2. Shade both with the same light, at about 6.5 and 58 µm per pixel.
3. Alex picks blind which looks more like paper, over several random crops. Include identical pairs.

If fibres do not win at 6.5 µm, tuned noise is enough for bare paper, and ink edges need their own test. If they win only there, keep `pen-9` as close-up work, behind anything visible at reading size.

This shows which looks better, not which is true. I found no close-up of bare writing paper with known scale and light in our notes.

## Could not be opened
- Meshy and A23D pages: access refused.
- SLU PDF: bot check.
- Mettänen and Hirn 2015: bot check. Search summary only.
- [Aslannejad and Hassanizadeh 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC6961467/), **pores in uncoated paper at 0.9 µm**: CAPTCHA, and the university copy failed. The best next read for pore sizes; a person can open it.
- A 2019 theory linking roughness to fibre size (doi 10.1007/s10853-019-04193-1): sign-in redirect.
