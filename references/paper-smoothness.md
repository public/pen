# Paper smoothness: published figures, and the sheet built from them (7 December)

**[R]** read in the source. **[S]** from a search result or page summary. **[I]** our inference or chart reading.

## Use these for ranking only
Mills measure how fast air leaks under a ring. That does not convert reliably to height in µm: seven papers showed no formula between two such tests [R, [Zagreb 2018](https://www.tiskarstvo.net/printing&design2018/clanci/bates/bates136_142.pdf)].
Bendtsen (ml/min): higher is rougher. Bekk (seconds): higher is smoother.

| Paper | Test | Value | Source |
|---|---|---|---|
| Navigator Universal, 80 g/m² | Bendtsen | 120 | [R](https://pim.igepa.nl/Office/Kopieerpapier/Multifunctioneel/Navigator/Navigator%20Universal%20Brand%20Datasheet.pdf) |
| Konica Minolta Original, 80 | Bendtsen | 150 ± 50 | [R](https://www.konicaminolta.de/shop/assets/media/ebizshopbd/products/paper/km-original-80g-de-tds-2023.pdf) |
| Four uncoated papers, 80 | Bendtsen | 95, 120, 250, 260 | [R](https://www.cellulosechemtechnol.ro/pdf/CCT1-2(2021)/p.133-139.pdf) |
| Clairefontaine Clairalfa, 80 to 100 | Bendtsen | 120 to 150 | [R](https://pim.igepa.nl/Office/Kopieerpapier/Multifunctioneel/Clairefontaine%20Clairalfa/Clairefontaine%20Troph%C3%A9e%20Wit%20(Clairalfa)_Datasheet.pdf) |
| Clairefontaine Evercopy Plus, recycled, 80 | Bendtsen | 230 | [R](https://cdn-s1.lyreco.com/staticswebshop/sds/ENCH/7165274.pdf) |
| Conqueror Wove | Bendtsen | 220 | [R](https://cdn.lomax.dk/image/upload/dokumenter/70204100_1.pdf) |
| Conqueror Laid, 90 / 100 | Bendtsen | 1200 / 1300 top, 850 / 1000 wire side | same [R] |
| Clairefontaine Empire Laid | Bendtsen | 600 | [S](https://clairefontaine.eu/en/papers/laid-extra-white-ivory/) |
| Clairefontaine Sauvage, textured | Bendtsen | 1200 | [S](https://clairefontaine.eu/en/papers/sauvage/) |
| Munken Print, bulky book paper, 80 | Bendtsen | 1200 | [R](https://cdn.shopify.com/s/files/1/0810/7550/3408/files/Munken_Print.pdf) |
| Clairefontaine DCP, 80 / heavier | Bekk | 100 / 150 | [R](https://cdn.denacopy.be/assets/paper/DCP_EN.pdf) |
| Clairefontaine Silk Bright | Bekk | 120 | [S](https://clairefontaine.eu/en/papers/silk-bright/) |

## Heights in µm

| Sq | 50 mm scan | 2 mm piece |
|---|---|---|
| Copy | 2.89 | 3.24 |
| Premium | 1.40 | 2.63 |
| Linen | 4.45 | 2.83 |
| Matte coated | 1.57 | 0.36 |
| Gloss coated | 0.74 | 0.32 |

[S, [Nanovea](https://nanovea.com/a-better-look-at-paper/), who sell the instrument.]

[Alam 2011](https://miun.diva-portal.org/smash/get/diva2:462137/FULLTEXT05), waves up to 1 mm, read off a chart [I]: uncoated board 4.7 µm, newsprint 4.3, light coated 1.2, coated board 0.56.
- **Papers differ mainly in height, not grain size:** height changes about 8 times, correlation length only from 28 to 47 µm.
- **Newsprint slopes support our target:** 0.20, 0.14, 0.12, 0.086, 0.048 at 24, 42, 56, 85, 169 µm, against 0.205, 0.14, 0.11, 0.078, 0.04 for office paper.
- **Correlation length depends on the area measured** [R, [Farnood 2009](https://bioresources.cnr.ncsu.edu/wp-content/uploads/2019/04/2009.1.273.pdf)]. Always quote both.

**Not found:** figures for Tomoe River, Rhodia, Midori, Leuchtturm, G. Lalo, Crane or any watercolour paper, or any height data to download.
**Best unread lead:** [Vernhes 2008](http://perso.3sr-grenoble.fr/users/jfbloch/pdf/pdf/2008-Vernhes-Applied%20surface%20science.pdf), said to compare mill tests with height on office papers. The server timed out.

## Bumps or tone, from flat scans
Light from one side shades bumps by direction, while uneven tone is the same in all directions, so one scan can be split (`checks/bumps_or_tone.py`).
Tone, waves of 0.3 to 1.9 mm: Leuchtturm 0.45%, Tomoe River 0.51, Rhodia 0.76, copy 1.13, Paper001 1.55.
The scanner blurs fine detail and its light angle is unknown, so trust the mix of sizes more than the strength.

## The sheet we built
One repeating 16.4 mm square of drawn fibres at 8 µm, apart from the ink grid (`src/simulation/paper-surface.js`). Its bumps are scaled band by band to measured heights.

| | Real | Ours, unpressed |
|---|---|---|
| Slope at 24 / 42 / 56 / 85 / 169 µm | 0.205 / 0.14 / 0.11 / 0.078 / 0.04 | 0.19 / 0.146 / 0.115 / 0.077 / 0.039 |
| Roughness Sq | 2.9 to 3.2 µm (another, smoother copy paper) | 5.8 µm; 2.9 fully pressed, 4.3 by default |
| Tone at 0.3 to 1.9 mm, copy | 1.13% | 1.12% at High, 0.90% at Low, 1.15% at Ultra |

- **Pressing** flattens the smallest bumps most, by the ratio of Rhodia to copy paper from the same scanner.
- **Weight** sets thickness (0.75 g/cm³, from two measured sheets), and so the deepest groove: 37 µm at 80 g/m². Measured ballpoint grooves are 31 to 39. It was 70.
- **Bumps too small to see** still widen reflections (LEAN mapping).

**Guesses:** light scattering of 0.05 m²/g, used for light through the sheet; how height grows with grain size above 0.12 mm; how far a shiny crust of dye fills the grain (half).
**Light through coloured paper (8 December).** We used Kubelka and Munk's layers with dye all through the sheet. Navy then passed 0.0000002% of the light, against 19% for cream.
- Their theory is known to fail here: the scattering it finds falls where dye absorbs strongly (Koukoulas and Jordan, J. Pulp Paper Sci. 23, 1997; only the abstract read). They put it down to pulp lying unevenly.
- Now pulp decides how much light crosses and the colour tints it, as if each face held half the dye. Cream goes from 19.3% to 18.3% in red, navy to 0.25% in red and 1.2% in blue.
- We found no measurement of light through navy or black paper. How see-through tracing paper is (85% less scattering) is a guess.

**Not done:** absorbency does not depend on weight or pressing yet. Ragged ink edges still follow the old invented fibres. How far light spreads inside the sheet is unmeasured.

## Are the broad lumps too tall? No evidence that they are (7 December)
Fable, judging pictures in 16° light, called the grain too coarse, "like plaster". We tried lowering bumps wider than 0.25 mm and left them alone. Fable agreed.
- **The two rows above cannot describe one sheet.** The flattest surface with those slopes has an Sq of 4.8 µm (3.9 if every slope may be 20% too low) [I]. Do not fit both.
- **The pressed sheet in those pictures already has an Sq of 2.9 µm.** Height was not what looked wrong.
- **Paper001 has about twice our broad contrast** (1.85% against 0.96% at 0.2 to 0.4 mm). Its light is unknown and much of our broad contrast is tone, so this says nothing about height.
- **Shadows are not the cause:** switching them off changes contrast by under 1% of itself.
- **Pressing may flatten the finest bumps too much.** Its ratios come from a scanner, and 600 dpi cannot show waves under 85 µm, so the two finest bands are guesses. Keeping 60% instead of 30% of them looks crisper in low light. Not changed, because nothing here measures it.

**What would settle it:** a close photo of smooth writing paper in low light with a ruler, or a height map of one.
