# Papers and data downloaded by Alex, 7 December 2026

Text of the papers searched for what we need, not read in full. The files are in `papers/paper/` and `data/`, apart from the `.raw` scans, which are still in Downloads.

| File | What it is | Use to us |
|---|---|---|
| `marulier-2015-paper-xray.pdf` | X-ray scans of model papers (maritime pine) | Fibres about 30 µm wide (mean 29 to 36), about 2 mm long in its model |
| `morais-2020-eucalyptus-fibres.pdf` | Eucalyptus fibres for tissue paper | Fibres 18.8 µm wide, 0.80 mm long |
| `johnson-2013-photo-paper-raking-light.pdf` | Photographic papers lit from 25° | Pictures of 10 x 13.5 mm at 6.51 µm a pixel, offered at www.PaperTextureID.org (not checked). Real texture under known light |
| `photo-paper-gloss-roughness.csv` | 6,898 photographic papers: roughness, gloss, thickness | How gloss falls with texture: median 42 gloss units for smooth, 5.6 for rough. Coated photo paper, not writing paper |
| `photo-paper-texture-sorting-2018.pdf` | Sorting those papers by texture | None |
| `krasnoshlyk-2018-paper-tearing.pdf`, `paper-stretching-xray-2017.pdf`, `wagner-2024-pulp-fibre-foam.pdf` | Paper tearing, paper stretching, fibre foams | None |
| `2017*_*.raw` (six, 7.2 GB), `fibre-contact-scan-script.m` | X-ray scans with 0.065 µm voxels, going by the script | None: each covers about 65 µm, one cell of our ink grid |

None covers ink flow, wetting or drying.

Our drawn fibres (`fibreLayer` in `src/simulation/ink-simulation.js`) come out roughly 40 to 250 µm wide, so most are several times wider than real ones.
A grid cell is 64 µm, so real widths would have to be drawn in the shader.

## Mountain of Ink blog pictures

`samples/mountain-of-ink/images/<post>/`, downloaded by Alex: 41,044 pictures, complete on 7 December apart from one that failed.
The blog's copyright: use for comparison only, and keep them out of git.

Reviews follow a pattern, though the numbers shift by one between older and newer sets. Seen so far: two blues close up, one full set.
- Large lettering, a swab and ink splats, on paper with printed dots.
- The same words in five nibs on Rhodia, Tomoe River, Leuchtturm and copy paper, with the back of each sheet.
- On the Rhodia page: crossed lines, water drops, and lines smeared after 5 to 40 seconds.
- Flat and dry, so no help with wet shine. The dots give the scale if they are the usual 5 mm (about 17 px/mm for the largest scans).

What `parker-blue` shows (`park-blue-2`, `park-blue-5`):
- **Wet ink runs into the stroke it meets.** In the lettering's "k", dark ink from the stem runs into the paler arm and stops at a ragged front.
- **Dye gathers at that front**, as a thin red-purple line inside the letter, not only along its outside edge.
- **Darkness changes in steps** with fibre-sized ragged borders, fairly even in between.
- **Fine lines cross without a blob**: a small, slightly darker square, no wider than the lines.
- **It still smears at about 30 seconds on Rhodia**; the reviewer marks 40 as dry. Sapphire Blue is the same. Our royal blue has a drying time of 7.
  Smearing lasts longer than visible wetness, so this is an upper limit for the shine.

The lettering's strokes are several mm wide, so its fronts travel further than they would in a 1 mm pen line.
