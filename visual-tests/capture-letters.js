// The same words in real ink with our own letters and with learned hands, everything else the same.
// Usage in the page: (await import("./visual-tests/capture-letters.js")).captureLetters("ink-letters")

import { filmClip, keepOwnSettings, renderHandwriting, waitForRoom } from "./capture.js";

const RECEIVER = "http://localhost:4748";
const { playground } = window.penPlayground;

// Each passage is written once, with the model's usual settings, and never redone.
const PASSAGES = {
  "reading-life-1": { hand: "sam", size: "life", text: "I meant to write to you,\nbut the weather has been\nso lovely I put it off." },
  "reading-life-2": { hand: "p8m7r", size: "life", text: "Remember to buy\nsome bread and milk\nbefore Friday." },
  "reading-life-3": { hand: "v9xbz", size: "life", text: "We were never sure when\nthe letter would arrive,\nonly that it would come." },
  "reading-double-1": { hand: "6djta", size: "double", text: "Thank you\nfor the pears,\nthey are good!" },
  "reading-double-2": { hand: "26h2y", size: "double", text: "Could you\ncall me when\nyou are home?" },
  "reading-double-3": { hand: "j323n", size: "double", text: "Meeting moved\nto 10 on Monday,\nbring your notes." },
};
const FILMS = {
  "film-1": { hand: "sam", text: "still\nwet here", seconds: 12 },
  "film-2": { hand: "p8m7r", text: "see you\nMonday", seconds: 12 },
};

async function waitForWords(text, hand) {
  // The page asks for its own words again whenever an answer comes, so it must want the same ones.
  Object.assign(playground.settings, { content: "text", text, letters: hand });

  for (let waited = 0; !playground.learnedHandwriting.find(text, hand); waited += 20) {
    if (waited > 20000) {
      throw new Error(`No answer for ${hand}`);
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  const missing = playground.learnedHandwriting.answer.filter((shape) => !shape).length;

  if (missing > 0) {
    throw new Error(`${missing} words of ${hand} fell back to our own letters`);
  }
}

function countLines() {
  return new Set(playground.writeText(playground.page).map((path) => path.word.line)).size;
}

async function send(kind, round, name, body) {
  const { ok } = await fetch(`${RECEIVER}/${kind}/${round}/${name}`, { method: "POST", body });

  if (!ok) {
    throw new Error(`The receiver did not save ${name}`);
  }
}

export async function captureLetters(round, { only = [...Object.keys(PASSAGES), ...Object.keys(FILMS)] } = {}) {
  const ownSettings = { ...localStorage };
  const report = [];

  await waitForRoom();

  for (const name of only) {
    const passage = PASSAGES[name] ?? FILMS[name];

    await waitForWords(passage.text, passage.hand);

    for (const [side, letters] of [["own", "own"], ["learned", passage.hand]]) {
      const extra = { letters, text: passage.text };

      if (passage.size) {
        const picture = renderHandwriting("scan-cream", passage.size, { ...extra, letterSize: 2.4 });

        await send("rounds", `${round}-${side}`, name, await new Promise((resolve) => picture.toBlob(resolve, "image/jpeg", 0.95)));
      } else {
        const film = filmClip({ look: "Royal blue", changes: { zoom: 1.13, letterSize: 2.8 }, from: 0, seconds: passage.seconds, middle: { x: 0, y: 0 } }, extra);

        await send("clips", `${round}-${side}`, name, film);
      }

      const { text, letterSize, slant, variation, fluency, looseness } = playground.settings;
      const lines = countLines();

      if (lines !== text.split("\n").length) {
        throw new Error(`${name} with ${letters} was broken into ${lines} lines`);
      }

      report.push({ name, side, letters, text, letterSize, slant, variation, fluency, looseness, seconds: playground.performance.duration });
    }
  }

  keepOwnSettings(ownSettings);

  return report;
}
