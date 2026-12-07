import { findLetterform } from "./letterforms.js";
import { createPenPath } from "./pen-path.js";
import { createRandom, createSmoothNoise, hashText } from "./random.js";

const WORD_GAP = 0.78;
export const HANDWRITING_MARGIN_MM = 12;

function measureWord(word) {
  let width = 0;

  for (const character of word) {
    width += findLetterform(character)?.width ?? 0;
  }

  return width;
}

function breakIntoLines(text, maxWidth) {
  const lines = [];

  for (const paragraph of text.split("\n")) {
    let words = [];
    let width = 0;

    for (const word of paragraph.split(/\s+/)) {
      const wordWidth = measureWord(word);

      if (words.length > 0 && width + WORD_GAP + wordWidth > maxWidth) {
        lines.push({ words, width });
        words = [];
        width = 0;
      }

      width += wordWidth + (words.length > 0 ? WORD_GAP : 0);
      words.push(word);
    }

    lines.push({ words, width });
  }

  return lines;
}

export function listWords(paths) {
  const words = new Set();

  for (const path of paths) {
    words.add(path.word);
  }

  return [...words];
}

/** Turns text into pen paths laid out on the page, with no two letters quite alike. */
export function layOutHandwriting(text, settings, page, seed) {
  const random = createRandom(seed);
  const baselineDrift = createSmoothNoise(seed + 11);
  const wander = createSmoothNoise(seed + 23);
  const variation = settings.variation;
  const slant = Math.tan((settings.slant * Math.PI) / 180);

  const usableWidth = page.width - HANDWRITING_MARGIN_MM * 2;
  const usableHeight = page.height - HANDWRITING_MARGIN_MM * 2;

  // Shrink long text until it fits on the sheet.
  let xHeight = settings.letterSize;
  let lines = breakIntoLines(text, usableWidth / xHeight);

  while (lines.length * xHeight * settings.lineSpacing > usableHeight && xHeight > 1) {
    xHeight *= 0.94;
    lines = breakIntoLines(text, usableWidth / xHeight);
  }

  const lineHeight = xHeight * settings.lineSpacing;
  const paths = [];
  let widestLine = 0;

  for (const line of lines) {
    widestLine = Math.max(widestLine, line.width * xHeight);
  }

  const left = -widestLine / 2;
  let baseline = ((lines.length - 1) * lineHeight) / 2 - xHeight * 0.5;
  let lineIndex = 0;

  for (const line of lines) {
    const lineSlope = random.normal() * 0.008 * variation;
    let penX = left + random.normal() * 0.6 * variation;

    for (const word of line.words) {
      const wordLeft = penX;
      const wordPaths = [];
      const latePaths = [];
      let joined = [];

      function finishJoinedRun() {
        if (joined.length > 1) {
          wordPaths.push(joined);
        }

        joined = [];
      }

      for (const character of word) {
        const form = findLetterform(character);

        if (!form) {
          continue;
        }

        const size = xHeight * (1 + random.normal() * 0.045 * variation);
        const stretch = 1 + random.normal() * 0.05 * variation;
        const rotation = random.normal() * 0.03 * variation;
        const lift =
          baselineDrift(penX * 0.06 + lineIndex * 17) * 0.5 * variation + random.normal() * 0.035 * xHeight * variation;
        const letterX = penX;

        function place(point) {
          const wobbleX = wander(point.x * 1.3 + letterX * 0.9) * 0.035 * variation;
          const wobbleY = wander(point.y * 1.3 + letterX * 0.7 + 50) * 0.035 * variation;
          const localX = (point.x * stretch + wobbleX) * size;
          const localY = (point.y + wobbleY) * size;
          const turnedX = localX - localY * rotation;
          const turnedY = localY + localX * rotation;

          return {
            x: letterX + turnedX + turnedY * slant,
            y: baseline + lift + turnedY + (letterX - left) * lineSlope,
            corner: point.corner,
          };
        }

        const joinsHere = form.joins && settings.joined;

        if (!joinsHere) {
          finishJoinedRun();
        }

        for (const stroke of form.strokes) {
          const placed = [];

          for (const point of stroke) {
            placed.push(place(point));
          }

          if (joinsHere) {
            joined.push(...placed);
          } else {
            wordPaths.push(placed);
          }
        }

        for (const stroke of form.late) {
          const placed = [];

          for (const point of stroke) {
            placed.push(place(point));
          }

          latePaths.push(placed);
        }

        penX += form.width * size * stretch;
      }

      finishJoinedRun();

      const placedWord = {
        line: lineIndex,
        left: wordLeft,
        right: penX,
        baseline: baseline + ((wordLeft + penX) / 2 - left) * lineSlope,
        xHeight,
      };
      let pathIndex = 0;

      for (const points of [...wordPaths, ...latePaths]) {
        // Seeding pressure from the word makes a writer press the same word the same way each time.
        const path = createPenPath(points, {
          pressureSeed: hashText(`${word}:${pathIndex}`),
          pauseBefore: pathIndex === 0 ? 0.12 + Math.abs(random.normal()) * 0.22 * settings.hesitation : 0,
          detail: xHeight,
        });

        path.word = placedWord;
        paths.push(path);
        pathIndex += 1;
      }

      penX += WORD_GAP * xHeight * (1 + random.normal() * 0.12 * variation);
    }

    baseline -= lineHeight;
    lineIndex += 1;
  }

  return paths;
}
