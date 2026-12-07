# Reference photographs: ink on paper

Compiled 7 December 2026. Written before anything was downloaded. The ones since saved are in `photos/` and `data/`.

## Read this first

- **No candidate has been looked at.** The fetch tool returns text only. Every entry is judged from its title, description, tags and camera data. Open each one before making it a fixed target. The only image seen is a 330 px thumbnail of "Microscope ink 01", which turned out to be printed halftone dots, not pen ink (see Rejected).
- Previews could not be checked another way: the owner offered Chrome, curl and Playwright, but the session's permission system refused the Chrome call and a curl preview download. Playwright was not tried after those refusals.
- **Sharpness, framing, light direction and viewing angle are unverified** unless an entry says the source states them.
- "Best first" within a shot is therefore a ranking of what to open first, not of proven quality.

### How to read an entry

- **Confirmed**: stated by the Commons API, Openverse API, Zenodo API, Flickr page or article, as read through the fetch tool's text summary.
- **Inferred**: worked out here, with the reasoning given.
- **Seen**: "no" means description only.
- Sizes are in bytes from the API, or "not stated".
- "Maximum scale" for macro lenses assumes 1:1 magnification. The real figure is probably lower; measure it on the image.
- Target scale: 50 to 150 px/mm. A 600 dpi scan is 23.6 px/mm, 1200 dpi is 47, 2400 dpi is 94.
- Commons page links are built from the exact file title the API returned.

---

## Best scale match: Cleveland Museum of Art scans (dry ink, CC0)

Found last, and the only openly licensed ink images here with a **computable** scale inside or near the target range. They are complete drawings, so crop 15 to 45 mm areas. Every entry: licence status "CC0" in the museum's API (link not captured); light and angle not stated, square-on inferred; seen: no.

px/mm = full image pixels divided by sheet size. Width and height agree to within about 4%, so the sheet very nearly fills each frame.

