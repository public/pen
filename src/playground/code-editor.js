/** A text field for code: with line numbers, colours, and lines that keep their indent. */

const WORDS = new Set(["const", "let", "var", "function", "return", "if", "else", "for", "while", "do", "of", "in", "new", "break", "continue", "true", "false", "null", "undefined", "class", "switch", "case", "default", "throw", "try", "catch"]);
const PARTS = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|`(?:[^`\\]|\\.)*`?)|(\b\d+(?:\.\d+)?(?:e[-+]?\d+)?\b)|([A-Za-z_$][\w$]*)/g;

/** The code in pieces, each with the kind of thing it is. `known` are the words of the sketch language. */
export function colourCode(code, known = new Set()) {
  const pieces = [];
  let end = 0;

  for (const match of code.matchAll(PARTS)) {
    const [text, comment, string, number, word] = match;
    const kind = comment ? "comment" : string ? "string" : number ? "number" : WORDS.has(word) ? "word" : known.has(word) && code[match.index - 1] !== "." && code[match.index + text.length] !== ":" ? "known" : null;

    if (!kind) {
      continue;
    }

    if (match.index > end) {
      pieces.push({ kind: null, text: code.slice(end, match.index) });
    }

    pieces.push({ kind, text });
    end = match.index + text.length;
  }

  if (end < code.length) {
    pieces.push({ kind: null, text: code.slice(end) });
  }

  return pieces;
}

/** The indent of the line that Enter starts here. */
export function findIndent(code, at) {
  const line = code.slice(code.lastIndexOf("\n", at - 1) + 1, at);
  const indent = /^\s*/.exec(line)[0];

  return /[{([]\s*$/.test(line) ? `${indent}  ` : indent;
}

export class CodeEditor {
  constructor(root, { known, onChange, onRun }) {
    this.known = known;
    this.field = root.querySelector("textarea");
    this.colours = root.querySelector("[data-colours]");
    this.numbers = root.querySelector("[data-numbers]");
    this.lines = 0;
    this.problemLine = null;

    this.field.addEventListener("input", () => {
      this.paint();
      onChange(this.field.value);
    });
    this.field.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        onRun();
      } else if (event.key === "Tab" && !event.shiftKey && !event.ctrlKey && !event.altKey) {
        // Shift+Tab still leaves the field.
        event.preventDefault();
        this.type("  ");
      } else if (event.key === "Enter" && !event.isComposing) {
        event.preventDefault();
        this.type(`\n${findIndent(this.field.value, this.field.selectionStart)}`);
      }
    });
  }

  /** Puts in text as if it was typed, so that Ctrl+Z takes it out again. */
  type(text) {
    if (!document.execCommand("insertText", false, text)) {
      this.field.setRangeText(text, this.field.selectionStart, this.field.selectionEnd, "end");
      this.field.dispatchEvent(new Event("input"));
    }
  }

  /** Changes one part, which Ctrl+Z also takes back. */
  replace(start, end, text) {
    const { scrollTop, scrollLeft } = this.field.closest(".code-editor");
    const active = document.activeElement;

    this.field.focus({ preventScroll: true });
    this.field.setSelectionRange(start, end);
    this.type(text);
    this.field.closest(".code-editor").scrollTo(scrollLeft, scrollTop);

    // Such as the colour that is being chosen.
    if (active !== this.field) {
      active?.focus({ preventScroll: true });
    }
  }

  get value() {
    return this.field.value;
  }

  set value(code) {
    this.field.value = code;
    this.field.scrollTop = 0;
    this.field.setSelectionRange(0, 0);
    this.problemLine = null;
    this.paint();
  }

  paint() {
    const code = this.field.value;

    this.colours.replaceChildren(...colourCode(code, this.known).map(({ kind, text }) => {
      if (!kind) {
        return document.createTextNode(text);
      }

      const piece = document.createElement("span");

      piece.dataset.kind = kind;
      piece.textContent = text;
      return piece;
    }), "\n");
    this.paintNumbers();
  }

  paintNumbers() {
    const count = this.field.value.split("\n").length;

    if (count !== this.lines) {
      this.lines = count;
      this.numbers.replaceChildren(...Array.from({ length: count }, (_, index) => {
        const number = document.createElement("span");

        number.textContent = index + 1;
        return number;
      }));
    }

    for (const [index, number] of [...this.numbers.children].entries()) {
      number.classList.toggle("problem", index + 1 === this.problemLine);
    }
  }

  markProblem(line) {
    this.problemLine = line;
    this.paintNumbers();
  }
}
