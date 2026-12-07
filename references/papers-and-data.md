# Papers and data downloaded by Alex, 7 December 2026

Text of the papers searched for what we need, not read in full. The files are in Downloads, not here.

| File | What it is | Use to us |
|---|---|---|
| `marulier_..._2015_cellulose.pdf` | X-ray scans of model papers (maritime pine) | Fibres about 30 µm wide (mean 29 to 36), about 2 mm long in its model |
| `main.pdf` (Morais 2020) | Eucalyptus fibres for tissue paper | Fibres 18.8 µm wide, 0.80 mm long |
| `jaic-hppc_submitted_5_24_13.pdf` | Photographic papers lit from 25° | Pictures of 10 x 13.5 mm at 6.51 µm a pixel, offered at www.PaperTextureID.org (not checked). Real texture under known light |
| `lml.csv` | 6,898 photographic papers: roughness, gloss, thickness | How gloss falls with texture: median 42 gloss units for smooth, 5.6 for rough. Coated photo paper, not writing paper |
| `performance-of-two-multiscale-...pdf` | Sorting those papers by texture | None |
| `rspa.2018.0175.pdf`, `2017.2.611.pdf`, `CHEM_Wagner_...pdf` | Paper tearing, paper stretching, fibre foams | None |
| `2017*_*.raw` (six, 7.2 GB), `plot_contact_area_final.m` | X-ray scans with 0.065 µm voxels, going by the script | None: each covers about 65 µm, one cell of our ink grid |

None covers ink flow, wetting or drying.

Our drawn fibres (`fibreLayer` in `src/ink-simulation.js`) come out roughly 40 to 250 µm wide, so most are several times wider than real ones.
A grid cell is 64 µm, so real widths would have to be drawn in the shader.