| Id | Work | Technique as stated | Sheet (mm, w x h) | Full TIFF (px) | px/mm (w / h) | Bytes |
|---|---|---|---|---|---|---|
| C1 | [Gabriel de Saint-Aubin, Lingerie Boutique and Conversation (verso)](https://clevelandart.org/art/2019.256.b) | Pen, brown ink, laid paper | 170 x 217 | [9006 x 11383](https://openaccess-cdn.clevelandart.org/2019.256.b/2019.256.b_full.tif) | 53.0 / 52.5 | 307,574,972 |
| C2 | The Relics, 2018.1065 (artist and page link not captured) | Pen and brown ink, wash, gouache **with scoring** on wove paper | 94 x 118 | [4097 x 4937](https://openaccess-cdn.clevelandart.org/2018.1065/2018.1065_full.tif) | 43.6 / 41.8 | 60,713,996 |
| C3 | François I Brandishing a Sword, 2019.254 (artist and page link not captured) | Pen and brown ink, wash, graphite, gouache on wove paper | 122 x 169 | [8472 x 11351](https://openaccess-cdn.clevelandart.org/2019.254/2019.254_full.tif) | 69.4 / 67.2 | 288,525,208 |
| C4 | [Albrecht Altdorfer, Salome with the Head of St. John the Baptist](https://clevelandart.org/art/1948.440) | Pen and brown ink, wash, white gouache | 126 x 191 | [9618 x 15170](https://openaccess-cdn.clevelandart.org/1948.440/1948.440_full.tif) | 76.3 / 79.4 | 437,746,220 |
| C5 | [Rembrandt, Tobias Healing His Father's Blindness](https://clevelandart.org/art/1969.69) | Pen and brown ink, white gouache | 177 x 211 | [9119 x 10829](https://openaccess-cdn.clevelandart.org/1969.69/1969.69_full.tif) | 51.5 / 51.3 | 296,281,144 |

- Small previews to look at first: [C1, 5.1 MB](https://openaccess-cdn.clevelandart.org/2019.256.b/2019.256.b_print.jpg), [C2, 4.4 MB](https://openaccess-cdn.clevelandart.org/2018.1065/2018.1065_print.jpg), [C3, 5.0 MB](https://openaccess-cdn.clevelandart.org/2019.254/2019.254_print.jpg), [C4, 2.9 MB](https://openaccess-cdn.clevelandart.org/1948.440/1948.440_print.jpg), [C5, 5.5 MB](https://openaccess-cdn.clevelandart.org/1969.69/1969.69_print.jpg).
- Serves: pen stroke edges, ink density and paper texture (3, 11). C1 also covers laid paper from the front. C2 may serve 10, because scoring is a pressed line.
- C5 has eight alternate images. Their content is not described; they may be technical images such as raking or transmitted light. First one: https://openaccess-cdn.clevelandart.org/1969.69/1969.69_alt0_print.jpg
- Weaknesses: aged brown ink from quill or similar pens, not modern fountain pen ink; even studio light will hide relief; pixel count does not prove real sharpness.

---

## Shot 1: wet fountain pen ink, smooth paper, side light

No image is confirmed to show wet ink. These are the nearest.

### 1.1 Fountain pen writing (literacy)
- Page: https://commons.wikimedia.org/wiki/File:Fountain_pen_writing_(literacy).jpg
- Image: https://upload.wikimedia.org/wikipedia/commons/7/7b/Fountain_pen_writing_%28literacy%29.jpg
- Confirmed: 4620 x 3388; 4,498,188 bytes; Cyrillic handwriting with a fountain pen, #6 "Iridium Point Germany" nib; Panasonic DMC-G80, Olympus M.60mm F2.8 Macro, f/5, 1/60 s, ISO 200
- Author: Petar Milošević. The uploader asks for an email if the image is used outside Wikipedia (a request in the description).
- Licence: CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0
- Light and angle: not stated
- Scale: not stated. Inferred maximum about 269 px/mm (4652 px across a 17.3 mm Four Thirds sensor at 1:1). The nib may give a scale if it is in frame.
- Serves: 1, perhaps 2 and 3. Seen: no
- Weaknesses: wetness unknown; f/5 at macro distance means shallow focus; probably oblique rather than square-on

### 1.2 Homemade iron gall ink, time series (Eisengallustinte selbstgemacht schriftbild)
- Page: https://commons.wikimedia.org/wiki/File:Eisengallustinte_selbstgemacht_schriftbild.jpg
- Image: https://upload.wikimedia.org/wikipedia/commons/6/68/Eisengallustinte_selbstgemacht_schriftbild.jpg
- Confirmed: 2330 x 1003; 1,438,136 bytes; the word "Wikipedia" photographed at four intervals from immediately after writing to 3 minutes after; processed in Photoshop CS
- Author: Lord Skunk
- Licence: Public domain (PD-self); licence link not stated
- Light and angle: not stated
- Scale: not stated. The 300 DPI tag comes from Photoshop and is not evidence of scale.
- Serves: 1, 2 (first frame may be wet), and how colour changes while drying. Seen: no
- Weaknesses: four frames share 2330 x 1003 px, so each is small; edited; iron gall darkens by oxidation, unlike dye inks

### 1.3 Handwriting (Macro Mondays)
- Page: https://commons.wikimedia.org/wiki/File:Handwriting_(38263428696).jpg
- Image: https://upload.wikimedia.org/wikipedia/commons/2/21/Handwriting_%2838263428696%29.jpg
- Confirmed: 4477 x 3722; 7,229,335 bytes; Canon EOS M3, 28 mm, f/11, 1/60 s, ISO 12,800, flash fired
- Author: Rolf Dietrich Brecher
- Licence: **sources disagree**. Commons says CC BY-SA 2.0, https://creativecommons.org/licenses/by-sa/2.0. The Flickr page was read as CC BY-SA 4.0: https://www.flickr.com/photos/rolfdietrichbrecher/38263428696/. Check before use.
- Light and angle: not stated beyond flash
- Scale: not stated. Entered in a macro group, so probably close.
- Serves: 1 or 3, dry ink. Seen: no
- Weaknesses: ISO 12,800 will be noisy; pen, ink and wetness unknown

### 1.4 Function
- Page: https://www.flickr.com/photos/61417318@N00/4908148942 ; sizes: https://www.flickr.com/photos/61417318@N00/4908148942/sizes/o/
- Image (1024 px): https://live.staticflickr.com/4120/4908148942_c1bc00b60a_b.jpg
- Confirmed: original 3872 x 2592; tags include macro, 105mmf28vr, d40x, handwriting, ink, pencil, paper, texture. File size not stated.
- Author: vestman
- Licence: CC BY 2.0, https://creativecommons.org/licenses/by/2.0/deed.en
- Light and angle: not stated
- Scale: not stated. Inferred maximum about 164 px/mm (3872 px across a 23.6 mm sensor at 1:1), if the tags are right.
- Serves: 1 or 11. Seen: no
- Weaknesses: may be pencil, not ink

### 1.5 pens macro
- Page: https://www.flickr.com/photos/49937295@N06/5415058713
- Image (1024 px): https://live.staticflickr.com/5295/5415058713_0b95067386_b.jpg
- Confirmed: original 3888 x 2592; tags include macro, nibs, closeup, ink, paper. File size not stated.
- Author: jack vicary. Licence: CC BY 2.0, https://creativecommons.org/licenses/by/2.0/
- Light, angle, scale: not stated
- Serves: 1. Seen: no
- Weaknesses: the pen is probably the subject, not the ink

### 1.6 A Calligrapher Inking a Design
- Page: https://commons.wikimedia.org/wiki/File:A_Calligrapher_Inking_a_Design.jpg
- Image: https://upload.wikimedia.org/wikipedia/commons/8/83/A_Calligrapher_Inking_a_Design.jpg
- Confirmed: 3759 x 2503; 2,856,271 bytes; "a calligrapher using a wide-nib pen"
- Author: Zephyris. Licence: CC BY-SA 3.0, https://creativecommons.org/licenses/by-sa/3.0
- Light, angle, scale: not stated. Serves: 1, 2, 3. Seen: no
- Weaknesses: ink is being applied, so some may be wet, but the hand and pen probably fill much of the frame

---

## Shot 2: wet or drying ink, light reflecting in the film

**Nothing good found.** Open 1.2 (first frame) and 1.1 in case they show a reflection.

- Copyrighted, look only: Flow Visualization, ink drop from a fountain pen, Chris Nielsen: https://www.flowvis.org/2021/09/24/ink-drop-chris-nielsen/ . A macro of ink pooling and dropping from the pen, with the tip backlit. Licence and dimensions not stated. Seen: no.

---

## Shot 3: broad stub or italic nib, shading and pooling

### 3.1 Lamy Fountain pen writing samples 2 (open this first)
- Page: https://commons.wikimedia.org/wiki/File:Lamy_Fountain_pen_writing_samples_2.jpg
- Image: https://upload.wikimedia.org/wikipedia/commons/6/6d/Lamy_Fountain_pen_writing_samples_2.jpg
- Confirmed: 2084 x 1870; 2,177,518 bytes; Canon CanoScan 4400F; 600 DPI tag; Lamy Z 50 nibs from fine to broad plus italic stubs; washable blue ink
- Author: Francis Flinch
- Licence: CC BY-SA 3.0, https://creativecommons.org/licenses/by-sa/3.0 (also tagged GFDL)
- Light and angle: inferred square-on flatbed light
- Scale: inferred 23.6 px/mm from the 600 DPI tag, so about 88 x 79 mm. Check against the known nib widths.
- Serves: 3. Seen: no
- Weaknesses: about half the minimum target scale; flatbed light hides relief and gloss; passed through Photoshop Elements

### 3.2 Noodler's Black writing samples
- Page: https://commons.wikimedia.org/wiki/File:Noodler%27s_Black_fountain_pen_ink_writing_samples.jpg
- Image: https://upload.wikimedia.org/wikipedia/commons/2/2e/Noodler%27s_Black_fountain_pen_ink_writing_samples.jpg
- Confirmed: 4681 x 2625; 664,247 bytes; Canon 4400F; 600 DPI tag
- Author: Francis Flinch. Licence: CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0
- Light and angle: inferred square-on flatbed light. Scale: inferred 23.6 px/mm, about 198 x 111 mm
- Serves: 3, and edge shape of dry black ink. Seen: no
- Weaknesses: heavily compressed for its size; black ink shows little shading

### 3.3 Lamy fountain pen and rollerball samples
- Page: https://commons.wikimedia.org/wiki/File:Lamy_Fountain_pen_and_Rollerball_pen_writing_samples.jpg
- Image: https://upload.wikimedia.org/wikipedia/commons/5/57/Lamy_Fountain_pen_and_Rollerball_pen_writing_samples.jpg
- Confirmed: 2713 x 997; 409,561 bytes; 600 DPI tag; includes a 1.1 mm stub with blue-black iron gall ink
- Author: Francis Flinch. Licence: CC BY-SA 3.0, https://creativecommons.org/licenses/by-sa/3.0
- Light and angle: inferred flatbed. Scale: inferred 23.6 px/mm
- Serves: 3. Seen: no
- Weaknesses: as 3.1, more compressed

### 3.4 Lamy Fountain pen writing samples
- Page: https://commons.wikimedia.org/wiki/File:Lamy_Fountain_pen_writing_samples.jpg
- Image: https://upload.wikimedia.org/wikipedia/commons/1/10/Lamy_Fountain_pen_writing_samples.jpg
- Confirmed: 1964 x 746; 204,183 bytes; EF, F and 1.1 mm stub; iron gall ink **on copier paper**
- Author: Francis Flinch. Licence: CC BY-SA 3.0, https://creativecommons.org/licenses/by-sa/3.0
- Light, angle, scale: not stated
- Serves: 3, 6. Seen: no
- Weaknesses: small and compressed

### 3.5 Esterbrook vintage pen (stub)
- Page: https://www.flickr.com/photos/56832361@N00/3046108073
- Image (1024 px): https://live.staticflickr.com/3059/3046108073_7dcc956f94_b.jpg
- Confirmed: original 3762 x 2058; tags include stub, nib, handwriting. File size not stated.
- Author: vidalia_11. Licence: CC BY 2.0, https://creativecommons.org/licenses/by/2.0/
- Light, angle, scale: not stated. Serves: 3. Seen: no
- Weaknesses: the same author's companion shots used an 18-55 mm kit lens, so probably not macro

### 3.6 Diamine Dark Brown with Lamy Safari 1.1 mm Italic
- Page: https://www.flickr.com/photos/44124393840@N01/4621821342
- Image: https://live.staticflickr.com/3398/4621821342_21a87d1f2c_b.jpg
- Confirmed: original only 1024 x 768; author says the ink has good shading. File size not stated.
- Author: redspotted. Licence: CC BY 2.0, https://creativecommons.org/licenses/by/2.0/deed.en
- Light, angle, scale: not stated. Serves: 3. Seen: no
- Weaknesses: too small for a target; useful for colour only

### 3.7 #028 Kanji 140128 (non-commercial)
- Page: https://www.flickr.com/photos/81217355@N00/12224495736
- Image (1024 px): https://live.staticflickr.com/5530/12224495736_2563f4c4c1_b.jpg
- Confirmed: original 2048 x 1540; tags include shading, fountainpen. File size not stated.
- Author: RW Sinclair. Licence: CC BY-NC-SA 2.0; link not captured
- Light, angle, scale: not stated. Serves: 3. Seen: no

### 3.8 Other writing samples on Commons, probably not macro
- All my pens, in writing: https://commons.wikimedia.org/wiki/File:All_my_pens-_in_writing_(4166553076).jpg ; 2736 x 3648; 1,021,528 bytes; includes ink blots; Kodak M1093 IS; Bharath Kishore; CC BY-SA 2.0, https://creativecommons.org/licenses/by-sa/2.0
- Esterbrook vintage pen: https://commons.wikimedia.org/wiki/File:Esterbrook_vintage_pen_(3046108877).jpg ; 3888 x 2592; 1,232,749 bytes; 18-55 mm lens at 51 mm; Karen from Los Angeles; CC BY 2.0, https://creativecommons.org/licenses/by/2.0
- Pilot 78G: https://commons.wikimedia.org/wiki/File:Pilot_78G_(3046109691).jpg ; 3888 x 2592; 1,141,252 bytes; same author and lens at 55 mm, ISO 800; CC BY 2.0, https://creativecommons.org/licenses/by/2.0
- Light, angle, scale: not stated. Seen: no

---

## Shot 4: dried ink with strong sheen

**No openly licensed image confirmed to show sheen.**

### 4.1 LAMY Crystal ink swatches 3/3 (weak lead, non-commercial)
- Page: https://www.flickr.com/photos/60889911@N00/45088283935
- Image (1024 px): https://live.staticflickr.com/4862/45088283935_74a09e69e0_b.jpg
- Confirmed: original 1976 x 2632. File size not stated.
- Author: Sentience. Licence: CC BY-NC 2.0; link not captured
- Light, angle, scale: not stated. Serves: 4 at best. Seen: no
- Weaknesses: nothing in the text mentions sheen; whole-swatch scale; Vibrant Pink is for comparison only
- A second sheet (1/3) is at https://www.flickr.com/photos/60889911@N00/45275769254

### Copyrighted, look only
- Mountain of Ink, "All the Sheen": https://mountainofink.com/blog/sheen-sheen-sheen . Swabs of Organics Studio Walden, Emerald of Chivor and others, mainly on Tomoe River. The page says the photos are the author's own; no open licence stated. Good for judging colour, probably not macro.
- Goulet Pens, top sheening inks: https://www.gouletpens.com/blogs/fountain-pen-blog/top-sheening-inks . Search result only, page not opened.
- Fountain Pen Network, "Inks with a sheen": https://www.fountainpennetwork.com/forum/topic/198510-inks-with-a-sheen/page/11 . Search result only, page not opened.

---

## Shot 5: laid paper in transmitted light, ideally with ink

### 5.1 KRONENPOST machine watermark, Penig, 1898 (open this first)
- Page: https://commons.wikimedia.org/wiki/File:Patentpapierfabrik_zu_Penig,_Maschinen-Wasserzeichen_KRONENPOST_1898.tif
- Image: https://upload.wikimedia.org/wikipedia/commons/d/d2/Patentpapierfabrik_zu_Penig%2C_Maschinen-Wasserzeichen_KRONENPOST_1898.tif
- Confirmed: 2762 x 3486 TIFF; 3,518,559 bytes; described as a **transmitted-light scan** of a letter dated 21 January 1898
- Author as stated: Patentpapierfabrik zu Penig; credit Deutsches Buch- und Schriftmuseum, FPG 0163
- Licence: Public domain; link not stated
- Light and angle: transmitted (stated); square-on (inferred from scan)
- Scale: not stated
- Serves: 5, 11. Seen: no
- Weaknesses: machine-made paper, and laid lines are not mentioned; ink is likely because it is a letter, but unconfirmed

### 5.2 Laid watermark, Robert C. Williams Paper Museum (five files)
- DSC00496: https://commons.wikimedia.org/wiki/File:Laid_watermark_-_Robert_C._Williams_Paper_Museum_-_DSC00496.JPG ; image https://upload.wikimedia.org/wikipedia/commons/a/a7/Laid_watermark_-_Robert_C._Williams_Paper_Museum_-_DSC00496.JPG ; 5472 x 3648; 4,313,419 bytes
- DSC00498: image https://upload.wikimedia.org/wikipedia/commons/5/52/Laid_watermark_-_Robert_C._Williams_Paper_Museum_-_DSC00498.JPG ; 4422 x 2851; 2,467,942 bytes
- DSC00505: image https://upload.wikimedia.org/wikipedia/commons/9/9a/Laid_watermark_-_Robert_C._Williams_Paper_Museum_-_DSC00505.JPG ; 2968 x 4874; 3,054,173 bytes
- DSC00508: image https://upload.wikimedia.org/wikipedia/commons/5/5c/Laid_watermark_-_Robert_C._Williams_Paper_Museum_-_DSC00508.JPG ; 4435 x 3428; 3,165,947 bytes
- DSC00512: image https://upload.wikimedia.org/wikipedia/commons/d/d6/Laid_watermark_-_Robert_C._Williams_Paper_Museum_-_DSC00512.JPG ; 3207 x 4909; 3,234,899 bytes
- Confirmed: museum exhibit; Sony DSC-RX100 at 10.4 mm (checked for 496 and 508)
- Author: Daderot. Licence: Public domain; link not stated
- Light: inferred backlit display. Angle and scale: not stated
- Serves: 5, 11. Seen: no
- Weaknesses: wide lens and probably a whole sheet, so well below target scale; may be behind glass

### 5.3 Holland watermark and CSG Watermark
- https://commons.wikimedia.org/wiki/File:Holland_watermark.jpg ; image https://upload.wikimedia.org/wikipedia/commons/1/1b/Holland_watermark.jpg ; 4624 x 2084; 3,063,390 bytes
- https://commons.wikimedia.org/wiki/File:CSG_Watermark.jpg ; image https://upload.wikimedia.org/wikipedia/commons/f/f1/CSG_Watermark.jpg ; 2084 x 4624; 3,164,094 bytes
- Confirmed: herbarium sheets, Royal Botanic Gardens, Melbourne; Samsung SM-A525F phone
- Author as stated: mixed authorship. Licence: Public domain; link not stated
- Light: inferred backlit. Angle and scale: not stated. Serves: 5. Seen: no

### 5.4 Linen Bank A4 backlit watermarks
- Page: https://commons.wikimedia.org/wiki/File:Linen_Bank_A4_backlit_watermarks.jpg
- Image: https://upload.wikimedia.org/wikipedia/commons/f/f4/Linen_Bank_A4_backlit_watermarks.jpg
- Confirmed: 1280 x 1775; 250,746 bytes; backlit A4 sheet; Canon EOS 450D, 24 mm
- Author: Olli Niemitalo. Licence: CC0, http://creativecommons.org/publicdomain/zero/1.0/deed.en
- Scale: inferred about 6 px/mm if the sheet fills the frame
- Serves: 11 (formation when backlit). Seen: no
- Weaknesses: far too coarse

### 5.5 Smithsonian carbon copy in transmitted light (non-commercial)
- Page: https://www.flickr.com/photos/69929685@N07/31977462232
- Image (1024 px): https://live.staticflickr.com/295/31977462232_e10db46d70_b.jpg
- Confirmed: original 1532 x 2145; tags transmitted, paper, carboncopy, typescript. File size not stated.
- Author: Smithsonian Institution Archives. Licence: CC BY-NC-SA 2.0; link not captured
- Scale: not stated. Serves: 5 or 6 backlit, thin paper with text. Seen: no
- Weaknesses: carbon copy, not pen ink; probably a whole page

### 5.6 Library of Congress, Tissandier papers (rights not stated: look only)
- Page: https://loc.gov/preservation/conservators/tissandier/imaging.html
- Images (resolved from relative links): https://loc.gov/preservation/conservators/tissandier/images/laid1_u.jpg (handmade laid), .../mlaid1_u.jpg (machine laid), .../wove1_u.jpg, .../mwove1_u.jpg . Use only the "1" files; later numbers are Photoshop steps. laid5_u.jpg has a ruler added.
- Confirmed: transmitted-light photographs of handmade and machine-made, laid and wove sheets, with inscriptions or media that later steps minimise
- Dimensions and file size: not stated. Author: Library of Congress conservation (inferred)
- Licence: **not stated on the page**
- Light: transmitted (stated). Scale: readable from the ruler version
- Serves: 5, 11. Seen: no
- Weaknesses: rights unclear; probably whole sheets

### Literature
- ChainLineNet (Sindel et al., 2021), PMC8321379, read through the Europe PMC API. Figures 1 and 6 are transmitted-light images of 16th-century prints, with chain lines partly hidden by ink. Article is CC BY 4.0, https://creativecommons.org/licenses/by/4.0/, **but the image rights are credited to the museums**. Source photos were up to 5000 x 6500 px; no dataset link found in the part read.

---

## Shot 6: absorbent paper, feathering and bleeding; also backlit

### 6.1 Bagasse paper feathering (open this first)
- Page: https://www.flickr.com/photos/24364103@N04/6286832681 ; sizes: https://www.flickr.com/photos/24364103@N04/6286832681/sizes/o/
- Image (1024 px): https://live.staticflickr.com/6119/6286832681_889c1fc4ef_b.jpg
- Confirmed: original 3264 x 2448; tags fountainpen, ink, bagasse. The author's post captions it "Ink feathering detail" on Sugarmade 20 lb, 92 brightness paper: https://clickthing.blogspot.com/2011/10/sweet.html . File size not stated.
- Author: mpclemens. Licence: CC BY 2.0, https://creativecommons.org/licenses/by/2.0/
- Light, angle, scale: not stated
- Serves: 6. Seen: no
- Weaknesses: 2011 camera or phone, sharpness unknown; in at least one photo of the post, lines from a pad underneath show through

### 6.2 Moleskine paper and Parker Quink ink
- Page: https://commons.wikimedia.org/wiki/File:Moleskine_paper_and_Parker_Quink_ink_(5261375179).jpg
- Image: https://upload.wikimedia.org/wikipedia/commons/c/c5/Moleskine_paper_and_Parker_Quink_ink_%285261375179%29.jpg
- Confirmed: 3100 x 2006; 893,511 bytes; Canon EOS Rebel T2i. The author says Quink feathers slightly without bleeding through, and that bleed-through from the previous page is visible.
- Author: Jose Camões Silva. Licence: CC BY 2.0, https://creativecommons.org/licenses/by/2.0
- Light, angle, scale: not stated. Serves: 6. Seen: no
- Weaknesses: probably a whole page; only slight feathering

### 6.3 Capillary action on kitchen tissue
- Page: https://commons.wikimedia.org/wiki/File:Capillary_Action_Gone_Absolutely_Redline.jpg
- Image: https://upload.wikimedia.org/wikipedia/commons/5/53/Capillary_Action_Gone_Absolutely_Redline.jpg
- Confirmed: 1600 x 1200; 193,004 bytes; fineliner ink drawn into kitchen tissue
- Author: "Uploader" (categories credit Ingolfson). Licence: Public domain; link not stated
- Light, angle, scale: not stated. Serves: 6, extreme case. Seen: no
- Weaknesses: tissue, not writing paper; small and compressed

### 6.4 Midori thin paper front
- Page: https://www.flickr.com/photos/44124393840@N01/4931250995
- Image: https://live.staticflickr.com/4099/4931250995_93867997ea_b.jpg
- Confirmed: 768 x 1024 indexed; original size not checked. Author: redspotted. Licence: CC BY 2.0; link not captured
- Light, angle, scale: not stated. Serves: 6 (show-through). Seen: no

**Backlit feathering: nothing found.**

---

## Shot 7: rough or cold-pressed paper, raking light, dry ink

**No cold-pressed example found.** Nearest, on other papers:

### 7.1 Auden letter comparison
See 10.1. One panel is a raking-light photograph of real paper with typed ink. Smooth letter paper, not cold-pressed.

### 7.2 Bruegel print NHD49, multi-light detail
See M2. Printed ink on old paper.

### Copyrighted, look only
- CHSOS, iron gall ink under raking light: https://chsopensource.org/?p=36695 ; image https://chsopensource.org/wp-content/uploads/2024/09/iron-gall-ink-raking-2.jpg . **Parchment, not paper.** Site footer: © 2026 Cultural Heritage Science Open Source. Dimensions and scale not stated. Seen: no.

---

## Shot 8: rough paper, raking light, wet ink

**Nothing found.**

---

## Shot 9: fluorescent highlighter over handwriting or print

### 9.1 Do Not Worry
- Page: https://www.flickr.com/photos/29712408@N02/5086748732 ; sizes: https://www.flickr.com/photos/29712408@N02/5086748732/sizes/o/
- Image (1024 px): https://live.staticflickr.com/4111/5086748732_9072b96422_b.jpg
- Confirmed: original 3008 x 2000; found by a "highlighter text macro" search; tags bible, highlight, text. File size not stated.
- Author: andrewrennie. Licence: CC BY-SA 2.0; link not captured
- Light, angle, scale: not stated. Scale may be estimated from type size. Serves: 9. Seen: no
- Weaknesses: Bible paper is thin; probably tilted with shallow focus

### 9.2 Highlighter pen, photocopied text
- Page: https://commons.wikimedia.org/wiki/File:Highlighter_pen_-photocopied_text-9Mar2009.jpg
- Image: https://upload.wikimedia.org/wikipedia/commons/e/e2/Highlighter_pen_-photocopied_text-9Mar2009.jpg
- Confirmed: 2736 x 3648; 2,115,044 bytes; yellow highlighter on photocopied text, pens lying on the page; Sony DSC-N2; edited in Photoshop CS3
- Author: Guido "random" Alvarez. Licence: CC BY 2.0, https://creativecommons.org/licenses/by/2.0
- Light, angle, scale: not stated. Serves: 9. Seen: no
- Weaknesses: toner, not ink, so no smearing; not macro

### 9.3 Day 146 Pink (no derivatives)
- Page: https://www.flickr.com/photos/18667910@N00/52101608074
- Image (1024 px): https://live.staticflickr.com/65535/52101608074_c89b69a13d_b.jpg
- Confirmed: original 4165 x 3115; tags highlighted, macro, text. File size not stated.
- Author: Scouse Smurf. Licence: CC BY-ND 2.0, https://creativecommons.org/licenses/by-nd/2.0/
- Light, angle, scale: not stated. Serves: 9. Seen: no
- Weaknesses: largest of the group, but ND rules out sharing crops or edited versions

### 9.4 Macro-highlighting series, "Olympic Dove" (non-commercial)
- Page: https://www.flickr.com/photos/7815007@N07/49335654613
- Image (1024 px): https://live.staticflickr.com/65535/49335654613_3668bc1116_b.jpg
- Confirmed: original 1387 x 675; tags include handwriting. File size not stated.
- Author: Ken Whytock. Licence: CC BY-NC 2.0; link not captured
- Light, angle, scale: not stated. Serves: 9. Seen: no
- Weaknesses: small; "macro-highlighting" may be a teaching term, not macro photography

---

## Shot 10: inkless indentations, raking light

### 10.1 Typewriter indentations in an Auden letter (open this first)
- Page: https://doi.org/10.5281/zenodo.6458064
- Image: https://zenodo.org/api/records/6458064/files/comparison@0,5x.jpg/content
- Confirmed: 1,090,221 bytes; the same area as a conventional photograph, a **raking-light photograph** and a false-colour photometric stereo view
- Dimensions: not stated. The file name suggests half resolution.
- Author: Simon Brenner, TU Wien. Licence: CC BY 4.0 (record id cc-by-4.0); link not captured
- Light: raking (stated), direction not stated. Scale: not stated; inferable from typewriter pitch (pica 2.54 mm, elite 2.12 mm per character) once the pitch is identified
- Serves: 10, 7. Seen: no
- Weaknesses: typewriter marks, not pen strokes, so deeper and sharper-edged

### 10.2 Typewriter impressions in two Auden letters
- Page: https://zenodo.org/records/7706092
- Images:
  - https://zenodo.org/api/records/7706092/files/anp-cvl_1r_depth+albedo.jpg/content (10,901,489 bytes)
  - https://zenodo.org/api/records/7706092/files/anp-cvl_1v_depth+albedo.jpg/content (10,686,756 bytes)
  - https://zenodo.org/api/records/7706092/files/anp-cvl_2r_depth+albedo.jpg/content (9,508,751 bytes)
  - https://zenodo.org/api/records/7706092/files/anp-cvl_2v_depth+albedo.jpg/content (10,929,450 bytes)
- Confirmed: photometric stereo depth, high-pass filtered and blended with albedo; half pages stitched in Photoshop
- Dimensions and scale: not stated (scale inferable as in 10.1)
- Author: Simon Brenner. Licence: CC BY 4.0 (cc-by-4.0); link not captured
- Serves: 10 and measured relief. Seen: no
- Weaknesses: processed pictures, not photographs; depth and albedo are mixed, so they cannot be used as a height map

### 10.3 Bruegel drawing NHD27, stylus indentations
- Page: https://doi.org/10.5281/zenodo.1172662
- Image: https://zenodo.org/api/records/1172662/files/NHD27_compi.tif/content
- Confirmed: 1,553,568,044 bytes (1.55 GB); six panels: colour, normal maps, texture maps, infrared and ultraviolet, showing indentation lines in a drawing on paper
- Dimensions and scale: not stated
- Authors: Hendrik Hameeuw, Bruno Vandermeulen, KU Leuven. Licence: CC BY 4.0 (cc-by-4.0); link not captured. The description also says copyright is held by the Fingerprint Project and KU Leuven.
- Serves: 10, 7, normal maps. Seen: no
- Weaknesses: very large; a figure composite; the closest match to pen indentations

### Literature
- Thermochromic pen strokes, Forensic Sci. Res. 2024, https://doi.org/10.1093/fsr/owae055 . CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ . Figure 9 is under oblique white light; figures 10 to 12 show colourless strokes with slight relief at 20x. 75 g/m² A4 paper. Phone camera, no scale bars mentioned. Image dimensions not stated. Seen: no.

---

## Shot 11: bare paper, raking and transmitted light

### 11.1 Antique Laid Paper, Paris 1746
- Page: https://commons.wikimedia.org/wiki/File:Antique_Laid_Paper,_Paris_1746.jpg
- Image: https://upload.wikimedia.org/wikipedia/commons/5/52/Antique_Laid_Paper%2C_Paris_1746.jpg
- Confirmed: 3455 x 2255; 2,357,158 bytes; shows "darker regions along the chain lines"; iPhone 6s
- Author: MeeshKapiche. Licence: CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0
- Light: inferred transmitted, because dark bands at chain lines show that way. Angle not stated.
- Scale: not stated. Chain lines are typically about 25 mm apart, which gives a rough scale.
- Serves: 11, 5. Seen: no

### 11.2 Bagasse paper texture detail
- Page: https://www.flickr.com/photos/24364103@N04/6286833027 ; sizes: https://www.flickr.com/photos/24364103@N04/6286833027/sizes/o/
- Image (1024 px): https://live.staticflickr.com/6093/6286833027_3fbcb21e0a_b.jpg
- Confirmed: original 3264 x 2448. File size not stated.
- Author: mpclemens. Licence: CC BY 2.0, https://creativecommons.org/licenses/by/2.0/
- Light, angle, scale: not stated
- Serves: 11 uncoated. Same paper as 6.1, so they pair well. Seen: no

### 11.3 Brown paper bag texture
- Page: https://commons.wikimedia.org/wiki/File:Brown_paper_bag_texture.jpg
- Image: https://upload.wikimedia.org/wikipedia/commons/6/6e/Brown_paper_bag_texture.jpg
- Confirmed: 4861 x 5652; 18,659,787 bytes; close-up; processed in Lightroom
- Author: Matt Edward. Licence: CC BY 2.0, https://creativecommons.org/licenses/by/2.0
- Light, angle, scale: not stated. Serves: 11, kraft paper. Seen: no

### 11.4 Fibre structure, far too magnified for matching frames
- Blotting paper at 200x: https://commons.wikimedia.org/wiki/File:Loeschpapier200facheVergroesserung.jpg ; 1600 x 1200; 1,808,404 bytes; Helfmann; CC BY-SA 3.0, https://creativecommons.org/licenses/by-sa/3.0
- Paper autofluorescence: https://commons.wikimedia.org/wiki/File:PaperAutofluorescence.jpg ; 6400 x 4800; 14,524,618 bytes; Richard Wheeler (Zephyris); CC BY-SA 3.0, https://creativecommons.org/licenses/by-sa/3.0 ; tissue paper, fibres about 10 µm wide
- Office paper SEM, 100 µm field of view: "File:Office paper FOV 100.png"; 4096 x 4096; 11,662,294 bytes; Pavel.Somov; CC BY 4.0
- Paper zoomed in: https://commons.wikimedia.org/wiki/File:Paper_zoomed_in.jpg ; 4608 x 3456; 923,816 bytes; Tornado Elliott; CC BY 4.0, https://creativecommons.org/licenses/by/4.0 ; magnification not stated

**Coated paper, and bare paper stated to be in raking light: nothing found.**

---

## Measured data

### M1. Confocal height maps of office paper, NC State (best match, access unconfirmed)
- Paper: Liu and Wong, "On Microstructure Estimation Using Flatbed Scanners for Paper Surface-Based Authentication", https://arxiv.org/abs/2008.13000
- Slides: https://ncsu-wong.org/docs/2021_TIFS_PUF-scanner_slides.pdf (search result only)
- Confirmed from the paper: 9 patches of ordinary office paper, each 2/3 x 2/3 inch; Keyence confocal microscope; 5.38 µm lateral resolution; matching 300 ppi flatbed scans
- Inferred: about 186 px/mm over 16.9 mm, or roughly 3150 px across. That covers one of the renderer's tightest frames at above its target resolution.
- Availability: **sources disagree**. The paper says the data is on the authors' websites; the slides are reported as saying "by request", with IEEE DataPort planned. No download link found. Licence not stated. The owner would need to ask the authors.

### M2. KU Leuven multi-light dome images
- Bruegel print NHD49 detail: https://doi.org/10.5281/zenodo.1187008 ; file https://zenodo.org/api/records/1187008/files/NHD49_P_KBR_SI9412_WL-Microdome_detail_test02_COMPI.tif/content ; 215,611,976 bytes; CC BY 4.0; white-light Microdome. Dimensions and scale not stated; a composite figure.
- Bruegel drawing NHD27 with normal maps: see 10.3
- BRES-Ms. 1333: https://doi.org/10.5281/zenodo.1256576 ; file https://zenodo.org/api/records/1256576/files/BRES_MS1333_A_compi.tif/content ; 220,588,616 bytes; CC BY 4.0; colour and shaded views with the measuring tool on, so scale may be readable. Paper or parchment not stated.
- Authors: Hendrik Hameeuw, with Bruno Vandermeulen on NHD27 and NHD49. Seen: no

### M3. EPFL RGL material database: measured BRDFs including paper
- https://rgl.epfl.ch/materials ; notes: https://rgl.epfl.ch/pages/lab/material-database
- Confirmed: CC0 unless noted; paper samples in several colours; 360 to 1000 nm at about 4 nm spacing; spectral and RGB versions. White paper contains brighteners and its fluorescence is not accounted for.
- Serves: how paper reflects at different angles. No spatial texture. Exact sample names and file sizes not captured.

### M4. Papas, de Mesa and Jensen 2014, a BSDF for paper
- https://diglib.eg.org/handle/10.1111/v33i4pp133-142 ; DOI 10.1111/cgf.12420
- From the abstract: measurements of matte and glossy paper, covering subsurface scattering, specular reflection, retroreflection and sheen, fitted with physical absorption and scattering parameters. No separate data download found; licence not stated.

### M5. ambientCG paper materials
- CC0, http://creativecommons.org/publicdomain/zero/1.0/deed.en ; author ambientCG.com / Lennart Demes
- Paper004: API gives dimensions 30 x 30. Inferred as cm, so 8192 px is about 27 px/mm. 4K JPG zip about 118.8 MB: https://ambientcg.com/get?file=Paper004_4K-JPG.zip ; 8K JPG about 418.7 MB: https://ambientcg.com/get?file=Paper004_8K-JPG.zip
- Paper001, 002, 003, 005 and 006: no physical size given.
- **Not measured relief.** The API marks all six "PBRApproximated", so their height and normal maps are estimates. Do not use as ground truth.

### M6. iVision HHID: hyperspectral handwriting
- Article: PMC8873541, CC BY 4.0. Data: https://doi.org/10.7910/DVN/GSYVLD
- Confirmed: 512 x 650 px cubes, 149 bands from about 478 to 901 nm; 12 blue pens on 70 gsm A4. Dataset licence and size not stated.
- Serves: ink spectra only. Too coarse for texture, and ballpoint or gel rather than fountain pen.

### M7. Leads without confirmed data
- HYPERDOC, hyperspectral historical documents and mock-ups, 400 to 1700 nm: https://doi.org/10.1038/s41597-025-05599-0 . Article timed out.
- Historic photographic paper raking-light set: https://www.papertextureid.org/ . Page came back empty. Papers about it describe 120 raking-light photomicrographs. Photographic paper, not writing paper.
- Toreini et al., transmitted-light office paper, 37 x 57 mm at 3456 x 4608 px: https://arxiv.org/abs/1705.02510 . No dataset link in the paper or on the author's page.
- Malekmohamadi et al. 2014, photometric stereo of 22 paper types: https://scitepress.org/Papers/2014/46909/pdf/index.html . No data link seen; search result only.

---

## Suggested downloads

Open each page and look before downloading. For Flickr, use the "sizes" link and choose Original.

| # | Entry | Shots | Link | Bytes |
|---|---|---|---|---|
| 1 | C1 Saint-Aubin, pen on laid paper | 3, 11 | [file](https://openaccess-cdn.clevelandart.org/2019.256.b/2019.256.b_full.tif) | 307,574,972 |
| 2 | C2 The Relics, pen with scoring | 3, 10?, 11 | [file](https://openaccess-cdn.clevelandart.org/2018.1065/2018.1065_full.tif) | 60,713,996 |
| 3 | 10.1 Auden comparison | 10, 7 | [file](https://zenodo.org/api/records/6458064/files/comparison@0,5x.jpg/content) | 1,090,221 |
| 4 | 10.2 Auden 1r depth and albedo | 10 | [file](https://zenodo.org/api/records/7706092/files/anp-cvl_1r_depth+albedo.jpg/content) | 10,901,489 |
| 5 | 1.1 Fountain pen writing (literacy) | 1, 2?, 3? | [file](https://upload.wikimedia.org/wikipedia/commons/7/7b/Fountain_pen_writing_%28literacy%29.jpg) | 4,498,188 |
| 6 | 1.2 Iron gall time series | 1, 2? | [file](https://upload.wikimedia.org/wikipedia/commons/6/68/Eisengallustinte_selbstgemacht_schriftbild.jpg) | 1,438,136 |
| 7 | 1.3 Handwriting | 1, 3 | [file](https://upload.wikimedia.org/wikipedia/commons/2/21/Handwriting_%2838263428696%29.jpg) | 7,229,335 |
| 8 | 3.1 Lamy samples 2 | 3 | [file](https://upload.wikimedia.org/wikipedia/commons/6/6d/Lamy_Fountain_pen_writing_samples_2.jpg) | 2,177,518 |
| 9 | 5.1 KRONENPOST transmitted scan | 5, 11 | [file](https://upload.wikimedia.org/wikipedia/commons/d/d2/Patentpapierfabrik_zu_Penig%2C_Maschinen-Wasserzeichen_KRONENPOST_1898.tif) | 3,518,559 |
| 10 | 11.1 Antique laid, 1746 | 11, 5 | [file](https://upload.wikimedia.org/wikipedia/commons/5/52/Antique_Laid_Paper%2C_Paris_1746.jpg) | 2,357,158 |
| 11 | 6.1 Bagasse feathering | 6 | [sizes page](https://www.flickr.com/photos/24364103@N04/6286832681/sizes/o/) | not stated |
| 12 | 11.2 Bagasse texture | 11 | [sizes page](https://www.flickr.com/photos/24364103@N04/6286833027/sizes/o/) | not stated |
| 13 | 6.2 Moleskine and Quink | 6 | [file](https://upload.wikimedia.org/wikipedia/commons/c/c5/Moleskine_paper_and_Parker_Quink_ink_%285261375179%29.jpg) | 893,511 |
| 14 | 9.1 Do Not Worry | 9 | [sizes page](https://www.flickr.com/photos/29712408@N02/5086748732/sizes/o/) | not stated |
| 15 | 9.2 Highlighter on photocopy | 9 | [file](https://upload.wikimedia.org/wikipedia/commons/e/e2/Highlighter_pen_-photocopied_text-9Mar2009.jpg) | 2,115,044 |

Known total: 404,508,127 bytes (404.5 MB) for 12 files, plus three Flickr originals of unstated size. Without C1 and C2: 36.2 MB.
Optional: M2 NHD49 at 215.6 MB.

---

## Photographing the missing shots at home

Your own photographs would also fix the biggest problem with everything above: unknown scale and light.

**Setup for every shot**
- Camera directly above, sensor parallel to the paper, on a stand or a stack of books. Use a timer.
- A macro lens, or a phone in macro mode or with a clip-on macro lens. Fill the frame with 15 to 45 mm of paper. At 4000 px wide, 30 mm gives 133 px/mm.
- Put a steel ruler at the edge of one frame, then remove it without moving the camera.
- One small lamp in a dark room. Write down its direction, its height above the paper and its distance.
- Lock focus, exposure and white balance. Shoot RAW. Turn off HDR, filters and flash. Include a grey card in one frame.
- Do not clip highlights: take extra frames 1 and 2 stops darker.

**Shot 1, wet, side light.** Broad, wet nib on Rhodia or similar. Lamp about 20 to 30 degrees above the paper. Focus on a dry stroke first, write next to it, then shoot every 2 seconds until dry.

**Shot 2, reflection in the film.** As shot 1, but raise the lamp close beside the lens, or use a bright window or white card, until its reflection appears in the wet ink. Keep the camera square-on and move the light.

**Shot 4, sheen.** A red-sheening ink such as Organics Studio Walden on Tomoe River paper, dried overnight. Shoot twice without moving the camera: lamp low (body colour), then lamp high beside the lens (sheen).

**Shot 6, backlit.** Fountain pen ink on newsprint or cheap copier paper, over a light pad or a white tablet screen raised 2 to 3 cm behind diffusing paper so its pixels blur. Room dark. Repeat lit from above with the sheet in the same place.

**Shots 7 and 8, rough paper.** Cold-pressed watercolour paper, lamp 10 to 15 degrees above the surface. Shoot bare, then wet every 2 seconds, then dry, all in one fixed frame. Repeat with the lamp moved 90 degrees.

**Shot 9, highlighter.** Yellow highlighter across dry fountain pen writing and across print, in daylight. Add one frame under a UV torch; do not look into the torch.

**Shot 10, pen indentation.** Write firmly with an empty ballpoint on a sheet resting on a pad. Lamp 5 to 15 degrees above the paper, shining across the strokes. Take four frames with the lamp at 0, 90, 180 and 270 degrees. Those four can also be used to estimate a normal map.

**Shot 11, bare paper.** One frame each of copier, coated and laid paper, with raking light and then backlit.

---

## Rejected

- Jordan Mudrack "Ink&dye" macros on Commons (CC BY 2.0, many at 20 MP): abstract ink, dye and paint mixtures, not pen on paper.
- "Microscope ink 01" to "08", 640 x 480, CC BY-SA 4.0: number 01 was seen and shows printed halftone dots.
- "futility" by billerr on Flickr: tagged blender and 3d, so a render.
- "Oldpapertexture01" and "02" on Commons: described as made in Photoshop.
- "the beauty of entropy" by conskeptical, 1536 x 2048, CC BY-SA 2.0: washable ink deliberately run with water. https://www.flickr.com/photos/32751486@N00/2875903905
- Unsplash and Adobe Stock results: stock images.

## Sites that refused or failed

- PubMed Central: browser check with reCAPTCHA. Not attempted; the Europe PMC API was used for open-access text where it responded.
- The Morgan Library imaging page: HTTP 403. Search results say it covers raking light and stylus impressions, so it is worth opening by hand: https://www.themorgan.org/node/134
- nature.com: redirected to an authorisation page; not followed.
- Fountain Pen Network: connection refused. "Ink macro photos" is worth opening by hand: https://fountainpennetwork.com/forum/topic/256459-ink-macro-photos
- write.as (Octopus Fluids close-ups): certificate error.
- Flickr's own search returned no matches for the one query tried; Openverse was used instead.

## Not tried

- Museum collections other than Cleveland (two searches of 30 drawings each). The Met, the Art Institute of Chicago, the Rijksmuseum and others may hold more scans at this scale.
- Watermark databases such as Bernstein, Briquet Online, Piccard and Gravell.
- Poly Haven and other CC0 libraries beyond ambientCG (one Poly Haven address returned 404).
- Individual ink-review posts, beyond one sheen round-up.

## Files the fetch tool saved by itself

In the session's tool-results folder, not in this project, and not copied:
- `webfetch-1796644144278-yri0j3.jpg`, 16.5 KB, thumbnail of Microscope ink 01
- `webfetch-1796644546348-q0jzv1.pdf`, 1.9 MB, arXiv 2008.13000
- `webfetch-1796644615422-zvqkm4.pdf`, 112.2 KB, Yale micro-raking setup
