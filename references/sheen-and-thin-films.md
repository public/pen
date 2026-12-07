# Sheen and thin films, 7 December 2026

From a list of links supplied by Alex. Searched for what we need, not read in full.

## Two causes of coloured reflections from ink
- **The dye's own reflection (bronzing).** A strong dye has a high refractive index near the colours it absorbs, so its bare surface reflects
  those more: red from a cyan pigment ([patent US11499065](https://patents.google.com/patent/US11499065B2/en)). It needs dye exposed at the surface
  ([Canon, US9120304](https://patents.google.com/patent/US9120304B2/en)).
- **Thin-film interference.** Light from the top and bottom of a layer about as thick as a wavelength. The colour shifts with thickness and angle (same Canon patent).

The [NPIRI deck](https://napim.org/wp-content/uploads/2026/04/bronzing.pdf) disagrees: it suggests bronzing is itself interference, in a 0.2 to 0.35 µm layer of
varnish left on the pigment, because the hue shifts with angle. None of these sources measured fountain pen ink.

## Measured strength (NPIRI deck, slide 16, read off the chart)
Mirror reflection of solid Reflex Blue on coated paper, against our teal look at full sheen:

| | Blue (450 nm) | Green (540 nm) | Red (650 nm) |
|---|---|---|---|
| Reflex Blue print | 4.5% | 2.6% | 5.8% |
| Ours (`u_sheenColor * 0.36`) | 2.4% | 0.6% | 27% |

Pen inks known for sheen may well be stronger than a print. But the print never falls below about 2.5% at any colour, and our green does, which makes our red look neon.
A thick varnish removes bronzing, which fits our sheen appearing only once the film has dried.

## How strong a dye's own reflection can be
Worked out from the Fresnel equations, head-on, for a surface of refractive index n that absorbs with strength k. The n and k values are examples, not measurements.

| Surface | Reflects |
|---|---|
| Clear resin, n 1.5 | 4% |
| Index dips just outside the absorbed colours, n 1.3 to 1.4, k 0.1 to 0.2 | 2 to 3% |
| Moderate dye, n 1.8, k 0.5 | 11% |
| Strong dye, n 2, k 1 | 20% |
| Needed for about our 27% red | a little above n 2, k 1.3 (25%) |

So our red is what a very strong, nearly pure dye surface would give, and our 0.6% green needs an index near 1.17, which is unlikely.
First trial for `pen-22`, from Arney's cyan ink below: about 11% red, 5% green, 5% blue.

## Arney, Smith and MacDonald 2008, from Alex's download
Mirror reflection of two experimental inkjet inks with very high bronzing, on glossy photo paper. Read off figures 1, 5 and 8.

| | Red | Green | Blue |
|---|---|---|---|
| Cyan ink, at its strongest | 11% | 5% | 5% |
| Cyan ink, heaviest coverage | 6 to 7% | 3.5% | 5% |
| Black ink, at its strongest | 19% | 16% | 13% |

- The cyan ink's sheen looked "distinctly pinkish" to the authors: a tint on a whitish reflection, not pure red.
- They put bronzing down to the ink's own absorption, not to a thin film.
- One black ink fitted n 2.1 with k about 1.05 (they write k as 0.5 times n) and reflected about 20% head-on, so the strong dye row above is realistic.
- **More ink did not mean more sheen.** It peaked before or soon after the ink covered the paper, then fell. They offer no reason. Ours only ever rises with dye.
- Sheen was easier to see on darker ink: strength times darkness matched what people saw better than strength alone.

## Sheen in swatches of pen inks, from the Mountain of Ink pictures
Measured with `visual-tests/measure-sheen.py`, with the paper as 100%. These are the brightest tenth of the sheen, including the ink under it.

| Ink | Red | Green | Blue |
|---|---|---|---|
| Ferris Wheel Press Edwards Gardens | 28% | 4% | 12% |
| Taccia Navy Blue Jeans | 26% | 4% | 6% |
| Teranishi Lady Emerald | 24% | 4% | 10% |
| Teranishi Night Time Soda | 23% | 4% | 8% |
| Colorverse Bluish Green | 21% | 5% | 12% |

- Much stronger and redder than Arney's inkjet ink: deep crimson, not a pink tint. With Arney's values our sheen nearly vanished at reading size.
- The lighting and camera processing are unknown, so the hue is more certain than the strength.
- The sheen forms smooth bands along edges and where ink pooled, not cloudy patches like ours.
- In Edwards Gardens the heaviest ink goes nearly black inside the crimson bands, which fits Arney's fall with more ink.
- Ordinary handwriting with these inks shows little or no sheen. It needs pooled ink.

## Belcour and Barla 2017, from Alex's download
- Assumes a flat, clear film parallel to the surface under it. Uneven films wash the colours out; ours lies on paper fibres.
- Films thicker than a few µm stop showing colours, and absorption takes over. Wet ink is thicker than that.
- The authors name a liquid drying on a rough surface as an open problem, so there is no ready answer here for drying ink.
- Their real-time version oversaturates on rougher surfaces.
- Their code includes a GLSL shader, limited to a grey base. The glTF version takes a coloured base, so it suits us better.

## The sources
| Source | Use to us |
|---|---|
| [glTF iridescence spec](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_iridescence) | Ready GLSL for Belcour and Barla 2017. First choice if we ever want interference |
| [Belcour and Barla slides](https://belcour.github.io/blog/slides/2017-brdf-thin-film/slides.html) | Why one wavelength per colour channel gives wrong, oversaturated colours |
| [OpenPBR](https://arxiv.org/pdf/2512.23696), appendix E | The same physics computed per wavelength. Too slow for us, good for checking |
| [Kneiphof and others, Bonn](https://diglib.eg.org/bitstreams/4f73c3ce-cde6-45be-bad6-2b61477d477b/download) | Interference under a room photo. Fixes rough surfaces and grazing angles; we look straight down |
| [Ishida and others 2020](https://cs.uwaterloo.ca/~thachisu/spthick.pdf) | Soap films in air: no paper, pinned edge, soaking or dye. Ignores viscosity, which dominates in ink. 0.06 to 9 s a frame |
| [Deng and others 2022](https://history.siggraph.org/experience/a-moving-eulerian-lagrangian-particle-method-for-thin-films-and-foam-simulation-by-deng-wang-kong-xiong-xian-et-al/), [Wu and Zheng 2015](https://scitepress.org/Documents/2015/52614) | Abstracts only. Foam, and multilayer films in a ray tracer: none |
| [RIT glossary](https://www.rit.edu/ipi/dp3/illustrated-glossary-bronzing) | Bronzing is strongest on glossy paper, from ink built up above the surface |

Not read: Fourneau 2024 (login page),
Huang 2020 (dead link), Wang's SPH paper and the Utrecht thesis (servers down), Gu 2024 (address not found).
