# Washi

What makes washi look like washi, from photos and fibre tables. Photos were only looked at, not copied.

## Photos

| Source | Shows |
|---|---|
| [Pen Addict, Yamamoto Paper Tasting Washi](https://www.penaddict.com/blog/2021/1/29/yamamoto-paper-tasting-washi-vol-1-a-review) | Fountain pens on three papers. Nagomi Unryu has pale rayon strands that curve and fray. Ink runs out along them, and along single fibres as fine whiskers. Shikoku Tenrei and Kinkakuden are smooth and take ink cleanly |
| [Washi close-up from a woodblock print](https://commons.wikimedia.org/wiki/File:Washi_close-up_from_ukiyo-e_print.jpeg), CC BY-SA 3.0 | A mesh of fine pale fibres, some lying over the black |
| [Shiroishi washi letter paper](https://commons.wikimedia.org/wiki/File:Shiroishi_washi_letter_paper.jpg), CC BY-SA 3.0 | One thin sheet on black: cloudy, with long strands |
| [Yagyu washi postcard](https://commons.wikimedia.org/wiki/File:Yagyuu_washi.jpg) | Thick sheet with brown specks of bark, which we don't draw |

## Fibres

From search summaries of the pages, not read in full.

| Fibre | Length | Width |
|---|---|---|
| Kozo | 6 to 21 mm, or 3 to 25 in a Cornell atlas | 10 to 30 µm |
| Gampi | 3 to 5 mm | 10 to 30 µm |
| Mitsumata | about 3 mm | 4 to 20 µm |

## What we do

- **Long strands** (`src/simulation/paper-strands.js`): bundles 8 to 40 mm long, drawn over the whole page so that none repeat. Paler than the sheet, slightly raised, darker when held up to light. Ink runs along them.
- **Fine fibres:** the usual ones, 3 mm long. Longer ones hide the mesh, because bumps were fitted to office paper.
- **Light spread:** 0.17 mm, from `visual-tests/simulate-light-in-stack.py` with guessed scattering for 30 g/m².

Guesses from looking at photos: strand size, number, paleness and height, and how easily ink runs along them.
Not done: whiskers along single fibres, bark specks, and cloudiness of a single sheet.
