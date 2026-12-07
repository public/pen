# Handwriting stroke data we could measure

7 December 2026. No data set downloaded, no forms filled in. I read papers, loader code and a few published example files.

**[R]** read in the source, or counted in an example file. **[S]** from a summary or abstract. **[I]** my inference. Advice is [I].

**Our three needs:** (1) speed at arches against bowls, and up against down; (2) pen force; (3) variation between repeats, and pen lifts.

## Summary

1. **Get DeepWriting's iPad half first, for need 1.** 94 people writing English, letters labelled, with timestamps [R]. No pressure. I found no sample rate.
2. **Ask for EMOTHAW second, for need 2 and to check need 1 on paper.** 129 students with an inking pen on real paper, one cursive sentence each [R].
3. **DCOH-English fits best on paper, but we probably cannot have it.** It goes only to researchers with recent publications in the field [R].
4. **CASIA cannot answer any speed question.** Its files hold no time at all [R].
5. **The altitude puzzle is all but settled: use 90/900.** Wacom angles are in tenths of a degree.
6. **I still found no published arch against bowl speeds.**

## The sets

| Set | Who and what | Device and surface | Rate and time | Channels | Needs |
|---|---|---|---|---|---|
| **[DeepWriting](https://ait.ethz.ch/deepwriting)**, iPad half ([paper](https://arxiv.org/abs/1801.08379), [loader](https://github.com/emreaksan/deepwriting)) | 94 people, mean age 24, English, 143,975 letters [R] | iPad Pro [R], so glass | Timestamps [R]. Rate unknown | x, y, pen events, letter labels [R] | **1**, 3 |
| **[EMOTHAW](https://www.psicologia.unicampania.it/the-lab/our-activities)** ([paper](https://arxiv.org/abs/2202.12245)) | 129 students aged 21 to 32, Italian: one cursive sentence, four words in capitals [R] | Wacom Intuos 4, inking pen, A4 paper [R] | Paper says 100 Hz. Smallest steps in the printed example are 7 to 8 ms, so probably 133 Hz [R, rate I] | x, y, pressure, altitude, azimuth, pen-up movement near the paper [R] | **1, 2**, lifts |
| **PaHaW** ([examples](https://github.com/BDALab/handwriting-features)) | 38 healthy people, mean age 62, and 37 with Parkinson's [S]. Czech cursive words and a sentence [R] | Wacom Intuos 4M, ink pen, paper [R] | Published as 150 or 200 Hz. Two example files step by 7 to 8 ms: 133 Hz [R] | As EMOTHAW [R] | 1, 2, 3, in older hands |
| **[DCOH-120K](https://github.com/SCUT-DLVCLab/DCOH-120K)** | 314 writers. 39,398 English and 83,142 Chinese lines [R] | Tablet and stylus [R], model not given | Timestamps [R]. [120 Hz](https://arxiv.org/abs/2412.11668) for a version of the Chinese part [R] | x, y, pressure, two tilts [R] | 1, 2, 3 |
| **[IAM-OnDB](https://fki.tic.heia-fr.ch/databases/iam-on-line-handwriting-database)** | 221 writers, English, 13,049 lines [R] | Pen on an upright **whiteboard** [R] | Real times, rounded to 10 ms. Rate drifts (below) [R] | x, y, time. **No pressure** [R] | 1, poorly |
| **[DigiLeTs](https://github.com/CognitiveModeling/DigiLeTs)** | 77 complete writers, a–z, A–Z, 0–9, five of each [R] | Small Wacom tablet, writing shown on a screen [R] | About 50 Hz. Times are when the program looked, not when the pen moved [R, reason I] | x, y, pressure 0 to 1, time [R] | 3, shapes only |
| **[CASIA-OLHWDB](https://nlpr.ia.ac.cn/databases/handwriting/Online_database.html)** | 1,020 writers, Chinese, plus 171 letters and symbols [R] | Anoto pen on dotted paper [R] | **No time stored** [R]. [30 Hz](https://arxiv.org/abs/2412.11668) [R] | x, y [R] | None |
| **[Teklia CASIA-HWDB2-line](https://huggingface.co/datasets/Teklia/CASIA-HWDB2-line)** | 52,160 Chinese lines [S] | Scans of the same project | None | **Pictures only**, 1.36 GB, MIT [S] | None |

No pressure here is in newtons.

### Access

| Set | Size | Terms |
|---|---|---|
| DeepWriting | 135 MB with timestamps, 52 MB without [R] | Direct link, but downloading accepts the terms: CC BY-NC-SA 4.0 and no distribution. They also ask you to register with IAM [R] |
| EMOTHAW | Not given | Web form, then a link by email. Non-commercial research only. A sample folder is linked openly [R] |
| PaHaW | Not given | Signed licence agreement [S]. Four people's files are in BDALab's MIT repository [R]; whether MIT covers the data is unclear |
| DCOH-120K | Not given | Form plus 1 or 2 publications from the last six years. CC BY-NC-ND 4.0 [R] |
| IAM-OnDB | Not given | Register. Non-commercial research only [R] |
| DigiLeTs | About 110 MB, in the repository [R] | **No licence file** [R], so no clear right to reuse |
| CASIA online | About 1 GB [S] | Open download for academic research. Commercial use is paid [R] |

**The non-commercial terms matter.** Decide whether this project counts before downloading.

### Traps found in the files

- **IAM slows down as the page fills.** In its published example form, samples start 15 ms apart and end 43 ms apart, three minutes later [R, one form]. Whiteboard writing is also a different movement [I].
- **DeepWriting mixes two sources.** 200 of its 294 writers are IAM's whiteboard writers [R]. Use only the folder the code calls `ethDataSegmented`.
- **DigiLeTs repeats points.** In one file 15% of samples repeat the last position, so speed jumps between zero and double [R, effect I]. Writers were told to keep their speed constant [R]. Some pen-down pressures are filled in afterwards; the `_info` files flag them [R].

## BDALab's code

[handwriting-sample](https://github.com/BDALab/handwriting-sample) and [handwriting-features](https://github.com/BDALab/handwriting-features), both MIT. All [R] unless marked.

| Quantity | Formula | Watch out |
|---|---|---|
| Position | mm = raw × 25.4 / 5080 | Default for one tablet, the DTK-1660. It makes a whole example word 8 mm wide, so it looks wrong there [I] |
| Altitude, azimuth | raw × 90/900, raw × 360/3600 | |
| Pressure | raw / 32767 × 8192 | A device level, not force. Wrong for older files with fewer levels [I] |
| Speed | √(dx² + dy²) / dt, per stroke | No smoothing |
| Speed at tops and bottoms | Same, at peaks of smoothed y | **Do not use for need 1** |

**Why not.** `vertical_peaks_velocity` and `vertical_valleys_velocity` sound like our answer. But their default smoothing is 50 samples wide and runs twice. At 133 Hz it keeps 0.3% of a 5 Hz movement [I, calculated], so fast letters vanish. It also joins strokes across pen lifts.

**Altitude.** EMOTHAW's paper divides by 1023 and 4095, calling them "maximum values", without a source [R]. [Qt](https://github.com/qt/qtbase/blob/dev/src/plugins/platforms/windows/qwindowstabletsupport.cpp) divides Wacom's altitude and azimuth by 10, and [Wacom's own sample](https://github.com/Wacom-Developer/wacom-device-kit-windows) prints them as tenths [R]. So EMOTHAW's example of 540 is 54°, not 47.5° [I]. To confirm in the data: altitude should never pass 900, nor azimuth 3600.

## Corrections to pen-movement.md

| It says | Should say |
|---|---|
| EMOTHAW is 100 Hz [R] | Probably 133 Hz: the example on its download page has steps of 7 to 8 ms [R, rate I] |
| Altitude: 90/1023 or 90/900, check | 90/900. It is in BDALab's transformer, not its reader [R] |
| IAM-OnDB: "no reliable source for pressure" | Its format has none. It does have real times, so it was dropped for the wrong reason [R] |
| CASIA: "position only, 30 Hz" | Right, and worse: no times in the files [R] |
| PaHaW: "access terms not found" | Signed agreement [S]. Ink pen on paper, with healthy controls [R] |
| "Our planner slows equally at both" | Nearly. At equal roundness our arches are about 7% **slower** than bowls (below) |

## Recommendation

1. **DeepWriting, the version with timestamps.** Before anything else, plot the gaps between samples. If they are uneven or below 60 Hz, stop.
2. **EMOTHAW.** Request it the same day. It is the only set here with young adults, ink, paper and pressure that we can realistically get. Each writer gives only a few arches.

**For need 3,** use DeepWriting's repeated letters.

## Recipe for need 1

**Prepare**
1. Make y point up. It points down in IAM's example and up in PaHaW's. Plot a word to check.
2. Split at pen lifts. Drop strokes with a gap over 25 ms.
3. Resample evenly, then smooth with a 12 Hz zero-lag low-pass filter. Repeat at 8 and 20 Hz to check the answer holds.
4. Remove each line's slope. Take x-height as the median height of a, e, n, o and u. Without labels, use the median up-or-down stroke.

**Find the turns**
1. Take every top and bottom in y with at least 0.25 x-height of travel on both sides.
2. **Arch:** a top turning clockwise (n, m, h). **Bowl:** a bottom turning anticlockwise (u, e, a). Keep tops turning anticlockwise (a, c, o, and loops in e and l) as a third group.
3. Measure the 0.25 x-height of line on each side. **Speed** is that length over its time. **Roundness** is the straight distance between its ends over its length: 0 is a spike, 1 is straight.
4. Drop roundness below 0.45. Spikes are slow and would swamp the result.
5. Drop turns within 0.5 x-height of a stroke's start or end.
6. With labels, keep only n, m, h against u, e.

**Compare**
- For each writer, divide median arch speed by median bowl speed. Then take the median and spread over writers, never over pooled letters.
- Report it twice: **as written**, which is what the ink sees, and **at equal roundness** (0.45 to 0.65), which is what the hand prefers.
- Up against down: mean speed between turns, for strokes of similar height.

**What would change our model [I]**

The scans differ by 0.19 in log tone between arch and bowl. If real ink varies 1.5x over a fivefold speed range (the range is my guess), speed alone needs arches about **2x** as fast.

| Arch ÷ bowl, as written | Then |
|---|---|
| 1.5 or more | Speed is a main cause. Make the planner faster over arches, and cut the direction term |
| 1.1 to 1.5 | A small part. Copy it in the planner, keep the direction term |
| 0.9 to 1.1 | Speed is ruled out. Leave the planner alone |
| Below 0.9 | Speed works against pale arches. The direction term must be stronger |

**Measure ours the same way.** Use the pen track from `performPaths`, not the picture. Write the data set's own text, resample to its rate, and use the same filter and at least 8 seeds.

I tried it on a scratch copy of the planner: default settings, eight seeds, words rich in n, m, h, u and e. Arch ÷ bowl was **0.93** at equal roundness (0.89 to 0.97), and 0.92 resampled to 60 Hz [R]. So 60 Hz data should do [I]. The code was being edited that day, so measure again.

It also runs on two PaHaW example files, but they held only one round arch, so they say **nothing** about need 1.

## Could not be opened

- **IAM's live site:** expired certificate. I read Internet Archive copies from 2023 and October 2026.
- **BDALab's site** did not resolve. PaHaW's terms and ages come from search summaries.
- **DCOH's paper** (ScienceDirect) refused access. Its device and the English part's rate are unknown.
- **Not read:** the DigiLeTs, IAM-OnDB 2005 and original PaHaW papers.
- **Needs a download to check:** DeepWriting's real sample spacing. This is the plan's biggest risk.
