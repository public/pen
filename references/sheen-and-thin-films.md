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

Not read: Belcour and Barla's paper on HAL and Arney 2008 (bot checks; only a search summary of Arney's abstract seen), Fourneau 2024 (login page),
Huang 2020 (dead link), Wang's SPH paper and the Utrecht thesis (servers down), Gu 2024 (address not found).
Arney 2008 is the one worth getting: it measures the colour of ink gloss in red, green and blue.
